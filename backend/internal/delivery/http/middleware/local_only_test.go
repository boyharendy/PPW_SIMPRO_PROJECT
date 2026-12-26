package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestLocalOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(LocalOnly())
	r.GET("/", func(c *gin.Context) { c.Status(http.StatusOK) })
	for _, tc := range []struct {
		name, remote, host, forwardedHost, forwardedFor string
		want                                            int
	}{
		{"langsung", "127.0.0.1:5000", "127.0.0.1:8080", "", "", 200},
		{"ipv6", "[::1]:5000", "[::1]:8080", "", "", 200},
		{"lewat frontend", "127.0.0.1:5000", "127.0.0.1:8080", "localhost:3000", "::1", 200},
		{"ponsel lewat frontend", "127.0.0.1:5000", "127.0.0.1:8080", "192.168.1.5:3000", "", 403},
		{"alamat asal jaringan", "127.0.0.1:5000", "127.0.0.1:8080", "localhost:3000", "192.168.1.9", 403},
		{"jaringan langsung", "192.168.1.9:5000", "127.0.0.1:8080", "", "", 403},
		{"nama domain lain", "127.0.0.1:5000", "jahat.example:8080", "", "", 403},
	} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.RemoteAddr, req.Host = tc.remote, tc.host
		if tc.forwardedHost != "" {
			req.Header.Set("X-Forwarded-Host", tc.forwardedHost)
		}
		if tc.forwardedFor != "" {
			req.Header.Set("X-Forwarded-For", tc.forwardedFor)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != tc.want {
			t.Errorf("%s: status %d, seharusnya %d", tc.name, w.Code, tc.want)
		}
	}
}
