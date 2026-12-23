package middleware

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"simpro-backend/pkg/response"
)

// RateLimit membatasi jumlah permintaan per klien dalam satu jendela waktu untuk endpoint publik
// (aduan anonim dan kuesioner mitra) agar tidak dibanjiri spam atau tebakan kode tiket.
//
// Alamat IP tidak pernah disimpan apa adanya (NF-04): yang dipegang hanya HMAC-nya dengan kunci
// acak milik proses ini, di memori, dan dibuang begitu jendela waktunya berakhir.
func RateLimit(limit int, window time.Duration) gin.HandlerFunc {
	l := newRateLimiter(limit, window, time.Now)
	return func(c *gin.Context) {
		if !l.allow(c.ClientIP()) {
			c.Header("Retry-After", retryAfterSeconds(window))
			response.Error(c, http.StatusTooManyRequests, "Terlalu banyak permintaan. Coba lagi beberapa saat lagi.", "TOO_MANY_REQUESTS", nil)
			c.Abort()
			return
		}
		c.Next()
	}
}

type rateWindow struct {
	start time.Time
	count int
}

type rateLimiter struct {
	mu        sync.Mutex
	limit     int
	window    time.Duration
	now       func() time.Time
	key       []byte
	clients   map[string]*rateWindow
	lastSweep time.Time
}

func newRateLimiter(limit int, window time.Duration, now func() time.Time) *rateLimiter {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		panic("rate limiter: kunci acak tidak dapat dibuat: " + err.Error())
	}
	return &rateLimiter{limit: limit, window: window, now: now, key: key, clients: map[string]*rateWindow{}}
}

func (l *rateLimiter) fingerprint(ip string) string {
	mac := hmac.New(sha256.New, l.key)
	mac.Write([]byte(ip))
	return hex.EncodeToString(mac.Sum(nil))
}

func (l *rateLimiter) allow(ip string) bool {
	id := l.fingerprint(ip)
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if now.Sub(l.lastSweep) >= l.window {
		for k, w := range l.clients {
			if now.Sub(w.start) >= l.window {
				delete(l.clients, k)
			}
		}
		l.lastSweep = now
	}
	w, ok := l.clients[id]
	if !ok || now.Sub(w.start) >= l.window {
		l.clients[id] = &rateWindow{start: now, count: 1}
		return true
	}
	if w.count >= l.limit {
		return false
	}
	w.count++
	return true
}

func retryAfterSeconds(window time.Duration) string {
	secs := int(window / time.Second)
	if secs < 1 {
		secs = 1
	}
	return strconv.Itoa(secs)
}
