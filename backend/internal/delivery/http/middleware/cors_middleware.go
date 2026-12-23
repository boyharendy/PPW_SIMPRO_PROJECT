package middleware

import (
	"net"
	"net/url"
	"strings"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

func isLocalOrPrivateLANOrigin(origin string, frontendURL string) bool {
	if origin == "" {
		return false
	}
	normalizedOrigin := strings.TrimRight(strings.TrimSpace(origin), "/")
	normalizedFrontend := strings.TrimRight(strings.TrimSpace(frontendURL), "/")
	if normalizedFrontend != "" && strings.EqualFold(normalizedOrigin, normalizedFrontend) {
		return true
	}

	parsed, err := url.Parse(origin)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return false
	}

	host := strings.ToLower(parsed.Hostname())
	if host == "localhost" || host == "127.0.0.1" || host == "::1" {
		return true
	}

	ip := net.ParseIP(host)
	return ip != nil && (ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast())
}

// CORSMiddleware hanya mengizinkan origin frontendURL (aman untuk production).
func CORSMiddleware(frontendURL string) gin.HandlerFunc {
	return CORSMiddlewareWithLocal(frontendURL, false)
}

// CORSMiddlewareWithLocal mengizinkan localhost & private LAN hanya jika allowLocalLAN bernilai true.
func CORSMiddlewareWithLocal(frontendURL string, allowLocalLAN bool) gin.HandlerFunc {
	config := cors.Config{
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Accept", "Authorization", "X-Requested-With"},
		ExposeHeaders:    []string{"Content-Length", "Authorization"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour,
	}

	normalizedFrontend := strings.TrimRight(strings.TrimSpace(frontendURL), "/")

	if allowLocalLAN {
		config.AllowOriginFunc = func(origin string) bool {
			return isLocalOrPrivateLANOrigin(origin, normalizedFrontend)
		}
	} else if normalizedFrontend != "" {
		config.AllowOrigins = []string{normalizedFrontend}
	}

	return cors.New(config)
}
