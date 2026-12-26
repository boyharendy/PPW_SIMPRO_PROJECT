package middleware

import (
	"slices"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/response"
)

// HeldRoles mengembalikan peran yang dipegang akun yang login, tanpa mitra karena mitra tidak punya beranda.
func HeldRoles(c *gin.Context) []model.Role {
	held, _ := c.Get(CtxUserRoles)
	roles, _ := held.([]model.Role)
	return slices.DeleteFunc(slices.Clone(roles), func(r model.Role) bool {
		return r == model.RoleMitra || r == model.RoleMitraEksternal
	})
}

// AsHeldRole menjalankan satu permintaan baca sebagai peran lain milik akun yang sama (?peran=),
// tanpa mengubah peran aktif sesinya. Peran yang tidak dipegang ditolak.
func AsHeldRole() gin.HandlerFunc {
	return func(c *gin.Context) {
		if want := model.Role(c.Query("peran")); want != "" {
			if !slices.Contains(HeldRoles(c), want) {
				response.Forbidden(c, "Akses ditolak: akun Anda tidak memegang peran tersebut")
				c.Abort()
				return
			}
			c.Set(CtxActiveRole, want)
		}
		c.Next()
	}
}
