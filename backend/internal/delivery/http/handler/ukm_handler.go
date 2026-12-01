package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type UkmHandler struct {
	usecase usecase.UkmUsecase
}

func NewUkmHandler(uc usecase.UkmUsecase) *UkmHandler {
	return &UkmHandler{usecase: uc}
}

func (h *UkmHandler) GetDirectories(c *gin.Context) {
	list, err := h.usecase.GetDirectories(c.Query("kategori"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil direktori UKM: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Direktori UKM berhasil diambil", list)
}

func (h *UkmHandler) CreateDirectory(c *gin.Context) {
	var req model.UkmDirectory
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data UKM tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateDirectory(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Unit Kegiatan Mahasiswa berhasil ditambahkan", created)
}

func (h *UkmHandler) UpdateDirectory(c *gin.Context) {
	id := c.Param("id")
	var req model.UkmDirectory
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format pembaruan data UKM tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.UpdateDirectory(id, &req)
	if err != nil {
		response.NotFound(c, err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Data direktori UKM berhasil diperbarui", updated)
}

func (h *UkmHandler) GetMemberships(c *gin.Context) {
	list, err := h.usecase.GetMemberships(c.Query("ukm_id"), c.Query("nim"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil keanggotaan UKM: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar keanggotaan UKM berhasil diambil", list)
}

func (h *UkmHandler) CreateMembership(c *gin.Context) {
	var req model.UkmMembership
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format pendaftaran UKM tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateMembership(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Pendaftaran keanggotaan UKM berhasil diajukan", created)
}

func (h *UkmHandler) VerifyMembership(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyUkmMembershipRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format verifikasi keanggotaan UKM tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.VerifyMembership(id, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Status keanggotaan UKM berhasil diperbarui", updated)
}

func (h *UkmHandler) GetRecap(c *gin.Context) {
	stats, err := h.usecase.GetParticipationStats()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekap partisipasi UKM: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rekap partisipasi UKM per angkatan berhasil diambil", stats)
}
