package middleware

import (
	"strings"

	"github.com/gin-gonic/gin"
)

// CtxActorName menyimpan nama lengkap pengguna yang login untuk jejak audit
// (verifikator, Kaprodi, operator retensi).
const CtxActorName = "actor_name"

// ResolveActorName mengisi CtxActorName dari direktori pengguna. Bila nama
// tidak ditemukan, context dibiarkan kosong dan handler memakai email akun.
// Gangguan baca direktori tidak menghentikan permintaan karena nama hanya
// keterangan; hak akses tetap ditentukan token.
func ResolveActorName(lookup func(userID string) (string, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		if lookup != nil {
			if name, err := lookup(c.GetString(CtxUserID)); err == nil {
				if name = strings.TrimSpace(name); name != "" {
					c.Set(CtxActorName, name)
				}
			}
		}
		c.Next()
	}
}
