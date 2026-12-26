package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/export"
	"simpro-backend/pkg/response"
)

type RpsHandler struct {
	usecase usecase.RpsUsecase
}

func NewRpsHandler(uc usecase.RpsUsecase) *RpsHandler {
	return &RpsHandler{usecase: uc}
}

func (h *RpsHandler) GetSubmissions(c *gin.Context) {
	courseID := c.Query("course_id")
	status := c.Query("status")
	subs, err := h.usecase.GetSubmissions(courseID, status)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar pengajuan RPS: "+err.Error())
		return
	}
	if middleware.ActiveRole(c) == model.RoleDosen {
		uid := c.GetString(middleware.CtxUserID)
		visible := make([]*model.RpsSubmission, 0)
		for _, row := range subs {
			if row.DosenPenyusunID == uid || row.Reviewer(uid) {
				visible = append(visible, row)
			}
		}
		subs = visible
	}
	response.Success(c, http.StatusOK, "Daftar pengajuan RPS berhasil diambil", subs)
}

func (h *RpsHandler) GetSubmissionByID(c *gin.Context) {
	id := c.Param("id")
	sub, err := h.usecase.GetSubmissionByID(id)
	if err != nil {
		response.NotFound(c, "Pengajuan RPS tidak ditemukan")
		return
	}
	uid := c.GetString(middleware.CtxUserID)
	if middleware.ActiveRole(c) == model.RoleDosen && sub.DosenPenyusunID != uid && !sub.Reviewer(uid) {
		response.Forbidden(c, "Akses RPS ditolak")
		return
	}
	response.Success(c, http.StatusOK, "Detail pengajuan RPS berhasil diambil", sub)
}

func (h *RpsHandler) CreateSubmission(c *gin.Context) {
	userID := c.GetString(middleware.CtxUserID)
	var req model.RpsSubmission
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data RPS tidak valid", err.Error())
		return
	}
	req.ID = ""
	req.Status = model.RpsStatusDraft
	req.ReviewerIDs = nil
	req.GkmReviewerID = ""
	req.Reviews = nil
	req.DisahkanOleh = ""
	created, err := h.usecase.CreateSubmission(userID, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Pengajuan RPS berhasil dibuat", created)
}

func (h *RpsHandler) UpdateSubmission(c *gin.Context) {
	if !h.permit(c, "edit") {
		return
	}
	id := c.Param("id")
	var req model.RpsSubmission
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data pembaruan RPS tidak valid", err.Error())
		return
	}
	req = model.RpsSubmission{
		CourseID:          req.CourseID,
		CourseName:        req.CourseName,
		AcademicPeriodID:  req.AcademicPeriodID,
		TahunAkademik:     req.TahunAkademik,
		DokumenURL:        req.DokumenURL,
		CatatanPengaju:    req.CatatanPengaju,
		CatatanPengesahan: req.CatatanPengesahan,
	}
	updated, err := h.usecase.UpdateSubmission(id, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Dokumen RPS berhasil diperbarui", updated)
}

func (h *RpsHandler) SubmitForReview(c *gin.Context) {
	if !h.permit(c, "submit") {
		return
	}
	id := c.Param("id")
	if err := h.usecase.SubmitForReview(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "RPS berhasil diajukan untuk ditinjau GKM", nil)
}

func (h *RpsHandler) AssignReviewer(c *gin.Context) {
	id := c.Param("id")
	var req struct {
		ReviewerID  string   `json:"reviewer_id"`
		ReviewerIDs []string `json:"reviewer_ids"`
		Tenggat     string   `json:"tenggat_review"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data penugasan reviewer tidak valid", err.Error())
		return
	}
	targetIDs := req.ReviewerIDs
	if len(targetIDs) == 0 && req.ReviewerID != "" {
		targetIDs = []string{req.ReviewerID}
	}
	if len(targetIDs) == 0 {
		response.BadRequest(c, "Minimal satu reviewer wajib dipilih", nil)
		return
	}

	if err := h.usecase.AssignReviewers(id, targetIDs, req.Tenggat); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Tim Reviewer SPMI berhasil ditetapkan untuk RPS ini", nil)
}

func (h *RpsHandler) ReviewSubmission(c *gin.Context) {
	if !h.permit(c, "review") {
		return
	}
	id := c.Param("id")
	reviewerID := c.GetString(middleware.CtxUserID)

	var req struct {
		Komentar    string                 `json:"komentar" binding:"required"`
		Rekomendasi string                 `json:"rekomendasi" binding:"required"`
		Items       []*model.RpsReviewItem `json:"items"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Komentar dan rekomendasi review wajib diisi", err.Error())
		return
	}

	if err := h.usecase.ReviewSubmissionWithChecklist(id, reviewerID, req.Komentar, req.Rekomendasi, req.Items); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Review RPS berhasil disimpan", nil)
}

// PUT /rps/reviews/:reviewId/items (5 Komponen SPMI Checklist)
func (h *RpsHandler) UpdateReviewItems(c *gin.Context) {
	reviewID := c.Param("reviewId")
	if !h.usecase.AssignedReview(reviewID, c.GetString(middleware.CtxUserID)) {
		response.Forbidden(c, "Review bukan penugasan Anda")
		return
	}
	var req struct {
		Items []*model.RpsReviewItem `json:"items" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data 5 komponen instrumen review SPMI tidak valid", err.Error())
		return
	}
	if err := h.usecase.UpdateReviewItems(reviewID, req.Items); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Instrumen 5 komponen review RPS berhasil diperbarui", nil)
}

// POST /rps/reviews/:reviewId/complete
func (h *RpsHandler) CompleteReview(c *gin.Context) {
	reviewID := c.Param("reviewId")
	if !h.usecase.AssignedReview(reviewID, c.GetString(middleware.CtxUserID)) {
		response.Forbidden(c, "Review bukan penugasan Anda")
		return
	}
	var req struct {
		Rekomendasi string `json:"rekomendasi" binding:"required"`
		Komentar    string `json:"komentar"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Rekomendasi review wajib dipilih (DISETUJUI / PERLU_REVISI)", err.Error())
		return
	}
	if err := h.usecase.CompleteReview(reviewID, req.Rekomendasi, req.Komentar); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Penilaian review RPS berhasil diselesaikan", nil)
}

// POST /rps/reviews/:reviewId/cancel
func (h *RpsHandler) CancelReviewer(c *gin.Context) {
	status, err := h.usecase.CancelReviewer(c.Param("reviewId"), c.GetString(middleware.CtxUserID))
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	message := "Penugasan reviewer dibatalkan. RPS masih menunggu reviewer lain."
	switch status {
	case model.RpsStatusDisetujuiGKM:
		message = "Penugasan reviewer dibatalkan. RPS disetujui karena reviewer lainnya sudah menyetujui."
	case model.RpsStatusDiajukan:
		message = "Penugasan reviewer dibatalkan. RPS kembali menunggu penugasan reviewer."
	}
	response.Success(c, http.StatusOK, message, gin.H{"status": status})
}

// PUT /rps/submissions/:id/improvement-plans
func (h *RpsHandler) UpdateImprovementPlans(c *gin.Context) {
	if !h.permit(c, "plans") {
		return
	}
	id := c.Param("id")
	var req struct {
		Plans []*model.CourseImprovementPlan `json:"plans" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data rencana tindak lanjut perbaikan tidak valid", err.Error())
		return
	}
	if err := h.usecase.UpdateImprovementPlans(id, req.Plans); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Status tindak lanjut perbaikan RPS berhasil diperbarui", nil)
}

func (h *RpsHandler) RatifySubmission(c *gin.Context) {
	id := c.Param("id")
	var req struct {
		Catatan string `json:"catatan"`
	}
	if c.Request.ContentLength != 0 {
		if err := c.ShouldBindJSON(&req); err != nil {
			response.BadRequest(c, "Format catatan pengesahan tidak valid", err.Error())
			return
		}
	}
	by := model.RpsRatification{OlehID: c.GetString(middleware.CtxUserID), Catatan: req.Catatan}
	if err := h.usecase.RatifySubmission(id, by); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "RPS berhasil disahkan oleh Kaprodi", nil)
}

func (h *RpsHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekapitulasi: "+err.Error())
		return
	}
	if sendExport(c, "rekap-status-rps", export.ExportRpsRecapCSV(recap)) {
		return
	}
	response.Success(c, http.StatusOK, "Rekapitulasi RPS", recap)
}

func (h *RpsHandler) permit(c *gin.Context, action string) bool {
	s, err := h.usecase.GetSubmissionByID(c.Param("id"))
	if err != nil {
		response.NotFound(c, "Pengajuan RPS tidak ditemukan")
		return false
	}
	id := c.GetString(middleware.CtxUserID)
	role := middleware.NormalizeRole(middleware.ActiveRole(c))
	principal, _ := c.Get("principal")
	user, _ := principal.(*model.User)
	isAuthor := s.Author(id) || s.AuthorUser(user)
	ok := false
	switch action {
	case "edit":
		ok = s.Editable() && (isAuthor || role == model.RoleKaprodi || role == model.RoleAdminProdi)
	case "submit":
		ok = isAuthor
	case "plans":
		ok = isAuthor || role == model.RoleKaprodi || role == model.RoleAdminProdi
	case "review":
		ok = s.Reviewer(id) && !isAuthor
	}
	if !ok {
		response.Forbidden(c, "Tidak berwenang untuk tindakan pengajuan RPS ini")
	}
	return ok
}
