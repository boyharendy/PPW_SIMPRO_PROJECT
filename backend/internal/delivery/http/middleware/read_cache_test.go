package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
)

func TestReadCacheHitsIsolatesAndInvalidatesOnWrite(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cache := NewReadCache(15 * time.Second)
	hits := 0

	r := gin.New()
	r.Use(cache.InvalidateOnWrite())

	// Simulate AuthMiddleware setting user & role from test headers.
	fakeAuth := func(c *gin.Context) {
		c.Set(CtxUserID, c.GetHeader("X-Test-User"))
		c.Set(CtxActiveRole, model.Role(c.GetHeader("X-Test-Role")))
		c.Next()
	}

	r.GET("/api/v1/publications", fakeAuth, cache.Serve(), func(c *gin.Context) {
		hits++
		c.JSON(http.StatusOK, gin.H{"hits": hits, "user": c.GetString(CtxUserID)})
	})
	r.GET("/api/v1/auth/me", fakeAuth, cache.Serve(), func(c *gin.Context) {
		hits++
		c.JSON(http.StatusOK, gin.H{"hits": hits})
	})
	r.POST("/api/v1/publications", fakeAuth, func(c *gin.Context) {
		c.JSON(http.StatusCreated, gin.H{"ok": true})
	})

	doReq := func(method, path, user, role string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, nil)
		req.Header.Set("X-Test-User", user)
		req.Header.Set("X-Test-Role", role)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}

	// 1st GET misses cache.
	w1 := doReq(http.MethodGet, "/api/v1/publications", "u1", "MAHASISWA")
	// 2nd identical GET hits cache.
	w2 := doReq(http.MethodGet, "/api/v1/publications", "u1", "MAHASISWA")
	if w1.Body.String() != w2.Body.String() || hits != 1 {
		t.Fatalf("expected cache hit (hits=1), got hits=%d body1=%s body2=%s", hits, w1.Body.String(), w2.Body.String())
	}

	// Different user must NOT receive u1's cached response.
	w3 := doReq(http.MethodGet, "/api/v1/publications", "u2", "MAHASISWA")
	if hits != 2 || w3.Body.String() == w1.Body.String() {
		t.Fatalf("cross-user cache leak: hits=%d body=%s", hits, w3.Body.String())
	}

	// Different role for same user must NOT receive previous role's cached response.
	_ = doReq(http.MethodGet, "/api/v1/publications", "u1", "DOSEN")
	if hits != 3 {
		t.Fatalf("cross-role cache leak: hits=%d", hits)
	}

	// /auth/* endpoints must never be cached.
	_ = doReq(http.MethodGet, "/api/v1/auth/me", "u1", "MAHASISWA")
	_ = doReq(http.MethodGet, "/api/v1/auth/me", "u1", "MAHASISWA")
	if hits != 5 {
		t.Fatalf("/auth/me should bypass cache, got hits=%d", hits)
	}

	// Export query (?format=csv) must bypass cache.
	_ = doReq(http.MethodGet, "/api/v1/publications?format=csv", "u1", "MAHASISWA")
	_ = doReq(http.MethodGet, "/api/v1/publications?format=csv", "u1", "MAHASISWA")
	if hits != 7 {
		t.Fatalf("export query should bypass cache, got hits=%d", hits)
	}

	// Write invalidates all cached entries immediately.
	_ = doReq(http.MethodPost, "/api/v1/publications", "u1", "MAHASISWA")
	_ = doReq(http.MethodGet, "/api/v1/publications", "u1", "MAHASISWA")
	if hits != 8 {
		t.Fatalf("expected cache invalidation after POST, got hits=%d", hits)
	}
}
