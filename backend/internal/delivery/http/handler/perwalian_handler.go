package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type PerwalianHandler struct {
	usecase usecase.PerwalianUsecase
}

func NewPerwalianHandler(uc usecase.PerwalianUsecase) *PerwalianHandler {
	return &PerwalianHandler{usecase: uc}
}

func (h *PerwalianHandler) GetReports(c *gin.Context) {
	reports, err := h.usecase.GetReports()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar laporan perwalian: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar laporan perwalian berhasil diambil", reports)
}

func (h *PerwalianHandler) CreateReport(c *gin.Context) {
	var req model.ClassPerwalianReport
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format laporan perwalian tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateReport(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Laporan perwalian berhasil disimpan", created)
}

func (h *PerwalianHandler) UpdateReport(c *gin.Context) {
	if !h.permitModify(c) {
		return
	}
	id := c.Param("id")
	var req model.ClassPerwalianReport
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format pembaruan laporan perwalian tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.UpdateReport(id, &req)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "terverifikasi") {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Laporan perwalian berhasil diperbarui", updated)
}

func (h *PerwalianHandler) DeleteReport(c *gin.Context) {
	if !h.permitModify(c) {
		return
	}
	id := c.Param("id")
	if err := h.usecase.DeleteReport(id); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "terverifikasi") {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Laporan perwalian berhasil dihapus", nil)
}

func (h *PerwalianHandler) permitModify(c *gin.Context) bool {
	existing, err := h.usecase.GetReportByID(c.Param("id"))
	if err != nil {
		response.NotFound(c, "Laporan perwalian tidak ditemukan")
		return false
	}
	if !existing.Editable() {
		response.Forbidden(c, "Laporan perwalian yang sudah terverifikasi tidak dapat diubah atau dihapus")
		return false
	}
	role := middleware.NormalizeRole(middleware.ActiveRole(c))
	switch role {
	case model.RoleKetuaKelas, model.RoleDosenWali, model.RoleKaprodi, model.RoleAdminProdi:
		return true
	default:
		response.Forbidden(c, "Tidak berwenang mengubah atau menghapus laporan perwalian ini")
		return false
	}
}
