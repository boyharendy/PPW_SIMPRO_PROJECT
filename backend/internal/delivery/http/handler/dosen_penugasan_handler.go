package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

// Daftar dosen untuk form penunjukan hanya berisi akun aktif yang sudah memegang
// peran yang dibutuhkan (diberikan lewat Pengaturan Peran).
func writeDosenOptions(c *gin.Context, list []usecase.DosenOption, err error) {
	if err != nil {
		response.InternalServerError(c, "Gagal memuat daftar dosen: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar dosen berhasil diambil", list)
}

// GetDosenWaliOptions: akun berperan Dosen Wali untuk penetapan oleh Kaprodi.
func (h *PerwalianHandler) GetDosenWaliOptions(c *gin.Context) {
	list, err := h.usecase.GetDosenWaliOptions()
	writeDosenOptions(c, list, err)
}

// GetVerifierOptions: akun berperan Dosen Verifikator untuk penerima beasiswa.
func (h *BeasiswaHandler) GetVerifierOptions(c *gin.Context) {
	list, err := h.usecase.GetVerifierOptions()
	writeDosenOptions(c, list, err)
}

// GetPembinaOptions: akun berperan Dosen Pembina untuk direktori UKM.
func (h *UkmHandler) GetPembinaOptions(c *gin.Context) {
	list, err := h.usecase.GetPembinaOptions()
	writeDosenOptions(c, list, err)
}

// GetDosenOptions: akun berperan DOSEN_VERIFIKATOR atau DOSEN_WALI (?peran=).
func (h *PelanggaranHandler) GetDosenOptions(c *gin.Context) {
	peran := strings.ToUpper(strings.TrimSpace(c.Query("peran")))
	if peran != string(model.RoleDosenVerifikator) && peran != string(model.RoleDosenWali) {
		response.BadRequest(c, "Parameter peran harus DOSEN_VERIFIKATOR atau DOSEN_WALI", nil)
		return
	}
	list, err := h.usecase.GetDosenOptions(peran)
	writeDosenOptions(c, list, err)
}

// UpdateAssignment: Kaprodi mengganti Dosen Verifikator dan Dosen Wali kasus.
func (h *PelanggaranHandler) UpdateAssignment(c *gin.Context) {
	var req model.UpdateViolationAssignmentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Dosen verifikator wajib dipilih", err.Error())
		return
	}
	optionalUUID(&req.DosenWaliID)
	updated, err := h.usecase.UpdateAssignment(c.Param("id"), &req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Penugasan dosen kasus pelanggaran berhasil diperbarui", updated)
}
