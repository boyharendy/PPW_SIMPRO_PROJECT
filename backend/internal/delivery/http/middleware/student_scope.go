package middleware

import (
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/response"
)

// CtxStudentNIM menyimpan NIM milik pengguna yang login bila peran aktifnya
// termasuk peran mahasiswa (lihat studentScopedRoles).
const CtxStudentNIM = "student_nim"

// Peran mahasiswa hanya boleh melihat dan mengubah data miliknya sendiri.
var studentScopedRoles = map[model.Role]bool{
	model.RoleMahasiswa:  true,
	model.RoleKetuaKelas: true,
}

func activeRoleFromContext(c *gin.Context) model.Role {
	val, ok := c.Get(CtxActiveRole)
	if !ok {
		return ""
	}
	switch r := val.(type) {
	case model.Role:
		return r
	case string:
		return model.Role(r)
	default:
		return ""
	}
}

// ResolveStudentIdentity mencari NIM pengguna untuk peran mahasiswa dan
// menyimpannya di context. Permintaan ditolak bila NIM tidak bisa dipastikan,
// supaya data mahasiswa lain tidak pernah ikut terkirim.
// Peran non-mahasiswa diteruskan tanpa perubahan.
func ResolveStudentIdentity(lookup func(userID string) (string, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !studentScopedRoles[activeRoleFromContext(c)] {
			c.Next()
			return
		}
		if lookup == nil {
			response.Forbidden(c, "Akses ditolak: identitas mahasiswa tidak dapat diverifikasi")
			c.Abort()
			return
		}
		nim, err := lookup(c.GetString(CtxUserID))
		if err != nil {
			response.InternalServerError(c, "Gagal memverifikasi identitas mahasiswa")
			c.Abort()
			return
		}
		nim = strings.TrimSpace(nim)
		if nim == "" {
			response.Forbidden(c, "Akses ditolak: akun mahasiswa belum terhubung dengan NIM. Hubungi Admin Prodi.")
			c.Abort()
			return
		}
		c.Set(CtxStudentNIM, nim)
		c.Next()
	}
}

// StudentNIM mengembalikan NIM pengguna dan true bila permintaan harus dibatasi
// ke data mahasiswa tersebut. Untuk peran lain hasilnya ("", false).
func StudentNIM(c *gin.Context) (string, bool) {
	if !studentScopedRoles[activeRoleFromContext(c)] {
		return "", false
	}
	// Bila middleware ResolveStudentIdentity tidak terpasang, NIM kosong dan
	// pemanggil tetap dibatasi (fail closed): filter dengan NIM kosong tidak
	// mengembalikan data siapa pun.
	return c.GetString(CtxStudentNIM), true
}
