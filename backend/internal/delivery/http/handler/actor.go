package handler

import (
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
)

// actorName mengembalikan nama pengguna yang login untuk jejak audit. Urutan:
// profil dari middleware auth ("principal", bila tersedia), nama dari
// direktori pengguna, lalu email akun. Isian form (fallback) hanya dipakai
// bila tidak ada identitas sama sekali.
func actorName(c *gin.Context, fallback string) string {
	if v, ok := c.Get("principal"); ok {
		if u, ok := v.(*model.User); ok && u != nil && strings.TrimSpace(u.NamaLengkap) != "" {
			return strings.TrimSpace(u.NamaLengkap)
		}
	}
	if name := strings.TrimSpace(c.GetString(middleware.CtxActorName)); name != "" {
		return name
	}
	if email := strings.TrimSpace(c.GetString(middleware.CtxUserEmail)); email != "" {
		return email
	}
	return strings.TrimSpace(fallback)
}
