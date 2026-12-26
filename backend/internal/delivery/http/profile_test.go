package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	deliveryHttp "simpro-backend/internal/delivery/http"
)

func callProfile(t *testing.T, r *gin.Engine, method, path, token, body string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	var res struct {
		Data map[string]any `json:"data"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &res)
	return w.Code, res.Data
}

func TestOwnProfile(t *testing.T) {
	r := deliveryHttp.SetupRouter(*setupTestRouter())
	_, session := callProfile(t, r, http.MethodPost, "/auth/role-session", "", `{"role":"MAHASISWA"}`)
	token, _ := session["tokens"].(map[string]any)["access_token"].(string)

	code, me := callProfile(t, r, http.MethodGet, "/users/me", token, "")
	if code != http.StatusOK || me["nomor_induk"] != "2211521001" || me["tipe_pengguna"] != "MAHASISWA" || me["angkatan"] != float64(2022) {
		t.Fatalf("profil: %d %v", code, me)
	}

	if me["punya_kata_sandi"] != true {
		t.Fatalf("akun mode memori punya kata sandi: %v", me)
	}

	for _, body := range []string{
		`{}`,
		`{"password_lama":"password123","password_baru":"pendek"}`,
		`{"password_lama":"password123","password_baru":"password123"}`,
		`{"password_lama":"salah-sekali","password_baru":"sandi-baru-1"}`,
	} {
		if code, _ := callProfile(t, r, http.MethodPost, "/auth/change-password", token, body); code != http.StatusBadRequest {
			t.Errorf("%s seharusnya 400, dapat %d", body, code)
		}
	}
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/change-password", "", `{"password_lama":"password123","password_baru":"sandi-baru-1"}`); code != http.StatusUnauthorized {
		t.Errorf("ganti kata sandi tanpa sesi seharusnya 401, dapat %d", code)
	}
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/change-password", token, `{"password_lama":"password123","password_baru":"sandi-baru-1"}`); code != http.StatusOK {
		t.Fatalf("ganti kata sandi: %d", code)
	}
	for password, want := range map[string]int{"password123": http.StatusUnauthorized, "sandi-baru-1": http.StatusOK} {
		if code, _ := callProfile(t, r, http.MethodPost, "/auth/login", "", `{"username":"mahasiswa","password":"`+password+`"}`); code != want {
			t.Errorf("login %s: dapat %d, seharusnya %d", password, code, want)
		}
	}
	if code, _ := callProfile(t, r, http.MethodGet, "/users/me", "", ""); code != http.StatusUnauthorized {
		t.Errorf("tanpa sesi seharusnya 401, dapat %d", code)
	}

	// Setelah keluar, token lama tidak berlaku lagi.
	if code, _ := callProfile(t, r, http.MethodPost, "/auth/logout", token, ""); code != http.StatusOK {
		t.Fatalf("logout: %d", code)
	}
	if code, _ := callProfile(t, r, http.MethodGet, "/users/me", token, ""); code != http.StatusUnauthorized {
		t.Errorf("token setelah keluar seharusnya 401, dapat %d", code)
	}
}
