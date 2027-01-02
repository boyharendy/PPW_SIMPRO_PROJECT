package middleware

import (
	"bytes"
	"context"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/response"
)

const readCacheMaxEntries = 512

type cachedHTTPResponse struct {
	contentType string
	body        []byte
	expiresAt   time.Time
}

// ReadCache menyimpan salinan respons GET JSON berjangka sangat pendek (per pengguna & peran)
// khusus mode HTTPS agar perpindahan menu/reload terasa instan, dan langsung dibersihkan saat
// ada permintaan tulis (POST/PUT/PATCH/DELETE).
type ReadCache struct {
	ttl     time.Duration
	mu      sync.RWMutex
	entries map[string]cachedHTTPResponse
}

func NewReadCache(ttl time.Duration) *ReadCache {
	return &ReadCache{
		ttl:     ttl,
		entries: make(map[string]cachedHTTPResponse),
	}
}

func (rc *ReadCache) InvalidateAll() {
	if rc == nil {
		return
	}
	rc.mu.Lock()
	clear(rc.entries)
	rc.mu.Unlock()
}

// InvalidateOnWrite mengosongkan cache begitu ada mutasi (POST/PUT/PATCH/DELETE) selesai.
func (rc *ReadCache) InvalidateOnWrite() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()
		if rc == nil {
			return
		}
		switch c.Request.Method {
		case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
			rc.InvalidateAll()
		}
	}
}

func shouldCacheRequest(c *gin.Context) bool {
	if c.Request.Method != http.MethodGet {
		return false
	}
	path := c.Request.URL.Path
	if strings.Contains(path, "/auth/") || strings.Contains(path, "/public/") || strings.Contains(path, "/attachments") || strings.HasSuffix(path, "/health") {
		return false
	}
	if c.Query("format") != "" {
		return false
	}
	if strings.Contains(strings.ToLower(c.GetHeader("Cache-Control")), "no-store") {
		return false
	}
	return c.GetString(CtxUserID) != ""
}

type cacheCaptureWriter struct {
	gin.ResponseWriter
	buf    bytes.Buffer
	status int
}

func (w *cacheCaptureWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

func (w *cacheCaptureWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	if w.buf.Len()+len(b) <= 2<<20 {
		w.buf.Write(b)
	}
	return w.ResponseWriter.Write(b)
}

// Serve memeriksa cache setelah AuthMiddleware memverifikasi pengguna dan peran aktif.
func (rc *ReadCache) Serve() gin.HandlerFunc {
	return func(c *gin.Context) {
		if rc == nil || rc.ttl <= 0 || !shouldCacheRequest(c) {
			c.Next()
			return
		}
		key := c.GetString(CtxUserID) + "|" + string(ActiveRole(c)) + "|" + c.Request.URL.RequestURI()
		now := time.Now()
		rc.mu.RLock()
		hit, ok := rc.entries[key]
		rc.mu.RUnlock()
		if ok && now.Before(hit.expiresAt) {
			c.Header("X-Simpro-Cache", "HIT")
			c.Data(http.StatusOK, hit.contentType, hit.body)
			c.Abort()
			return
		}

		orig := c.Writer
		cw := &cacheCaptureWriter{ResponseWriter: orig}
		c.Writer = cw
		c.Next()
		c.Writer = orig

		rc.storeIfCacheable(c, cw, key, now)
	}
}

func (rc *ReadCache) storeIfCacheable(c *gin.Context, cw *cacheCaptureWriter, key string, now time.Time) {
	if cw.status != http.StatusOK || cw.buf.Len() == 0 || cw.buf.Len() > 2<<20 {
		return
	}
	ct := cw.Header().Get("Content-Type")
	if !strings.Contains(ct, "application/json") {
		return
	}
	copied := append([]byte(nil), cw.buf.Bytes()...)
	rc.mu.Lock()
	if len(rc.entries) >= readCacheMaxEntries {
		for k, v := range rc.entries {
			if now.After(v.expiresAt) {
				delete(rc.entries, k)
			}
		}
		if len(rc.entries) >= readCacheMaxEntries {
			clear(rc.entries)
		}
	}
	rc.entries[key] = cachedHTTPResponse{
		contentType: ct,
		body:        copied,
		expiresAt:   now.Add(rc.ttl),
	}
	rc.mu.Unlock()
}

// AuthMiddlewareWithCache menggabungkan verifikasi token dengan ReadCache agar tidak ada
// permintaan GET yang melewati pemeriksaan JWT/sesi.
func AuthMiddlewareWithCache(authenticate func(context.Context, string) (*model.User, error), rc *ReadCache) gin.HandlerFunc {
	if rc == nil || rc.ttl <= 0 {
		return AuthMiddleware(authenticate)
	}
	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		if authHeader == "" {
			response.Unauthorized(c, "Authorization header tidak ditemukan")
			c.Abort()
			return
		}
		parts := strings.SplitN(authHeader, " ", 2)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			response.Unauthorized(c, "Format Authorization header harus 'Bearer <token>'")
			c.Abort()
			return
		}
		user, err := authenticate(c.Request.Context(), parts[1])
		if err != nil {
			response.Unauthorized(c, "Token tidak valid atau sudah kadaluarsa")
			c.Abort()
			return
		}
		c.Set("principal", user)
		c.Set(CtxUserID, user.ID)
		c.Set(CtxUserEmail, user.Email)
		c.Set(CtxUserRoles, user.Roles)
		c.Set(CtxActiveRole, user.ActiveRole)
		c.Set("is_violence_handler", user.PenangananKekerasan)

		if !shouldCacheRequest(c) {
			c.Next()
			return
		}
		key := user.ID + "|" + string(user.ActiveRole) + "|" + c.Request.URL.RequestURI()
		now := time.Now()
		rc.mu.RLock()
		hit, ok := rc.entries[key]
		rc.mu.RUnlock()
		if ok && now.Before(hit.expiresAt) {
			c.Header("X-Simpro-Cache", "HIT")
			c.Data(http.StatusOK, hit.contentType, hit.body)
			c.Abort()
			return
		}

		orig := c.Writer
		cw := &cacheCaptureWriter{ResponseWriter: orig}
		c.Writer = cw
		c.Next()
		c.Writer = orig
		rc.storeIfCacheable(c, cw, key, now)
	}
}
