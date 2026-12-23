package http_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	deliveryHttp "simpro-backend/internal/delivery/http"
)

// trackFrom mengirim satu permintaan form publik dari alamat koneksi remote dengan
// header X-Forwarded-For yang ditentukan pengirim.
func trackFrom(r http.Handler, remote, forwarded string) int {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/public/complaints/track", strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = remote
	req.Header.Set("X-Forwarded-For", forwarded)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w.Code
}

func TestRouter_PublicRateLimitIgnoresSpoofedForwardedFor(t *testing.T) {
	r := deliveryHttp.SetupRouter(*setupTestRouter())

	blocked := false
	for i := 0; i < 31; i++ {
		if trackFrom(r, "203.0.113.9:40000", fmt.Sprintf("198.51.100.%d", i+1)) == http.StatusTooManyRequests {
			blocked = i == 30
			if !blocked {
				t.Fatalf("permintaan ke-%d sudah ditolak sebelum batas", i+1)
			}
		}
	}
	if !blocked {
		t.Fatal("header X-Forwarded-For palsu berhasil melewati batas permintaan")
	}
}

func TestRouter_PublicRateLimitHonorsTrustedProxy(t *testing.T) {
	params := setupTestRouter()
	params.Config.TrustedProxies = []string{"10.0.0.0/8"}
	r := deliveryHttp.SetupRouter(*params)

	// Di belakang proxy terpercaya, klien berbeda tidak boleh berbagi kuota.
	for i := 0; i < 31; i++ {
		if code := trackFrom(r, "10.1.2.3:40000", fmt.Sprintf("198.51.100.%d", i+1)); code == http.StatusTooManyRequests {
			t.Fatalf("klien ke-%d ikut terblokir padahal IP-nya berbeda", i+1)
		}
	}
	// Klien yang sama tetap dibatasi.
	for i := 0; i < 30; i++ {
		trackFrom(r, "10.1.2.3:40000", "192.0.2.50")
	}
	if trackFrom(r, "10.1.2.3:40000", "192.0.2.50") != http.StatusTooManyRequests {
		t.Fatal("klien yang sama di belakang proxy seharusnya dibatasi")
	}
}
