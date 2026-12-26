package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/export"
	"simpro-backend/pkg/response"
)

type PublicationHandler struct {
	usecase usecase.PublicationUsecase
}

func NewPublicationHandler(uc usecase.PublicationUsecase) *PublicationHandler {
	return &PublicationHandler{usecase: uc}
}

func (h *PublicationHandler) GetPublications(c *gin.Context) {
	status := c.Query("status")
	tipe := c.Query("tipe")
	tahun, _ := strconv.Atoi(c.Query("tahun"))
	page, limit := paginationQuery(c, 20)

	pubs, total, err := h.usecase.GetPublications(status, tipe, tahun, page, limit, publicationViewer(c))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar publikasi: "+err.Error())
		return
	}

	totalPages := (total + limit - 1) / limit
	meta := &response.PaginationMeta{
		Page:         page,
		Limit:        limit,
		TotalRecords: total,
		TotalPages:   totalPages,
		HasNext:      page < totalPages,
		HasPrev:      page > 1,
	}

	response.SuccessWithMeta(c, http.StatusOK, "Daftar publikasi ilmiah berhasil diambil", pubs, meta)
}

func (h *PublicationHandler) GetPublicationByID(c *gin.Context) {
	id := c.Param("id")
	pub, err := h.usecase.GetPublicationByID(id)
	if err != nil {
		response.NotFound(c, "Publikasi tidak ditemukan")
		return
	}
	if !pub.Visible(c.GetString(middleware.CtxUserID), middleware.ActiveRole(c)) {
		response.Forbidden(c, "Akses publikasi ditolak")
		return
	}
	response.Success(c, http.StatusOK, "Detail publikasi berhasil diambil", pub)
}

func (h *PublicationHandler) CreatePublication(c *gin.Context) {
	userID := c.GetString(middleware.CtxUserID)
	var req model.Publication
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data publikasi tidak valid", err.Error())
		return
	}

	req.ID = ""
	req.Status = model.PubStatusDraf
	req.CreatedBy = userID
	req.TipePencatat = string(middleware.ActiveRole(c))
	req.StatusVerifikasi = "TIDAK_PERLU"
	if middleware.ActiveRole(c) == model.RoleMahasiswa {
		req.StatusVerifikasi = "MENUNGGU"
	}
	req.CatatanVerifikasi = ""
	req.DiverifikasiAt = nil
	req.ForwardedToKinerjaAt = nil
	req.IsForwardedToKinerja = false
	req.Reviews = nil
	req.StageLogs = nil
	created, err := h.usecase.CreatePublication(userID, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Publikasi berhasil ditambahkan ke draf", created)
}

func (h *PublicationHandler) UpdatePublication(c *gin.Context) {
	if !h.permit(c, "edit") {
		return
	}
	id := c.Param("id")
	var req model.Publication
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data update publikasi tidak valid", err.Error())
		return
	}

	req = model.Publication{Judul: req.Judul, Tipe: req.Tipe, Jenis: req.Jenis, NamaJurnalKonferensi: req.NamaJurnalKonferensi, NamaTarget: req.NamaTarget, TahunTerbit: req.TahunTerbit, Tahun: req.Tahun, Peringkat: req.Peringkat, DOI: req.DOI, URLPublikasi: req.URLPublikasi}
	updated, err := h.usecase.UpdatePublication(id, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Publikasi berhasil diperbarui", updated)
}

func (h *PublicationHandler) UpdatePublicationStatus(c *gin.Context) {
	if !h.permit(c, "editStage") {
		return
	}
	id := c.Param("id")
	userID := c.GetString(middleware.CtxUserID)
	var req struct {
		Status  model.PublicationStatus `json:"status" binding:"required"`
		Catatan string                  `json:"catatan"`
		Bukti   string                  `json:"bukti"`
		Tanggal string                  `json:"tanggal_tahap"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Status publikasi tidak valid", err.Error())
		return
	}

	stage := &model.PublicationStageLog{Tahap: req.Status, TanggalTahap: req.Tanggal, Catatan: req.Catatan, TautanBukti: req.Bukti}
	if err := h.usecase.AddStageLog(id, userID, stage); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	updated, err := h.usecase.GetPublicationByID(id)
	if err != nil {
		response.InternalServerError(c, "Status tersimpan, tetapi detail publikasi gagal dimuat")
		return
	}
	response.Success(c, http.StatusOK, "Status publikasi berhasil diperbarui", updated)
}

func (h *PublicationHandler) DeletePublication(c *gin.Context) {
	if !h.permit(c, "delete") {
		return
	}
	id := c.Param("id")
	if err := h.usecase.DeletePublication(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Publikasi berhasil dihapus", nil)
}

func (h *PublicationHandler) SubmitPublication(c *gin.Context) {
	if !h.permit(c, "editStage") {
		return
	}
	id := c.Param("id")
	var req struct {
		Bukti string `json:"bukti"`
	}
	if c.Request.ContentLength != 0 {
		if err := c.ShouldBindJSON(&req); err != nil {
			response.BadRequest(c, "Data pengajuan publikasi tidak valid", err.Error())
			return
		}
	}
	if err := h.usecase.SubmitPublication(id, c.GetString(middleware.CtxUserID), req.Bukti); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Publikasi berhasil diajukan", nil)
}

// ForwardToKinerja handles POST /api/v1/publications/:id/forward-kinerja
func (h *PublicationHandler) ForwardToKinerja(c *gin.Context) {
	if !h.permit(c, "assignReview") {
		return
	}
	if err := h.usecase.ForwardToKinerja(c.Param("id")); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Publikasi diteruskan ke data kinerja dosen", nil)
}

func (h *PublicationHandler) AddStageLog(c *gin.Context) {
	if !h.permit(c, "editStage") {
		return
	}
	id := c.Param("id")
	userID := c.GetString(middleware.CtxUserID)
	var req model.PublicationStageLog
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format log tahapan publikasi tidak valid", err.Error())
		return
	}
	if err := h.usecase.AddStageLog(id, userID, &req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Log tahapan publikasi berhasil dicatat", nil)
}

func (h *PublicationHandler) VerifyPublication(c *gin.Context) {
	if !h.permit(c, "verify") {
		return
	}
	id := c.Param("id")
	userID := c.GetString(middleware.CtxUserID)

	var req struct {
		Status  model.PublicationStatus `json:"status" binding:"required"`
		Catatan string                  `json:"catatan"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Status verifikasi tidak valid", err.Error())
		return
	}

	if err := h.usecase.VerifyPublication(id, req.Status, userID, req.Catatan); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Verifikasi publikasi berhasil disimpan", nil)
}

func (h *PublicationHandler) AddReview(c *gin.Context) {
	id := c.Param("id")
	userID := c.GetString(middleware.CtxUserID)

	var req struct {
		ReviewerID    string `json:"reviewer_id"`
		ReviewerNama  string `json:"reviewer_nama"`
		TenggatReview string `json:"tenggat_review"`
		Catatan       string `json:"catatan"`
		Rekomendasi   string `json:"rekomendasi"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data review publikasi tidak valid", err.Error())
		return
	}

	if req.ReviewerID != "" {
		if !h.permit(c, "assignReview") {
			return
		}
		review := &model.PublicationReview{
			ReviewerID:    req.ReviewerID,
			ReviewerNama:  req.ReviewerNama,
			TenggatReview: req.TenggatReview,
			Status:        "DITUGASKAN",
		}
		if err := h.usecase.AssignReviewer(id, userID, review); err != nil {
			response.BadRequest(c, err.Error(), nil)
			return
		}
		response.Success(c, http.StatusCreated, "Reviewer internal publikasi berhasil ditetapkan", review)
		return
	}

	if middleware.NormalizeRole(middleware.ActiveRole(c)) == model.RoleMahasiswa {
		response.Forbidden(c, "Hanya dosen reviewer internal yang dapat mengisi hasil review")
		return
	}

	if !h.permit(c, "review") {
		return
	}
	if req.Catatan == "" || req.Rekomendasi == "" {
		response.BadRequest(c, "Catatan dan rekomendasi wajib diisi", nil)
		return
	}

	if err := h.usecase.AddReview(id, userID, req.Catatan, req.Rekomendasi); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Review publikasi berhasil ditambahkan", nil)
}

// GetReviews handles GET /api/v1/publications/reviews
func (h *PublicationHandler) GetReviews(c *gin.Context) {
	reviewerID := c.Query("reviewer_id")
	if middleware.ActiveRole(c) != model.RoleKaprodi {
		reviewerID = c.GetString(middleware.CtxUserID)
	}
	reviews, err := h.usecase.GetReviews(reviewerID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar review internal: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar review internal publikasi berhasil diambil", reviews)
}

// UpdateAuthors handles PUT /api/v1/publications/:id/authors
func (h *PublicationHandler) UpdateAuthors(c *gin.Context) {
	if !h.permit(c, "edit") {
		return
	}
	id := c.Param("id")
	var req struct {
		Authors []*model.PublicationAuthor `json:"authors" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data daftar penulis tidak valid", err.Error())
		return
	}

	if err := h.usecase.UpdateAuthors(id, req.Authors); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Daftar penulis publikasi berhasil diperbarui (total kontribusi tepat 100%)", nil)
}

// GetVerificationQueue handles GET /api/v1/publications/verification-queue
func (h *PublicationHandler) GetVerificationQueue(c *gin.Context) {
	verifierID := c.GetString(middleware.CtxUserID)
	queue, err := h.usecase.GetVerificationQueue(verifierID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil antrean verifikasi: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Antrean verifikasi publikasi berhasil diambil", queue)
}

// AssignVerifier handles PUT /api/v1/publications/:id/verifier
func (h *PublicationHandler) AssignVerifier(c *gin.Context) {
	if !h.permit(c, "assignVerifier") {
		return
	}
	id := c.Param("id")
	var req struct {
		VerifierID string `json:"verifier_id" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "verifier_id wajib diisi", err.Error())
		return
	}
	if err := h.usecase.AssignVerifier(id, req.VerifierID, middleware.ActiveRole(c) == model.RoleKaprodi); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Dosen verifikator berhasil ditetapkan", nil)
}

// VerifyStage handles POST /api/v1/publications/stages/:stageId/verify
func (h *PublicationHandler) VerifyStage(c *gin.Context) {
	stageID := c.Param("stageId")
	verifierID := c.GetString(middleware.CtxUserID)
	var req struct {
		Status  string `json:"status" binding:"required"`
		Catatan string `json:"catatan"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Status verifikasi (TERVERIFIKASI/DITOLAK) wajib diisi", err.Error())
		return
	}
	if err := h.usecase.VerifyStage(stageID, verifierID, req.Status, req.Catatan); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Tahapan publikasi berhasil diverifikasi", nil)
}

// CompleteReview handles POST /api/v1/publications/reviews/:reviewId/complete
func (h *PublicationHandler) CompleteReview(c *gin.Context) {
	reviewID := c.Param("reviewId")
	var req struct {
		Rekomendasi string `json:"rekomendasi" binding:"required"`
		Catatan     string `json:"catatan"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Rekomendasi review wajib diisi", err.Error())
		return
	}
	reviews, err := h.usecase.GetReviews(c.GetString(middleware.CtxUserID))
	assigned := false
	for _, r := range reviews {
		if r.ID == reviewID && r.Status == "DITUGASKAN" {
			assigned = true
		}
	}
	if err != nil || !assigned {
		response.Forbidden(c, "Review bukan penugasan Anda")
		return
	}
	if err := h.usecase.CompleteReview(reviewID, req.Rekomendasi, req.Catatan); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Review internal publikasi berhasil diselesaikan", nil)
}

func (h *PublicationHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekapitulasi: "+err.Error())
		return
	}
	if export.IsExportFormat(c.Query("format")) {
		pubs, _, _ := h.usecase.GetPublications("", "", 0, 1, 1000)
		sendExport(c, "rekap-publikasi-ilmiah", export.ExportPublicationRecapCSV(pubs))
		return
	}
	response.Success(c, http.StatusOK, "Rekapitulasi publikasi ilmiah", recap)
}

func publicationViewer(c *gin.Context) string {
	if middleware.ActiveRole(c) == model.RoleKaprodi {
		return ""
	}
	return c.GetString(middleware.CtxUserID)
}
func (h *PublicationHandler) permit(c *gin.Context, action string) bool {
	p, err := h.usecase.GetPublicationByID(c.Param("id"))
	if err != nil {
		response.NotFound(c, "Publikasi tidak ditemukan")
		return false
	}
	id := c.GetString(middleware.CtxUserID)
	role := middleware.NormalizeRole(middleware.ActiveRole(c))
	principal, _ := c.Get("principal")
	user, _ := principal.(*model.User)
	isAuthor := p.Author(id) || p.AuthorUser(user)
	// Dosen Verifikator menilai naskah, bukan mengubahnya. Sebagai penulis pendamping ia tetap dapat
	// menyunting lewat peran Dosen, tetapi tidak menghapus karya yang harus ia verifikasi.
	canWrite := isAuthor && role != model.RoleDosenVerifikator
	assessesOthers := p.VerifikatorID == id && p.CreatedBy != id
	ok := false
	switch action {
	case "view":
		ok = p.Visible(id, role) || isAuthor
	case "edit":
		ok = p.Editable() && (canWrite || role == model.RoleKaprodi)
	case "editStage":
		// Datanya terkunci setelah terverifikasi, tetapi tahapannya tetap berjalan sampai terbit.
		ok = canWrite
	case "delete":
		ok = p.Deletable() && (canWrite && !assessesOthers || role == model.RoleKaprodi)
	case "review":
		ok = p.Reviewer(id)
	case "verify":
		ok = assessesOthers
	case "assignReview":
		ok = role == model.RoleKaprodi || (isAuthor && role == model.RoleDosen)
	case "assignVerifier":
		ok = (p.CreatedBy == id || role == model.RoleKaprodi) && p.StatusVerifikasi != "TERVERIFIKASI"
	}
	if !ok {
		response.Forbidden(c, "Akses publikasi ditolak")
	}
	return ok
}
