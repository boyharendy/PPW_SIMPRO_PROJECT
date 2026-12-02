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
	if strings.EqualFold(origin, frontendURL) {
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

func CORSMiddleware(frontendURL string) gin.HandlerFunc {
	return CORSMiddlewareWithLocal(frontendURL, false)
}

func CORSMiddlewareWithLocal(frontendURL string, allowLocalLAN bool) gin.HandlerFunc {
	config := cors.Config{
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Accept", "Authorization", "X-Requested-With"},
		ExposeHeaders:    []string{"Content-Length", "Authorization"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour,
	}
	if allowLocalLAN {
		config.AllowOriginFunc = func(origin string) bool {
			return isLocalOrPrivateLANOrigin(origin, frontendURL)
		}
	} else {
		config.AllowOrigins = []string{frontendURL}
	}

	return cors.New(config)
}
