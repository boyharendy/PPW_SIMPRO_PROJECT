package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
)

// Akun dengan beberapa peran tidak perlu berganti peran, tetapi tidak pernah mendapat peran yang tidak dipegangnya.
func TestRequireRoleUsesAnotherHeldRole(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name, query string
		active      model.Role
		held        []model.Role
		allowed     []model.Role
		want        model.Role // kosong = ditolak
	}{
		{"peran aktif berhak", "", model.RoleKaprodi, []model.Role{model.RoleDosen, model.RoleKaprodi}, []model.Role{model.RoleDosen, model.RoleKaprodi}, model.RoleKaprodi},
		{"peran lain yang berhak", "", model.RoleKaprodi, []model.Role{model.RoleKaprodi, model.RoleDosen}, []model.Role{model.RoleDosen}, model.RoleDosen},
		{"tidak memegang peran yang berhak", "", model.RoleKaprodi, []model.Role{model.RoleKaprodi}, []model.Role{model.RoleDosen}, ""},
		{"peran diminta khusus", "?peran=KAPRODI", model.RoleKaprodi, []model.Role{model.RoleKaprodi, model.RoleDosen}, []model.Role{model.RoleDosen}, ""},
	} {
		original := &model.User{ID: "u", Roles: tc.held, ActiveRole: tc.active}
		var got model.Role
		r := gin.New()
		r.GET("/", func(c *gin.Context) {
			c.Set(CtxUserRoles, tc.held)
			c.Set(CtxActiveRole, tc.active)
			c.Set("principal", original)
		}, RequireRole(tc.allowed...), func(c *gin.Context) {
			got = ActiveRole(c)
			if p := c.MustGet("principal").(*model.User); p.ActiveRole != got {
				t.Errorf("%s: principal memakai %s, permintaan memakai %s", tc.name, p.ActiveRole, got)
			}
		})
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/"+tc.query, nil))
		if got != tc.want || (tc.want == "") != (w.Code == http.StatusForbidden) {
			t.Errorf("%s: %q %d, seharusnya %q", tc.name, got, w.Code, tc.want)
		}
		if original.ActiveRole != tc.active {
			t.Errorf("%s: peran aktif sesi ikut berubah", tc.name)
		}
	}
}
