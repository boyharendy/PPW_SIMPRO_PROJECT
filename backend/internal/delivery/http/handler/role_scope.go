package handler

import (
	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/response"
)

// activeRole mengembalikan peran aktif pengguna dari token.
func activeRole(c *gin.Context) model.Role {
	if v, ok := c.Get(middleware.CtxActiveRole); ok {
		if r, ok := v.(model.Role); ok {
			return r
		}
	}
	return ""
}

// scopedUserID: bila peran aktif sama dengan `role`, kembalikan id pengguna
// (scoped = true) agar usecase membatasi data ke milik pengguna tersebut.
// Gagal tertutup (403) bila id pengguna tidak ada di token.
func scopedUserID(c *gin.Context, role model.Role) (userID string, scoped bool, ok bool) {
	if activeRole(c) != role {
		return "", false, true
	}
	userID = c.GetString(middleware.CtxUserID)
	if userID == "" {
		response.Forbidden(c, "Akses ditolak: identitas pengguna tidak ditemukan")
		c.Abort()
		return "", true, false
	}
	return userID, true, true
}
