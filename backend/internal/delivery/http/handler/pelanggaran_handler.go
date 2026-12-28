package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type PelanggaranHandler struct {
	usecase usecase.PelanggaranUsecase
}

func NewPelanggaranHandler(uc usecase.PelanggaranUsecase) *PelanggaranHandler {
	return &PelanggaranHandler{usecase: uc}
}

// violationActor: peran aktif & akun yang login, dipakai usecase untuk membatasi
// kasus ke dosen yang ditugaskan.
func violationActor(c *gin.Context) usecase.ViolationActor {
	return usecase.ViolationActor{Role: activeRole(c), UserID: c.GetString(middleware.CtxUserID)}
}

func (h *PelanggaranHandler) GetViolations(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	filterNIM := c.Query("nim")
	if scoped {
		filterNIM = nim
	}
	list, err := h.usecase.GetViolations(filterNIM, c.Query("status"), violationActor(c))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil data pelanggaran: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar pelanggaran mahasiswa berhasil diambil", list)
}

func (h *PelanggaranHandler) CreateViolation(c *gin.Context) {
	var req model.StudentViolation
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data pelanggaran tidak valid", err.Error())
		return
	}
	req.ID = ""
	optionalUUID(&req.DosenWaliID)
	optionalUUID(&req.DosenVerifikatorID)
	// Dosen pencatat adalah pengguna yang sedang login, bukan isian form.
	req.DosenPencatatID = currentUserUUID(c)
	req.DosenPencatatNama = actorName(c, req.DosenPencatatNama)
	created, err := h.usecase.CreateViolation(&req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Pelanggaran mahasiswa berhasil dicatat", created)
}

func (h *PelanggaranHandler) GetSanctionLogs(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	filterNIM := c.Query("nim")
	if scoped {
		filterNIM = nim
	}
	list, err := h.usecase.GetSanctionLogs(c.Query("violation_id"), filterNIM, c.Query("status"), violationActor(c))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil log pelaksanaan sanksi: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar pelaksanaan sanksi sosial berhasil diambil", list)
}

func (h *PelanggaranHandler) CreateSanctionLog(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.SanctionActivityLog
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format log sanksi sosial tidak valid", err.Error())
		return
	}
	req.ID = ""
	created, err := h.usecase.CreateSanctionLog(&req, nim, violationActor(c))
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Pelaksanaan sanksi sosial berhasil dikirim untuk verifikasi", created)
}

func (h *PelanggaranHandler) VerifySanctionLog(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifySanctionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format verifikasi sanksi tidak valid", err.Error())
		return
	}
	req.VerifikatorNama = actorName(c, req.VerifikatorNama)
	updated, err := h.usecase.VerifySanctionLog(id, &req, violationActor(c))
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Verifikasi sanksi sosial berhasil diperbarui", updated)
}

func (h *PelanggaranHandler) GetRetentionLogs(c *gin.Context) {
	list, err := h.usecase.GetRetentionLogs()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil log retensi UU PDP: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Log retensi UU PDP berhasil diambil", list)
}

func (h *PelanggaranHandler) PurgeInactiveStudent(c *gin.Context) {
	var req model.RetentionPurgeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format permintaan retensi tidak valid", err.Error())
		return
	}
	req.Operator = actorName(c, req.Operator)
	logEntry, err := h.usecase.PurgeInactiveStudent(&req)
	if err != nil {
		// 409 bila mahasiswa masih aktif, 404 bila NIM tidak punya data pelanggaran.
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Data pelanggaran mahasiswa non-aktif berhasil dihapus permanen (UU PDP)", logEntry)
}
