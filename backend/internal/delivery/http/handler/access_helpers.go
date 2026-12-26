package handler

import (
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

// writeUsecaseError memetakan galat bertipe dari usecase ke kode HTTP.
// Galat lain dianggap kesalahan validasi masukan (400).
func writeUsecaseError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, usecase.ErrAccessDenied):
		response.Forbidden(c, err.Error())
	case errors.Is(err, usecase.ErrNotFound):
		response.NotFound(c, err.Error())
	case errors.Is(err, usecase.ErrInvalidState):
		response.Error(c, http.StatusConflict, err.Error(), "INVALID_STATE", nil)
	default:
		response.BadRequest(c, err.Error(), nil)
	}
}

// studentScope mengembalikan NIM pengguna bila peran aktifnya mahasiswa.
// scoped=true berarti data wajib dibatasi ke NIM tersebut. Bila NIM tidak
// tersedia, respons 403 sudah ditulis dan ok=false: pemanggil harus berhenti,
// karena filter NIM kosong di repository berarti "semua mahasiswa".
func studentScope(c *gin.Context) (nim string, scoped bool, ok bool) {
	nim, scoped = middleware.StudentNIM(c)
	if scoped && strings.TrimSpace(nim) == "" {
		response.Forbidden(c, "Akses ditolak: identitas mahasiswa tidak dapat diverifikasi")
		return "", true, false
	}
	return nim, scoped, true
}

func isUUID(value string) bool {
	_, err := uuid.Parse(strings.TrimSpace(value))
	return err == nil
}

// optionalUUID membuang referensi yang bukan UUID (misalnya ID contoh dari
// frontend seperti "u-dosen1") agar insert ke kolom UUID tidak ditolak database.
func optionalUUID(ref **string) {
	if *ref != nil && !isUUID(**ref) {
		*ref = nil
	}
}

// currentUserUUID mengembalikan ID pengguna yang login bila berbentuk UUID
// (ID profil Supabase); selain itu nil.
func currentUserUUID(c *gin.Context) *string {
	id := c.GetString(middleware.CtxUserID)
	if !isUUID(id) {
		return nil
	}
	return &id
}
