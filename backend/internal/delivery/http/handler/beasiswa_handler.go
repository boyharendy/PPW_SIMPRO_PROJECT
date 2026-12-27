package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type BeasiswaHandler struct {
	usecase    usecase.BeasiswaUsecase
	lookupName func(userID string) (string, error)
}

func NewBeasiswaHandler(uc usecase.BeasiswaUsecase) *BeasiswaHandler {
	return &BeasiswaHandler{usecase: uc}
}

func (h *BeasiswaHandler) WithNameLookup(fn func(userID string) (string, error)) *BeasiswaHandler {
	h.lookupName = fn
	return h
}

func (h *BeasiswaHandler) GetRecipients(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	verifID, _, ok := scopedUserID(c, model.RoleDosenVerifikator)
	if !ok {
		return
	}
	list, err := h.usecase.GetRecipients(c.Query("status"), verifID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar penerima beasiswa: "+err.Error())
		return
	}
	if scoped {
		own := make([]*model.ScholarshipRecipient, 0, len(list))
		for _, r := range list {
			if r.MahasiswaNIM == nim {
				own = append(own, r)
			}
		}
		list = own
	}
	response.Success(c, http.StatusOK, "Daftar penerima beasiswa berhasil diambil", list)
}

func (h *BeasiswaHandler) CreateRecipient(c *gin.Context) {
	var req model.ScholarshipRecipient
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data penerima beasiswa tidak valid", err.Error())
		return
	}
	req.ID = ""
	optionalUUID(&req.MahasiswaID)
	optionalUUID(&req.DosenVerifikatorID)
	created, err := h.usecase.CreateRecipient(&req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Penerima beasiswa berhasil ditambahkan", created)
}

type updateRecipientStatusRequest struct {
	Status string `json:"status" binding:"required"`
}

func (h *BeasiswaHandler) UpdateRecipientStatus(c *gin.Context) {
	var req updateRecipientStatusRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format status penerima beasiswa tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.UpdateRecipientStatus(c.Param("id"), req.Status)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Status penerima beasiswa berhasil diperbarui", updated)
}

func (h *BeasiswaHandler) AssignVerifier(c *gin.Context) {
	var req model.AssignVerifierRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format penetapan dosen verifikator tidak valid", err.Error())
		return
	}
	nama := req.DosenVerifikatorNama
	if h.lookupName != nil {
		if found, err := h.lookupName(req.DosenVerifikatorID); err == nil && found != "" {
			nama = found
		}
	}
	updated, err := h.usecase.AssignVerifier(c.Param("id"), req.DosenVerifikatorID, nama)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Dosen verifikator penerima beasiswa berhasil ditetapkan", updated)
}

func (h *BeasiswaHandler) GetWorkLogs(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	filterNIM := c.Query("mahasiswa_nim")
	if scoped {
		filterNIM = nim
	}
	verifID, _, ok := scopedUserID(c, model.RoleDosenVerifikator)
	if !ok {
		return
	}
	list, err := h.usecase.GetWorkLogs(c.Query("penerima_id"), filterNIM, c.Query("status"), verifID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil log jam karya: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar log jam karya berhasil diambil", list)
}

func (h *BeasiswaHandler) CreateWorkLog(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.WorkLog
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format log jam karya tidak valid", err.Error())
		return
	}
	req.ID = ""
	req.DosenVerifikatorID = nil
	created, err := h.usecase.CreateWorkLog(&req, nim)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Log jam karya berhasil dicatat", created)
}

func (h *BeasiswaHandler) UpdateWorkLog(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.WorkLog
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format log jam karya tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.UpdateWorkLog(c.Param("id"), &req, nim)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Log jam karya berhasil diajukan ulang", updated)
}

func (h *BeasiswaHandler) VerifyWorkLog(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyWorkLogRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format verifikasi jam karya tidak valid", err.Error())
		return
	}
	req.VerifikatorNama = actorName(c, req.VerifikatorNama)
	verifID, _, ok := scopedUserID(c, model.RoleDosenVerifikator)
	if !ok {
		return
	}
	updated, err := h.usecase.VerifyWorkLog(id, &req, verifID)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Verifikasi jam karya berhasil disimpan", updated)
}

func (h *BeasiswaHandler) GetRecap(c *gin.Context) {
	verifID, _, ok := scopedUserID(c, model.RoleDosenVerifikator)
	if !ok {
		return
	}
	recap, err := h.usecase.GetRecap(verifID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekap beasiswa: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rekap pemenuhan jam karya beasiswa berhasil diambil", recap)
}
