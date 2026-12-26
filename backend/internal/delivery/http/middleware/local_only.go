package middleware

import (
	"net"
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/pkg/response"
)

// LocalOnly menolak permintaan yang tidak berasal dari komputer ini. Permintaan lewat
// frontend (next dev) datang dari 127.0.0.1, jadi alamat yang dibuka pengguna ikut diperiksa.
func LocalOnly() gin.HandlerFunc {
	return func(c *gin.Context) {
		remote, _, err := net.SplitHostPort(c.Request.RemoteAddr)
		ok := err == nil && loopback(remote) && loopback(hostname(c.Request.Host))
		for _, header := range []string{"X-Forwarded-Host", "X-Forwarded-For"} {
			for _, value := range strings.Split(strings.Join(c.Request.Header.Values(header), ","), ",") {
				if value = strings.TrimSpace(value); value != "" {
					ok = ok && loopback(hostname(value))
				}
			}
		}
		if !ok {
			response.Forbidden(c, "Server pengembangan ini hanya bisa dibuka dari komputer yang menjalankan server")
			c.Abort()
			return
		}
		c.Next()
	}
}

func hostname(value string) string {
	if host, _, err := net.SplitHostPort(value); err == nil {
		return host
	}
	return strings.Trim(value, "[]")
}

func loopback(host string) bool {
	ip := net.ParseIP(host)
	return host == "localhost" || ip != nil && ip.IsLoopback()
}
