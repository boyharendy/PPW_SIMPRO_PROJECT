package identity

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"simpro-backend/internal/model"
)

type fixedSession struct{}

func (fixedSession) Profile(context.Context, string, string) ([]byte, error) {
	return []byte(`{"id":"u","email":"dosen@univ.ac.id","is_active":true,"active_role":"DOSEN"}`), nil
}
func (fixedSession) Switch(context.Context, string, string, string) (bool, error) { return false, nil }
func (fixedSession) Revoke(context.Context, string, string) error                 { return nil }

// outbox mencatat email yang dikirim; err meniru server email yang gagal.
type outbox struct {
	mu   sync.Mutex
	sent []string
	err  error
}

func (o *outbox) Send(to, subject, text string) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.err != nil {
		return o.err
	}
	o.sent = append(o.sent, to+"|"+subject+"|"+text)
	return nil
}
func (o *outbox) last(t *testing.T, to, subject string) string {
	t.Helper()
	for range 100 {
		o.mu.Lock()
		for i := len(o.sent) - 1; i >= 0; i-- {
			if strings.HasPrefix(o.sent[i], to+"|"+subject+"|") {
				defer o.mu.Unlock()
				return o.sent[i]
			}
		}
		o.mu.Unlock()
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("tidak ada email %q ke %s", subject, to)
	return ""
}

var sixDigits = regexp.MustCompile(`[0-9]{6}`)

func TestChangePassword(t *testing.T) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	subject := uuid.NewString()
	var updated, closed, gmail string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]any
		_ = json.NewDecoder(r.Body).Decode(&payload)
		body := map[string]string{}
		for k, v := range payload {
			body[k], _ = v.(string)
		}
		switch r.Method + " " + r.URL.RequestURI() {
		case "GET /auth/v1/.well-known/jwks.json":
			enc := func(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }
			_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{"kid": "k", "kty": "EC", "crv": "P-256", "x": enc(key.X.FillBytes(make([]byte, 32))), "y": enc(key.Y.FillBytes(make([]byte, 32)))}}})
		case "POST /auth/v1/token?grant_type=password":
			if body["email"] != "dosen@univ.ac.id" || body["password"] != "sandi-lama" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(`{"access_token":"sesi-periksa"}`))
		case "GET /auth/v1/user":
			_ = json.NewEncoder(w).Encode(map[string]any{"email": "hendra@akun.simpro.invalid", "app_metadata": map[string]string{"gmail": gmail}})
		case "PUT /auth/v1/admin/users/" + subject:
			if r.Header.Get("apikey") != "ey-kunci-server" || r.Header.Get("Authorization") != "Bearer ey-kunci-server" {
				t.Errorf("kaitan Gmail harus memakai kunci server")
			}
			gmail = payload["app_metadata"].(map[string]any)["gmail"].(string)
			_, _ = w.Write([]byte(`{}`))
		case "POST /auth/v1/logout?scope=local":
			if r.Header.Get("Authorization") != "Bearer sesi-periksa" {
				t.Errorf("hanya sesi pemeriksaan yang boleh ditutup")
			}
			w.WriteHeader(http.StatusNoContent)
		case "PUT /auth/v1/user":
			if body["password"] == "ditolak-server" {
				w.WriteHeader(http.StatusUnprocessableEntity)
				return
			}
			updated = r.Header.Get("Authorization") + " " + body["password"]
			_, _ = w.Write([]byte(`{}`))
		case "POST /auth/v1/logout?scope=others":
			closed = r.Header.Get("Authorization")
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Errorf("permintaan tak terduga: %s %s", r.Method, r.URL.RequestURI())
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()
	mail := &outbox{}
	p := NewWithSessions(server.URL, "fixture", fixedSession{}).WithGmail("ey-kunci-server", mail)
	token := jwt.NewWithClaims(jwt.SigningMethodES256, claims{SessionID: uuid.NewString(), Email: "dosen@univ.ac.id", RegisteredClaims: jwt.RegisteredClaims{
		Subject: subject, Issuer: p.issuer, Audience: jwt.ClaimStrings{"authenticated"}, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Minute))}})
	token.Header["kid"] = "k"
	raw, err := token.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}

	change := func(old, next string) error {
		_, err := p.ChangePassword(context.Background(), raw, &model.ChangePasswordRequest{Current: old, New: next})
		return err
	}
	if err := change("salah", "sandi-baru"); !errors.Is(err, model.ErrWrongPassword) || updated != "" {
		t.Fatalf("kata sandi lama salah: err %v, updated %q", err, updated)
	}
	if err := change("sandi-lama", "ditolak-server"); !errors.Is(err, model.ErrPasswordRejected) {
		t.Fatalf("kata sandi ditolak: %v", err)
	}
	if err := change("sandi-lama", "sandi-baru"); err != nil {
		t.Fatal(err)
	}
	if updated != "Bearer sesi-periksa sandi-baru" || closed != "Bearer "+raw {
		t.Fatalf("updated %q, closed %q", updated, closed)
	}

	// Mengaitkan Gmail: kode dikirim ke alamat baru, dan alamatnya baru disimpan setelah kodenya benar.
	link := func(address, password, code string) (*model.CodeSent, error) {
		return p.LinkGmail(context.Background(), raw, &model.LinkGmailRequest{Gmail: address, Password: password, Code: code})
	}
	if _, err := link("bukan alamat", "sandi-lama", ""); !errors.Is(err, model.ErrGmailInvalid) {
		t.Fatalf("alamat salah: %v", err)
	}
	if _, err := link("saya@gmail.com", "salah", ""); !errors.Is(err, model.ErrWrongPassword) {
		t.Fatalf("kaitkan tanpa kata sandi yang benar: %v", err)
	}
	mail.err = errors.New("putus")
	if _, err := link("saya@gmail.com", "sandi-lama", ""); !errors.Is(err, model.ErrMailFailed) {
		t.Fatalf("email gagal: %v", err)
	}
	mail.err = nil
	sent, err := link("Saya@Gmail.com", "sandi-lama", "")
	if err != nil || sent == nil || sent.Gmail != "sa***@gmail.com" || gmail != "" {
		t.Fatalf("minta kode: %v %v, gmail %q", sent, err, gmail)
	}
	if _, err := link("saya@gmail.com", "sandi-lama", ""); !errors.Is(err, model.ErrCodeTooSoon) {
		t.Fatalf("minta kode beruntun: %v", err)
	}
	code := sixDigits.FindString(mail.last(t, "saya@gmail.com", "Kode SIMPRO"))
	if _, err := link("lain@gmail.com", "sandi-lama", code); !errors.Is(err, model.ErrCodeExpired) {
		t.Fatalf("kode dipakai untuk alamat lain: %v", err)
	}
	if _, err := link("saya@gmail.com", "sandi-lama", code); err != nil || gmail != "saya@gmail.com" {
		t.Fatalf("kaitkan: %v, gmail %q", err, gmail)
	}

	// Setelah dikaitkan, kata sandi tidak bisa diganti tanpa kode dari Gmail.
	updated = ""
	ask := func(code string) (*model.CodeSent, error) {
		return p.ChangePassword(context.Background(), raw, &model.ChangePasswordRequest{Current: "sandi-lama", New: "sandi-baru-2", Code: code})
	}
	if sent, err := ask(""); err != nil || sent == nil || updated != "" {
		t.Fatalf("permintaan tanpa kode harus menunggu: %v %v %q", sent, err, updated)
	}
	code = sixDigits.FindString(mail.last(t, "saya@gmail.com", "Kode SIMPRO"))
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	if _, err := ask(wrong); !errors.Is(err, model.ErrCodeWrong) || updated != "" {
		t.Fatalf("kode salah: %v %q", err, updated)
	}
	if sent, err := ask(code); err != nil || sent != nil || updated != "Bearer sesi-periksa sandi-baru-2" {
		t.Fatalf("kode benar: %v %v %q", sent, err, updated)
	}
	mail.last(t, "saya@gmail.com", "Kata sandi SIMPRO diganti")
	if _, err := ask(code); !errors.Is(err, model.ErrCodeExpired) {
		t.Fatalf("kode dipakai dua kali: %v", err)
	}

	// Server tanpa pengirim email menolak, bukan melewati kodenya.
	p.mail, updated = nil, ""
	if _, err := ask(""); !errors.Is(err, model.ErrMailOff) || updated != "" {
		t.Fatalf("tanpa pengirim email: %v %q", err, updated)
	}
}

func TestCodeStopsAfterFiveWrongAttempts(t *testing.T) {
	var c codes
	code, err := c.create("akun")
	if err != nil {
		t.Fatal(err)
	}
	for range codeAttempts {
		if err := c.check("akun", "salah"); !errors.Is(err, model.ErrCodeWrong) {
			t.Fatal(err)
		}
	}
	if err := c.check("akun", code); !errors.Is(err, model.ErrCodeExpired) {
		t.Fatalf("kode masih berlaku setelah lima kali salah: %v", err)
	}
}
