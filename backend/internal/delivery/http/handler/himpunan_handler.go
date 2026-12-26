package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type HimpunanHandler struct {
	usecase usecase.HimpunanUsecase
}

func NewHimpunanHandler(uc usecase.HimpunanUsecase) *HimpunanHandler {
	return &HimpunanHandler{usecase: uc}
}

func (h *HimpunanHandler) GetProkers(c *gin.Context) {
	list, err := h.usecase.GetProkers(c.Query("periode"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil program kerja himpunan: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar program kerja himpunan berhasil diambil", list)
}

func (h *HimpunanHandler) CreateProker(c *gin.Context) {
	var req model.HimpunanProker
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data proker himpunan tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateProker(&req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Program kerja himpunan berhasil didaftarkan", created)
}

func (h *HimpunanHandler) GetProposals(c *gin.Context) {
	list, err := h.usecase.GetProposals(c.Query("proker_id"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar proposal himpunan: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar proposal himpunan berhasil diambil", list)
}

func (h *HimpunanHandler) CreateProposal(c *gin.Context) {
	var req model.HimpunanProposal
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format proposal himpunan tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateProposal(&req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Proposal kegiatan berhasil diajukan ke Kaprodi", created)
}

func (h *HimpunanHandler) VerifyProposal(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyHimpunanRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format keputusan Kaprodi tidak valid", err.Error())
		return
	}
	req.KaprodiNama = actorName(c, req.KaprodiNama)
	updated, err := h.usecase.VerifyProposalByKaprodi(id, &req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Keputusan Kaprodi terhadap proposal berhasil disimpan", updated)
}

func (h *HimpunanHandler) GetLpjs(c *gin.Context) {
	list, err := h.usecase.GetLpjs(c.Query("proker_id"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar LPJ himpunan: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar LPJ himpunan berhasil diambil", list)
}

func (h *HimpunanHandler) CreateLpj(c *gin.Context) {
	var req model.HimpunanLpj
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format LPJ himpunan tidak valid", err.Error())
		return
	}
	created, err := h.usecase.CreateLpj(&req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "LPJ kegiatan berhasil diunggah untuk pengesahan Kaprodi", created)
}

func (h *HimpunanHandler) VerifyLpj(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyHimpunanRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format pengesahan LPJ Kaprodi tidak valid", err.Error())
		return
	}
	req.KaprodiNama = actorName(c, req.KaprodiNama)
	updated, err := h.usecase.VerifyLpjByKaprodi(id, &req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Pengesahan LPJ oleh Kaprodi berhasil disimpan", updated)
}

func (h *HimpunanHandler) GetAnalysis(c *gin.Context) {
	reports, err := h.usecase.GetDeviationAnalysis()
	if err != nil {
		response.InternalServerError(c, "Gagal menghitung analisis deviasi proker: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Analisis kesesuaian Proker-Proposal-LPJ berhasil dihitung", reports)
}

// ReviseProposal: Pengurus Himpunan mengirim ulang proposal berstatus PERLU_REVISI.
func (h *HimpunanHandler) ReviseProposal(c *gin.Context) {
	var req model.ReviseHimpunanRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format revisi proposal tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.ReviseProposal(c.Param("id"), &req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Perbaikan proposal berhasil dikirim ulang ke Kaprodi", updated)
}

// ReviseLpj: Pengurus Himpunan mengirim ulang LPJ berstatus PERLU_REVISI.
func (h *HimpunanHandler) ReviseLpj(c *gin.Context) {
	var req model.ReviseHimpunanRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format revisi LPJ tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.ReviseLpj(c.Param("id"), &req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Perbaikan LPJ berhasil dikirim ulang ke Kaprodi", updated)
}
