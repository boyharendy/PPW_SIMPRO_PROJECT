package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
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

func (h *PerwalianHandler) GetClassReports(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	list, err := h.usecase.GetClassReports(c.Query("kelas"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil laporan perwalian kelas: "+err.Error())
		return
	}
	if scoped {
		// Ketua Kelas hanya melihat laporan yang ia buat sendiri.
		own := make([]*model.ClassPerwalianReport, 0, len(list))
		for _, r := range list {
			if r.KetuaKelasNIM == nim {
				own = append(own, r)
			}
		}
		list = own
	}
	response.Success(c, http.StatusOK, "Daftar laporan perwalian kelas berhasil diambil", list)
}

func (h *PerwalianHandler) CreateClassReport(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.ClassPerwalianReport
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format laporan perwalian kelas tidak valid", err.Error())
		return
	}
	req.ID = ""
	optionalUUID(&req.DosenWaliID)
	if scoped {
		req.KetuaKelasNIM = nim
	}
	created, err := h.usecase.CreateClassReport(&req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Laporan perwalian kelas berhasil disimpan", created)
}

func (h *PerwalianHandler) UpdateClassReport(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.ClassPerwalianReport
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format laporan perwalian kelas tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.UpdateClassReport(c.Param("id"), &req, nim)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Laporan perwalian kelas berhasil diperbarui", updated)
}

func (h *PerwalianHandler) VerifyClassReport(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyPerwalianRequest
	_ = c.ShouldBindJSON(&req)

	updated, err := h.usecase.VerifyClassReport(id, req.Catatan)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Laporan perwalian kelas berhasil diverifikasi", updated)
}

func (h *PerwalianHandler) GetAdvisorSessions(c *gin.Context) {
	list, err := h.usecase.GetAdvisorSessions(c.Query("kelas"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil sesi bimbingan perwalian: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar sesi bimbingan perwalian berhasil diambil", list)
}

func (h *PerwalianHandler) CreateAdvisorSession(c *gin.Context) {
	var req model.AdvisorSessionNote
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format sesi bimbingan perwalian tidak valid", err.Error())
		return
	}
	req.ID = ""
	optionalUUID(&req.DosenWaliID)
	if req.DosenWaliID == nil {
		req.DosenWaliID = currentUserUUID(c)
	}
	created, err := h.usecase.CreateAdvisorSession(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Notulen sesi bimbingan perwalian berhasil disimpan", created)
}

func (h *PerwalianHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekap perwalian: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rekap laporan perwalian berhasil diambil", recap)
}
