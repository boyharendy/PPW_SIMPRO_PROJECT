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
	req.ID = ""
	optionalUUID(&req.DosenPembinaID)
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
	optionalUUID(&req.DosenPembinaID)
	pembinaID, _, ok := scopedUserID(c, model.RoleDosenPembina)
	if !ok {
		return
	}
	updated, err := h.usecase.UpdateDirectory(id, &req, pembinaID)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Data direktori UKM berhasil diperbarui", updated)
}

func (h *UkmHandler) GetMemberships(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	filterNIM := c.Query("nim")
	if scoped {
		filterNIM = nim
	}
	pembinaID, pembinaScoped, ok := scopedUserID(c, model.RoleDosenPembina)
	if !ok {
		return
	}
	list, err := h.usecase.GetMemberships(c.Query("ukm_id"), filterNIM, c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil keanggotaan UKM: "+err.Error())
		return
	}
	if pembinaScoped {
		// Dosen Pembina hanya melihat pengajuan pada UKM yang ia bina.
		ownUkm, err := h.usecase.PembinaUkmIDs(pembinaID)
		if err != nil {
			response.InternalServerError(c, "Gagal mengambil keanggotaan UKM: "+err.Error())
			return
		}
		filtered := make([]*model.UkmMembership, 0, len(list))
		for _, m := range list {
			if ownUkm[m.UkmID] {
				filtered = append(filtered, m)
			}
		}
		list = filtered
	}
	response.Success(c, http.StatusOK, "Daftar keanggotaan UKM berhasil diambil", list)
}

func (h *UkmHandler) CreateMembership(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.UkmMembership
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format pendaftaran UKM tidak valid", err.Error())
		return
	}
	req.ID = ""
	ownerNIM := ""
	if scoped {
		// Mahasiswa hanya dapat mendaftarkan dirinya sendiri (NIM, nama, dan
		// angkatan dari akunnya) dan tidak dapat memverifikasi pendaftarannya.
		ownerNIM = nim
		req.MahasiswaNIM = nim
		req.Status = "MENUNGGU"
		req.DiverifikasiOleh = nil
		req.DiverifikasiAt = nil
	}
	pembinaID, _, ok := scopedUserID(c, model.RoleDosenPembina)
	if !ok {
		return
	}
	created, err := h.usecase.CreateMembership(&req, ownerNIM, pembinaID)
	if err != nil {
		writeUsecaseError(c, err)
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
	pembinaID, _, ok := scopedUserID(c, model.RoleDosenPembina)
	if !ok {
		return
	}
	req.DiverifikasiOleh = actorName(c, req.DiverifikasiOleh)
	updated, err := h.usecase.VerifyMembership(id, &req, pembinaID)
	if err != nil {
		writeUsecaseError(c, err)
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
