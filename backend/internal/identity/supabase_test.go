package identity

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

func TestProviderJWT(t *testing.T) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/auth/v1/.well-known/jwks.json" {
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{"kid": "fixture", "kty": "EC", "crv": "P-256", "x": base64.RawURLEncoding.EncodeToString(key.X.FillBytes(make([]byte, 32))), "y": base64.RawURLEncoding.EncodeToString(key.Y.FillBytes(make([]byte, 32)))}}})
	}))
	defer server.Close()
	p := New(server.URL, "fixture", nil)
	for _, tc := range []struct {
		name, issuer, audience string
		life                   time.Duration
		valid                  bool
	}{
		{"configured provider", p.issuer, "authenticated", time.Minute, true},
		{"different issuer", "https://different.invalid", "authenticated", time.Minute, false},
		{"different audience", p.issuer, "other", time.Minute, false}, {"expired", p.issuer, "authenticated", -time.Minute, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := claims{SessionID: uuid.NewString(), RegisteredClaims: jwt.RegisteredClaims{Subject: uuid.NewString(), Issuer: tc.issuer, Audience: jwt.ClaimStrings{tc.audience}, ExpiresAt: jwt.NewNumericDate(time.Now().Add(tc.life))}}
			token := jwt.NewWithClaims(jwt.SigningMethodES256, c)
			token.Header["kid"] = "fixture"
			raw, err := token.SignedString(key)
			if err != nil {
				t.Fatal(err)
			}
			_, err = p.verify(context.Background(), raw)
			if (err == nil) != tc.valid {
				t.Fatalf("unexpected validity for %s", tc.name)
			}
		})
	}
}

type countingSession struct {
	calls   int
	role    string
	revoked bool
}

func (s *countingSession) Profile(_ context.Context, subject, _ string) ([]byte, error) {
	s.calls++
	if s.revoked {
		return nil, ErrSession
	}
	return json.Marshal(map[string]any{
		"id": subject, "nama_lengkap": "Dosen", "email": "d@example.com",
		"is_active": true, "roles": []string{"DOSEN", "GKM"}, "active_role": s.role,
	})
}
func (s *countingSession) Switch(_ context.Context, _, _, role string) (bool, error) {
	s.role = role
	return true, nil
}
func (s *countingSession) Revoke(_ context.Context, _, _ string) error {
	s.revoked = true
	return nil
}

func TestProviderSessionCacheHitAndInvalidation(t *testing.T) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/auth/v1/.well-known/jwks.json":
			_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{"kid": "fixture", "kty": "EC", "crv": "P-256", "x": base64.RawURLEncoding.EncodeToString(key.X.FillBytes(make([]byte, 32))), "y": base64.RawURLEncoding.EncodeToString(key.Y.FillBytes(make([]byte, 32)))}}})
		case "/auth/v1/logout":
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	sess := &countingSession{role: "DOSEN"}
	p := NewWithSessions(server.URL, "fixture", sess)
	c := claims{
		SessionID: uuid.NewString(),
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   uuid.NewString(),
			Issuer:    p.issuer,
			Audience:  jwt.ClaimStrings{"authenticated"},
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Minute)),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodES256, c)
	tok.Header["kid"] = "fixture"
	raw, err := tok.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}

	u1, err := p.Authenticate(context.Background(), raw)
	if err != nil || u1.ActiveRole != "DOSEN" {
		t.Fatalf("first auth failed: %v %+v", err, u1)
	}
	// Mutate returned user to verify cache immutability.
	u1.ActiveRole = "KAPRODI"
	u1.Roles[0] = "MUTATED"

	u2, err := p.Authenticate(context.Background(), raw)
	if err != nil || u2.ActiveRole != "DOSEN" || u2.Roles[0] != "DOSEN" {
		t.Fatalf("cached auth corrupted: %v %+v", err, u2)
	}
	if sess.calls != 1 {
		t.Fatalf("expected 1 session lookup (cache hit), got %d", sess.calls)
	}

	if _, err := p.Switch(context.Background(), raw, "GKM"); err != nil {
		t.Fatalf("switch failed: %v", err)
	}
	u3, err := p.Authenticate(context.Background(), raw)
	if err != nil || u3.ActiveRole != "GKM" {
		t.Fatalf("role after switch = %v %+v", err, u3)
	}

	if err := p.Logout(context.Background(), raw); err != nil {
		t.Fatalf("logout failed: %v", err)
	}
	if _, err := p.Authenticate(context.Background(), raw); err == nil {
		t.Fatal("expected error after logout invalidation")
	}
}
