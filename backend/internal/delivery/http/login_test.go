package http_test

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
	"simpro-backend/internal/config"
	deliveryHttp "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/identity"
)

const lecturerID = "a0000000-0000-0000-0000-000000000004"

// lecturerSession meniru fungsi sesi di Supabase: hanya akun dosen yang punya akses.
type lecturerSession struct{ role string }

func (s *lecturerSession) Profile(_ context.Context, subject, _ string) ([]byte, error) {
	if subject != lecturerID {
		return nil, nil
	}
	return []byte(`{"id":"` + lecturerID + `","nama_lengkap":"Dosen Asli","email":"dosen@univ.ac.id","is_active":true,"roles":["DOSEN","DOSEN_WALI"],"active_role":"` + s.role + `"}`), nil
}
func (s *lecturerSession) Switch(_ context.Context, _, _, role string) (bool, error) {
	if role != "DOSEN" && role != "DOSEN_WALI" {
		return false, nil
	}
	s.role = role
	return true, nil
}
func (*lecturerSession) Revoke(context.Context, string, string) error { return nil }

// fakeSupabaseAuth meniru Supabase Auth untuk dua akun: dosen dan akun tanpa peran.
func fakeSupabaseAuth(t *testing.T) *httptest.Server {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.RequestURI() {
		case "GET /auth/v1/.well-known/jwks.json":
			enc := func(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }
			_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{"kid": "k", "kty": "EC", "crv": "P-256", "x": enc(key.X.FillBytes(make([]byte, 32))), "y": enc(key.Y.FillBytes(make([]byte, 32)))}}})
		case "POST /auth/v1/token?grant_type=password", "POST /auth/v1/token?grant_type=refresh_token":
			var body map[string]string
			_ = json.NewDecoder(r.Body).Decode(&body)
			subject := map[string]string{"hendra.dosen@akun.simpro.invalid": lecturerID, "tanpa.peran@akun.simpro.invalid": uuid.NewString()}[body["email"]]
			if body["refresh_token"] == "segar" {
				subject = lecturerID
			} else if body["password"] == "sibuk-sekali" {
				w.WriteHeader(http.StatusTooManyRequests)
				return
			} else if subject == "" || body["password"] != "sandi-benar" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			token := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{"session_id": uuid.NewString(), "sub": subject, "email": body["email"],
				"iss": server.URL + "/auth/v1", "aud": "authenticated", "exp": time.Now().Add(time.Hour).Unix()})
			token.Header["kid"] = "k"
			raw, err := token.SignedString(key)
			if err != nil {
				t.Error(err)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": raw, "refresh_token": "segar", "token_type": "bearer", "expires_in": 3600})
		case "GET /auth/v1/user":
			_, _ = w.Write([]byte(`{"email":"hendra.dosen@akun.simpro.invalid","app_metadata":{"gmail":"hendra@gmail.com"}}`))
		case "POST /auth/v1/logout?scope=local":
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Errorf("permintaan tak terduga: %s %s", r.Method, r.URL.RequestURI())
		}
	}))
	t.Cleanup(server.Close)
	return server
}

func TestSupabaseLogin(t *testing.T) {
	params := setupTestRouter()
	params.Config = &config.Config{ServerEnv: "staging", APIPrefix: params.Config.APIPrefix, FrontendURL: params.Config.FrontendURL}
	provider := identity.NewWithSessions(fakeSupabaseAuth(t).URL, "kunci", &lecturerSession{role: "DOSEN"})
	params.AuthHandler = handler.NewCloudAuthHandler(provider)
	r := deliveryHttp.SetupRouter(*params)

	for body, want := range map[string]int{
		`{"username":"Hendra.Dosen","password":"sandi-salah"}`:  http.StatusUnauthorized,
		`{"username":"tanpa.peran","password":"sandi-benar"}`:   http.StatusForbidden,
		`{"username":"Hendra.Dosen","password":"sibuk-sekali"}`: http.StatusServiceUnavailable,
		`{"username":"tidak-ada","password":"sandi-benar"}`:     http.StatusUnauthorized,
		`{"username":"","password":"sandi-benar"}`:              http.StatusBadRequest,
	} {
		if code, _ := callProfile(t, r, http.MethodPost, "/auth/login", "", body); code != want {
			t.Errorf("%s: dapat %d, seharusnya %d", body, code, want)
		}
	}

	code, session := callProfile(t, r, http.MethodPost, "/auth/login", "", `{"username":"Hendra.Dosen","password":"sandi-benar"}`)
	if code != http.StatusOK {
		t.Fatalf("login: %d", code)
	}
	token := session["tokens"].(map[string]any)["access_token"].(string)
	if code, me := callProfile(t, r, http.MethodGet, "/auth/me", token, ""); code != http.StatusOK || me["nama_lengkap"] != "Dosen Asli" {
		t.Fatalf("sesi login: %d %v", code, me)
	}
	if _, me := callProfile(t, r, http.MethodGet, "/users/me", token, ""); me["punya_kata_sandi"] != true || me["username"] != "hendra.dosen" || me["gmail"] != "hendra@gmail.com" {
		t.Fatalf("akun login harus punya kata sandi: %v", me)
	}
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/switch-role", token, `{"role":"KAPRODI"}`); code != http.StatusBadRequest {
		t.Errorf("pindah ke peran yang tidak dimiliki: %d", code)
	}
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/switch-role", token, `{"role":"DOSEN_WALI"}`); code != http.StatusOK {
		t.Errorf("pindah peran sendiri: %d", code)
	}
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/refresh", "", `{"refresh_token":"segar"}`); code != http.StatusOK {
		t.Errorf("perpanjang sesi login: %d", code)
	}
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/logout", token, ""); code != http.StatusOK {
		t.Errorf("keluar: %d", code)
	}

	// Server yang memakai Supabase tidak punya jalan masuk tanpa kata sandi.
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/role-session", "", `{"role":"KAPRODI"}`); code != http.StatusNotFound {
		t.Errorf("sesi tanpa kata sandi dijawab %d, seharusnya 404", code)
	}
}
