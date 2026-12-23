package handler

import (
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/export"
	"simpro-backend/pkg/response"
)

type EvaluationHandler struct {
	usecase usecase.EvaluationUsecase
}

func NewEvaluationHandler(uc usecase.EvaluationUsecase) *EvaluationHandler {
	return &EvaluationHandler{usecase: uc}
}

func (h *EvaluationHandler) GetEvaluations(c *gin.Context) {
	evals, err := h.usecase.GetEvaluations()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar evaluasi perkuliahan: "+err.Error())
		return
	}
	if evaluationLecturer(c) {
		mine := make([]*model.CourseEvaluation, 0)
		for _, e := range evals {
			if h.usecase.CheckClassOwner(e.CourseClassID, c.GetString(middleware.CtxUserID)) == nil {
				mine = append(mine, e)
			}
		}
		evals = mine
	}
	response.Success(c, http.StatusOK, "Daftar evaluasi perkuliahan berhasil diambil", evals)
}

// evaluationLecturer: dosen hanya boleh mengakses evaluasi kelas yang diampunya; GKM/Kaprodi melihat semua.
func evaluationLecturer(c *gin.Context) bool {
	role := middleware.NormalizeRole(middleware.ActiveRole(c))
	return role == model.RoleDosen || role == model.RoleDosenVerifikator
}

func (h *EvaluationHandler) classAllowed(c *gin.Context, classID string) bool {
	if !evaluationLecturer(c) {
		return true
	}
	err := h.usecase.CheckClassOwner(classID, c.GetString(middleware.CtxUserID))
	switch {
	case err == nil:
		return true
	case errors.Is(err, usecase.ErrNotClassLecturer):
		response.Forbidden(c, "Evaluasi ini milik kelas yang diampu dosen lain")
	default:
		response.NotFound(c, "Kelas perkuliahan tidak ditemukan")
	}
	return false
}

func (h *EvaluationHandler) GetEvaluationByID(c *gin.Context) {
	id := c.Param("id")
	eval, err := h.usecase.GetEvaluationByID(id)
	if err != nil {
		response.NotFound(c, "Evaluasi perkuliahan tidak ditemukan")
		return
	}
	if !h.classAllowed(c, eval.CourseClassID) {
		return
	}
	response.Success(c, http.StatusOK, "Detail evaluasi perkuliahan berhasil diambil", eval)
}

func (h *EvaluationHandler) GetEvaluationByClass(c *gin.Context) {
	classID := c.Param("classId")
	if !h.classAllowed(c, classID) {
		return
	}
	eval, err := h.usecase.GetEvaluationByClass(classID)
	if err != nil {
		response.NotFound(c, "Evaluasi untuk kelas ini belum diisi")
		return
	}
	response.Success(c, http.StatusOK, "Detail evaluasi perkuliahan berhasil diambil", eval)
}

func (h *EvaluationHandler) SaveEvaluation(c *gin.Context) {
	var req model.CourseEvaluation
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data evaluasi perkuliahan tidak valid", err.Error())
		return
	}
	if id := c.Param("id"); id != "" && req.ID == "" {
		req.ID = id
	}
	if req.CourseClassID == "" && req.ID != "" {
		if stored, err := h.usecase.GetEvaluationByID(req.ID); err == nil {
			req.CourseClassID = stored.CourseClassID
		}
	}
	if req.CourseClassID == "" {
		response.BadRequest(c, "Kelas perkuliahan wajib dipilih", nil)
		return
	}
	if !h.classAllowed(c, req.CourseClassID) {
		return
	}
	// Pengisi selalu dari sesi; hasil tinjauan hanya ditetapkan lewat endpoint peninjauan.
	req.DiisiOleh = c.GetString(middleware.CtxUserID)
	req.CatatanGKM, req.DitinjauOleh, req.DitinjauAt, req.FeedbackSummary = "", "", nil, nil
	saved, err := h.usecase.SaveEvaluation(&req)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "sudah ditinjau") {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Evaluasi perkuliahan berhasil disimpan", saved)
}

func (h *EvaluationHandler) DeleteEvaluation(c *gin.Context) {
	id := c.Param("id")
	existing, err := h.usecase.GetEvaluationByID(id)
	if err != nil {
		existing, err = h.usecase.GetEvaluationByClass(id)
		if err != nil {
			response.NotFound(c, "Evaluasi perkuliahan tidak ditemukan")
			return
		}
	}
	role := middleware.NormalizeRole(middleware.ActiveRole(c))
	userID := strings.TrimSpace(c.GetString(middleware.CtxUserID))
	isOwner := h.usecase.CheckClassOwner(existing.CourseClassID, userID) == nil
	if role != model.RoleKaprodi && !((role == model.RoleDosen || role == model.RoleDosenVerifikator) && isOwner) {
		response.Forbidden(c, "Tidak berwenang menghapus evaluasi perkuliahan ini")
		return
	}
	if err := h.usecase.DeleteEvaluation(existing.ID); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "sudah ditinjau") {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Draf evaluasi perkuliahan berhasil dihapus", nil)
}

func (h *EvaluationHandler) SubmitEvaluation(c *gin.Context) {
	classID := c.Param("classId")
	if !h.classAllowed(c, classID) {
		return
	}
	if err := h.usecase.SubmitEvaluation(classID); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "sudah ditinjau") {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Evaluasi perkuliahan berhasil diserahkan secara final", nil)
}

func (h *EvaluationHandler) GetImprovementPlansByCourse(c *gin.Context) {
	courseID := c.Param("courseId")
	plans, err := h.usecase.GetImprovementPlansByCourse(courseID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rencana perbaikan mata kuliah: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rencana perbaikan dari evaluasi semester sebelumnya", plans)
}

func (h *EvaluationHandler) UpdateImprovementPlan(c *gin.Context) {
	planID := c.Param("planId")
	var req struct {
		Status           string `json:"status"`
		StatusPenerapan  string `json:"status_penerapan"`
		AppliedInRpsID   string `json:"applied_in_rps_id"`
		CatatanPenerapan string `json:"catatan_penerapan"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format update rencana perbaikan tidak valid", err.Error())
		return
	}
	status := req.Status
	if status == "" {
		status = req.StatusPenerapan
	}
	if err := h.usecase.UpdateImprovementPlan(planID, status, req.AppliedInRpsID, req.CatatanPenerapan); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Status penerapan rencana perbaikan RPS berhasil diperbarui", nil)
}

func (h *EvaluationHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekapitulasi evaluasi: "+err.Error())
		return
	}
	if sendExport(c, "rekap-evaluasi-cpmk", export.ExportEvaluationRecapCSV(recap)) {
		return
	}
	response.Success(c, http.StatusOK, "Rekapitulasi post evaluasi perkuliahan", recap)
}


// GET /evaluations/:id/student-feedback (Umpan Balik EDOM Mahasiswa)
func (h *EvaluationHandler) GetStudentFeedback(c *gin.Context) {
	id := c.Param("id")
	classID := id
	if eval, err := h.usecase.GetEvaluationByID(id); err == nil {
		classID = eval.CourseClassID
	}
	if !h.classAllowed(c, classID) {
		return
	}
	fb, err := h.usecase.GetStudentFeedback(id)
	if err != nil {
		response.NotFound(c, "Umpan balik mahasiswa tidak ditemukan: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Umpan balik mahasiswa (EDOM) berhasil diambil", fb)
}

// POST /evaluations/:id/review (Tinjauan Tim GKM)
func (h *EvaluationHandler) ReviewEvaluation(c *gin.Context) {
	id := c.Param("id")
	reviewerID := c.GetString(middleware.CtxUserID)

	var req struct {
		CatatanGKM       string                         `json:"catatan_gkm" binding:"required"`
		Rekomendasi      string                         `json:"rekomendasi"`
		ImprovementPlans []*model.CourseImprovementPlan `json:"improvement_plans"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data tinjauan GKM tidak valid", err.Error())
		return
	}

	if err := h.usecase.ReviewEvaluation(id, reviewerID, req.CatatanGKM, req.Rekomendasi, req.ImprovementPlans); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Tinjauan evaluasi perkuliahan oleh tim GKM berhasil disimpan", nil)
}
