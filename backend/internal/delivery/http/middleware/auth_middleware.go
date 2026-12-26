package middleware

import (
	"context"
	"slices"
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/response"
)

const (
	CtxUserID     = "user_id"
	CtxUserEmail  = "user_email"
	CtxUserRoles  = "user_roles"
	CtxActiveRole = "active_role"
)

func AuthMiddleware(authenticate func(context.Context, string) (*model.User, error)) gin.HandlerFunc {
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

		tokenString := parts[1]
		user, err := authenticate(c.Request.Context(), tokenString)
		if err != nil {
			response.Unauthorized(c, "Token tidak valid atau sudah kadaluarsa")
			c.Abort()
			return
		}

		// Store user details in context
		c.Set("principal", user)
		c.Set(CtxUserID, user.ID)
		c.Set(CtxUserEmail, user.Email)
		c.Set(CtxUserRoles, user.Roles)
		c.Set(CtxActiveRole, user.ActiveRole)
		c.Set("is_violence_handler", user.PenangananKekerasan)

		c.Next()
	}
}

// roleAlias maps legacy or specific roles to the 13 canonical actors (SKPL Bab 2)
var roleAlias = map[model.Role]model.Role{
	model.RoleKoordKP:          model.RoleKoordKP_PSI_PDLK,
	model.RoleKoordPSI:         model.RoleKoordKP_PSI_PDLK,
	model.RoleKoordPDLK:        model.RoleKoordKP_PSI_PDLK,
	model.RolePetugasKekerasan: model.RolePengelolaAduan,
	model.RoleHimpunan:         model.RolePengurusHimpunan,
	model.RoleMitraEksternal:   model.RoleMitra,
}

// NormalizeRole resolves aliases to canonical 13 roles
func NormalizeRole(r model.Role) model.Role {
	if canonical, ok := roleAlias[r]; ok {
		return canonical
	}
	return r
}

// ActiveRole safely extracts the active role from gin context
func ActiveRole(c *gin.Context) model.Role {
	val, exists := c.Get(CtxActiveRole)
	if !exists || val == nil {
		return ""
	}
	switch v := val.(type) {
	case model.Role:
		return v
	case string:
		return model.Role(v)
	default:
		return ""
	}
}

// RequireRole guards endpoints by specific roles (with canonical role normalization).
// Bila peran aktif tidak berhak tetapi akunnya memegang peran lain yang berhak, permintaan ini
// dijalankan sebagai peran itu. Peran yang diminta khusus lewat ?peran= tidak diganti.
func RequireRole(allowedRoles ...model.Role) gin.HandlerFunc {
	return func(c *gin.Context) {
		activeRole := ActiveRole(c)
		if activeRole == "" {
			response.Forbidden(c, "Akses ditolak: role tidak ditemukan")
			c.Abort()
			return
		}

		allowed := func(role model.Role) bool {
			return slices.ContainsFunc(allowedRoles, func(r model.Role) bool { return NormalizeRole(r) == NormalizeRole(role) })
		}
		if allowed(activeRole) {
			c.Next()
			return
		}
		if i := slices.IndexFunc(HeldRoles(c), allowed); i >= 0 && c.Query("peran") == "" {
			useRole(c, HeldRoles(c)[i])
			c.Next()
			return
		}

		response.Forbidden(c, "Akses ditolak: Anda tidak memiliki wewenang untuk tindakan ini")
		c.Abort()
	}
}

// useRole memakai peran lain milik akun ini untuk satu permintaan; peran aktif sesinya tidak berubah.
func useRole(c *gin.Context, role model.Role) {
	c.Set(CtxActiveRole, role)
	if user, ok := c.Value("principal").(*model.User); ok {
		view := *user
		view.ActiveRole = role
		c.Set("principal", &view)
	}
}

// DenyRoleWithMessage explicitly blocks specified roles with a custom 403 Forbidden message
func DenyRoleWithMessage(blockedRole model.Role, message string) gin.HandlerFunc {
	return func(c *gin.Context) {
		activeRoleVal, exists := c.Get(CtxActiveRole)
		if exists && activeRoleVal.(model.Role) == blockedRole {
			response.Forbidden(c, message)
			c.Abort()
			return
		}
		c.Next()
	}
}
