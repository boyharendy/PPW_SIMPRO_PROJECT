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
	list, err := h.usecase.GetCertificates(c.Query("kategori"), c.Query("status"), c.Query("nim"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil data sertifikat: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar sertifikat mahasiswa berhasil diambil", list)
}

func (h *SertifikatHandler) CreateCertificate(c *gin.Context) {
	var req model.StudentCertificate
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data sertifikat tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateCertificate(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Sertifikat mahasiswa berhasil diunggah", created)
}

func (h *SertifikatHandler) VerifyCertificate(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyCertificateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format verifikasi sertifikat tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.VerifyCertificate(id, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Verifikasi sertifikat berhasil disimpan", updated)
}

func (h *SertifikatHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekap sertifikat: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rekapitulasi sertifikat mahasiswa berhasil diambil", recap)
}
