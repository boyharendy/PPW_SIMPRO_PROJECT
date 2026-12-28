package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type SertifikatHandler struct {
	usecase usecase.SertifikatUsecase
}

func NewSertifikatHandler(uc usecase.SertifikatUsecase) *SertifikatHandler {
	return &SertifikatHandler{usecase: uc}
}

func (h *SertifikatHandler) GetCertificates(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	filterNIM := c.Query("nim")
	if scoped {
		filterNIM = nim
	}
	list, err := h.usecase.GetCertificates(c.Query("kategori"), c.Query("status"), filterNIM)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil data sertifikat: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar sertifikat mahasiswa berhasil diambil", list)
}

func (h *SertifikatHandler) CreateCertificate(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.StudentCertificate
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data sertifikat tidak valid", err.Error())
		return
	}
	req.ID = ""
	optionalUUID(&req.MahasiswaID)
	created, err := h.usecase.CreateCertificate(&req, nim)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Sertifikat mahasiswa berhasil diunggah", created)
}

func (h *SertifikatHandler) UpdateCertificate(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.StudentCertificate
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data sertifikat tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.UpdateCertificate(c.Param("id"), &req, nim)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Sertifikat mahasiswa berhasil diperbarui", updated)
}

func (h *SertifikatHandler) DeleteCertificate(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	if err := h.usecase.DeleteCertificate(c.Param("id"), nim); err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Draf sertifikat berhasil dihapus", nil)
}

func (h *SertifikatHandler) VerifyCertificate(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyCertificateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format verifikasi sertifikat tidak valid", err.Error())
		return
	}
	req.VerifikatorNama = actorName(c, req.VerifikatorNama)
	updated, err := h.usecase.VerifyCertificate(id, &req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Verifikasi sertifikat berhasil disimpan", updated)
}

// SendExpiryReminder mencatat pengingat perpanjangan sertifikat yang segera atau
// sudah kedaluwarsa; mahasiswa pemiliknya melihatnya di beranda.
func (h *SertifikatHandler) SendExpiryReminder(c *gin.Context) {
	updated, err := h.usecase.KirimPengingatKedaluwarsa(c.Param("id"))
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Pengingat perpanjangan sertifikat dikirim ke beranda mahasiswa", updated)
}

func (h *SertifikatHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekap sertifikat: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rekapitulasi sertifikat mahasiswa berhasil diambil", recap)
}
