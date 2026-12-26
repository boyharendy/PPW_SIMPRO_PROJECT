package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestCORSOriginsWithoutLAN(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tests := []struct {
		name, frontend, origin string
		want                   int
	}{
		{"alamat terdaftar", "http://localhost:3000", "http://localhost:3000", 200},
		{"alamat angka komputer yang sama", "http://localhost:3000", "http://127.0.0.1:3000", 200},
		{"kebalikannya", "http://127.0.0.1:3000", "http://localhost:3000", 200},
		{"port lain", "http://localhost:3000", "http://127.0.0.1:4000", 403},
		{"jaringan", "http://localhost:3000", "http://192.168.1.5:3000", 403},
		{"situs lain", "http://localhost:3000", "https://jahat.example", 403},
		{"production tidak membuka localhost", "https://simpro.example", "http://localhost:3000", 403},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := gin.New()
			r.Use(CORSMiddleware(tt.frontend))
			r.POST("/", func(c *gin.Context) { c.Status(http.StatusOK) })
			req := httptest.NewRequest(http.MethodPost, "/", nil)
			req.Header.Set("Origin", tt.origin)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != tt.want {
				t.Fatalf("origin %s: status %d, seharusnya %d", tt.origin, w.Code, tt.want)
			}
		})
	}
}
