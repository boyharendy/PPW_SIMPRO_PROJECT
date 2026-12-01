package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type BeasiswaHandler struct {
	usecase usecase.BeasiswaUsecase
}

func NewBeasiswaHandler(uc usecase.BeasiswaUsecase) *BeasiswaHandler {
	return &BeasiswaHandler{usecase: uc}
}

func (h *BeasiswaHandler) GetRecipients(c *gin.Context) {
	list, err := h.usecase.GetRecipients(c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar penerima beasiswa: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar penerima beasiswa berhasil diambil", list)
}

func (h *BeasiswaHandler) CreateRecipient(c *gin.Context) {
	var req model.ScholarshipRecipient
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data penerima beasiswa tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateRecipient(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Penerima beasiswa berhasil ditambahkan", created)
}

func (h *BeasiswaHandler) GetWorkLogs(c *gin.Context) {
	list, err := h.usecase.GetWorkLogs(c.Query("penerima_id"), c.Query("mahasiswa_nim"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil log jam karya: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar log jam karya berhasil diambil", list)
}

func (h *BeasiswaHandler) CreateWorkLog(c *gin.Context) {
	var req model.WorkLog
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format log jam karya tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateWorkLog(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Log jam karya berhasil dicatat", created)
}

func (h *BeasiswaHandler) VerifyWorkLog(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyWorkLogRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format verifikasi jam karya tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.VerifyWorkLog(id, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Verifikasi jam karya berhasil disimpan", updated)
}

func (h *BeasiswaHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekap beasiswa: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rekap pemenuhan jam karya beasiswa berhasil diambil", recap)
}
