package handler

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/export"
	"simpro-backend/pkg/response"
)

// PartnerDirectory menyediakan nama instansi mitra untuk daftar undangan dan ekspor rekap.
type PartnerDirectory interface {
	GetPartners() ([]*model.PartnerInstitution, error)
}

type SurveyHandler struct {
	usecase  usecase.SurveyUsecase
	Partners PartnerDirectory
}

func NewSurveyHandler(uc usecase.SurveyUsecase) *SurveyHandler {
	return &SurveyHandler{usecase: uc}
}

func (h *SurveyHandler) partnerNames() map[string]string {
	names := map[string]string{}
	if h.Partners == nil {
		return names
	}
	partners, err := h.Partners.GetPartners()
	if err != nil {
		return names
	}
	for _, p := range partners {
		names[p.ID] = p.NamaInstansi
	}
	return names
}

// recapWithPartnerNames menyalin rekap dengan nama mitra sebagai kunci skor; ID dipakai bila nama tidak ada atau ganda.
func (h *SurveyHandler) recapWithPartnerNames(recap *model.SurveyRecap) *model.SurveyRecap {
	names := h.partnerNames()
	named := *recap
	named.SkorPerMitra = make(map[string]float64, len(recap.SkorPerMitra))
	for id, score := range recap.SkorPerMitra {
		key := names[id]
		if _, taken := named.SkorPerMitra[key]; key == "" || taken {
			key = id
		}
		named.SkorPerMitra[key] = score
	}
	return &named
}

func (h *SurveyHandler) GetSurveys(c *gin.Context) {
	surveys, err := h.usecase.GetSurveys()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar survei: "+err.Error())
		return
	}
	visible := make([]*model.PartnerSurvey, 0, len(surveys))
	for _, s := range surveys {
		if h.programScope(c, s.Program) == nil {
			visible = append(visible, s)
		}
	}
	response.Success(c, http.StatusOK, "Daftar instrumen survei berhasil diambil", visible)
}

func (h *SurveyHandler) GetSurveyByID(c *gin.Context) {
	id := c.Param("id")
	survey, err := h.usecase.GetSurveyByID(id)
	if err != nil {
		response.NotFound(c, "Survei tidak ditemukan")
		return
	}
	if err := h.programScope(c, survey.Program); err != nil {
		response.Forbidden(c, err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Detail survei berhasil diambil", survey)
}

func (h *SurveyHandler) CreateSurvey(c *gin.Context) {
	var req model.PartnerSurvey
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data survei tidak valid", err.Error())
		return
	}
	if err := h.programScope(c, req.Program); err != nil {
		response.Forbidden(c, err.Error())
		return
	}
	created, err := h.usecase.CreateSurvey(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Instrumen survei berhasil dibuat", created)
}

func (h *SurveyHandler) UpdateSurvey(c *gin.Context) {
	id := c.Param("id")
	var req model.PartnerSurvey
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data update survei tidak valid", err.Error())
		return
	}
	if !h.surveyInScope(c, id) {
		return
	}
	if req.Program != "" {
		if err := h.programScope(c, req.Program); err != nil {
			response.Forbidden(c, err.Error())
			return
		}
	}
	updated, err := h.usecase.UpdateSurvey(id, &req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Instrumen survei berhasil diperbarui", updated)
}

func (h *SurveyHandler) DeleteSurvey(c *gin.Context) {
	id := c.Param("id")
	if !h.surveyInScope(c, id) {
		return
	}
	if err := h.usecase.DeleteSurvey(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Survei berhasil dihapus", nil)
}

func (h *SurveyHandler) CreateInvitation(c *gin.Context) {
	var req model.PartnerInvitation
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data undangan tidak valid", err.Error())
		return
	}
	if req.SurveyID != "" && !h.surveyInScope(c, req.SurveyID) {
		return
	}
	inv, err := h.usecase.CreateInvitation(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Undangan survei berhasil dibuat", inv)
}

func (h *SurveyHandler) GetInvitations(c *gin.Context) {
	surveyID := c.Query("survey_id")
	invs, err := h.usecase.GetInvitations(surveyID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar undangan: "+err.Error())
		return
	}
	inScope := h.surveyFilter(c)
	names := h.partnerNames()
	visible := make([]*model.PartnerInvitation, 0, len(invs))
	for _, inv := range invs {
		if !inScope(inv.SurveyID) {
			continue
		}
		row := *inv
		if row.NamaMitra == "" {
			row.NamaMitra = names[row.PartnerID]
		}
		visible = append(visible, &row)
	}
	response.Success(c, http.StatusOK, "Daftar undangan survei mitra berhasil diambil", visible)
}

func (h *SurveyHandler) SubmitManualResponse(c *gin.Context) {
	userID := c.GetString(middleware.CtxUserID)
	var req model.PartnerResponseSubmission
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format input manual survei tidak valid", err.Error())
		return
	}
	if req.SurveyID != "" && !h.surveyInScope(c, req.SurveyID) {
		return
	}
	if err := h.usecase.SubmitManualResponse(userID, &req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Penilaian kepuasan mitra (input manual koordinator) berhasil disimpan", nil)
}

func (h *SurveyHandler) GetPublicSurvey(c *gin.Context) {
	token := c.Param("token")
	survey, inv, err := h.usecase.GetPublicSurvey(token)
	if err != nil {
		response.NotFound(c, "Tautan survei tidak valid atau sudah kedaluwarsa")
		return
	}
	// Halaman ini terbuka bagi siapa pun yang memegang tautan, jadi NIM tidak ikut dikirim.
	public := *inv
	public.NIM = ""
	data := gin.H{
		"survey":     survey,
		"invitation": &public,
	}
	response.Success(c, http.StatusOK, "Formulir survei mitra", data)
}

func (h *SurveyHandler) SubmitPublicResponse(c *gin.Context) {
	token := c.Param("token")
	var req model.PartnerResponseSubmission
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data jawaban tidak valid", err.Error())
		return
	}
	req.InvitationToken = token
	if err := h.usecase.SubmitPublicResponse(&req); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Terima kasih, kuesioner kepuasan mitra berhasil dikirimkan", nil)
}

func (h *SurveyHandler) GetRecap(c *gin.Context) {
	id := c.Param("id")
	if !h.surveyInScope(c, id) {
		return
	}
	recap, err := h.usecase.GetRecap(id)
	if err != nil {
		response.NotFound(c, err.Error())
		return
	}
	// Skor per program menggabungkan semua instrumen, jadi koordinator hanya menerima programnya sendiri.
	scoped := *recap
	scoped.SkorPerProgram = make(map[string]float64, len(recap.SkorPerProgram))
	for program, score := range recap.SkorPerProgram {
		if h.programScope(c, model.PartnerProgramType(program)) == nil {
			scoped.SkorPerProgram[program] = score
		}
	}
	recap = &scoped
	if sendExport(c, "rekap-kepuasan-mitra", export.ExportSurveyRecapCSV(h.recapWithPartnerNames(recap))) {
		return
	}
	response.Success(c, http.StatusOK, "Rekapitulasi kepuasan mitra berhasil diambil", recap)
}

// ActivateTemplate handles POST /api/v1/surveys/templates/:id/activate
func (h *SurveyHandler) ActivateTemplate(c *gin.Context) {
	id := c.Param("id")
	if !h.surveyInScope(c, id) {
		return
	}
	if err := h.usecase.ActivateTemplate(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Template instrumen survei berhasil diaktifkan", nil)
}

// DuplicateTemplate handles POST /api/v1/surveys/templates/:id/duplicate
func (h *SurveyHandler) DuplicateTemplate(c *gin.Context) {
	id := c.Param("id")
	if !h.surveyInScope(c, id) {
		return
	}
	userID := c.GetString(middleware.CtxUserID)
	dup, err := h.usecase.DuplicateTemplate(id, userID)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Template instrumen survei berhasil diduplikasi sebagai draf baru", dup)
}

// ArchiveTemplate handles POST /api/v1/surveys/templates/:id/archive
func (h *SurveyHandler) ArchiveTemplate(c *gin.Context) {
	id := c.Param("id")
	if !h.surveyInScope(c, id) {
		return
	}
	if err := h.usecase.ArchiveTemplate(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Template instrumen survei berhasil diarsipkan", nil)
}

// SendInvitation handles POST /api/v1/surveys/invitations/:id/send
func (h *SurveyHandler) SendInvitation(c *gin.Context) {
	id := c.Param("id")
	if !h.invitationInScope(c, id) {
		return
	}
	if err := h.usecase.SendInvitation(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Undangan ditandai terkirim; bagikan tautannya kepada mitra", nil)
}

// RemindInvitation handles POST /api/v1/surveys/invitations/:id/remind
func (h *SurveyHandler) RemindInvitation(c *gin.Context) {
	id := c.Param("id")
	if !h.invitationInScope(c, id) {
		return
	}
	if err := h.usecase.RemindInvitation(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Undangan masih menunggu pengisian; bagikan kembali tautannya sebagai pengingat", nil)
}

// ResendInvitation handles POST /api/v1/surveys/invitations/:id/resend
func (h *SurveyHandler) ResendInvitation(c *gin.Context) {
	id := c.Param("id")
	if !h.invitationInScope(c, id) {
		return
	}
	if err := h.usecase.ResendInvitation(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Masa berlaku tautan diperbarui; bagikan kembali tautannya kepada mitra", nil)
}

// CancelInvitation handles POST /api/v1/surveys/invitations/:id/cancel
func (h *SurveyHandler) CancelInvitation(c *gin.Context) {
	id := c.Param("id")
	if !h.invitationInScope(c, id) {
		return
	}
	if err := h.usecase.CancelInvitation(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Undangan survei mitra berhasil dibatalkan", nil)
}

// GetPlacements handles GET /api/v1/surveys/placements
func (h *SurveyHandler) GetPlacements(c *gin.Context) {
	program := c.Query("program")
	academicPeriodID := c.Query("academic_period_id")
	placements, err := h.usecase.GetPlacements(program, academicPeriodID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil data penempatan mahasiswa: "+err.Error())
		return
	}
	visible := make([]*model.StudentPlacement, 0, len(placements))
	for _, p := range placements {
		if h.programScope(c, p.Program) == nil {
			visible = append(visible, p)
		}
	}
	response.Success(c, http.StatusOK, "Daftar penempatan mahasiswa mitra berhasil diambil", visible)
}

// VoidResponse handles POST /api/v1/surveys/responses/:id/void
func (h *SurveyHandler) VoidResponse(c *gin.Context) {
	id := c.Param("id")
	userID := c.GetString(middleware.CtxUserID)
	var req struct {
		Alasan string `json:"alasan" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Alasan pembatalan (void) respons wajib diisi", err.Error())
		return
	}
	if !h.scopeAllowed(c, inAnyRole(c, func(r model.Role) error { return h.usecase.CheckResponseScope(id, r) }), "Respons survei tidak ditemukan") {
		return
	}
	if err := h.usecase.VoidResponse(id, userID, req.Alasan); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Respons survei mitra berhasil dibatalkan (void)", nil)
}

func (h *SurveyHandler) GetResponses(c *gin.Context) {
	list, err := h.usecase.GetResponses(c.Query("survey_id"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil respons survei mitra: "+err.Error())
		return
	}
	inScope := h.surveyFilter(c)
	visible := make([]*model.PartnerResponseSubmission, 0, len(list))
	for _, r := range list {
		if inScope(r.SurveyID) {
			visible = append(visible, r)
		}
	}
	response.Success(c, http.StatusOK, "Daftar respons survei mitra berhasil diambil", visible)
}

// inAnyRole menerima akun yang memegang beberapa peran koordinator bila salah satunya berhak.
func inAnyRole(c *gin.Context, check func(model.Role) error) error {
	active := middleware.ActiveRole(c)
	err := check(active)
	if err == nil || middleware.NormalizeRole(active) != model.RoleKoordKP_PSI_PDLK {
		return err
	}
	for _, role := range middleware.HeldRoles(c) {
		if role != active && middleware.NormalizeRole(role) == model.RoleKoordKP_PSI_PDLK && check(role) == nil {
			return nil
		}
	}
	return err
}

func (h *SurveyHandler) programScope(c *gin.Context, program model.PartnerProgramType) error {
	return inAnyRole(c, func(r model.Role) error { return h.usecase.CheckProgramScope(program, r) })
}

// invitationInScope menolak koordinator yang mengubah undangan milik program lain.
func (h *SurveyHandler) invitationInScope(c *gin.Context, id string) bool {
	return h.scopeAllowed(c, inAnyRole(c, func(r model.Role) error { return h.usecase.CheckInvitationScope(id, r) }), "Undangan survei tidak ditemukan")
}

// surveyInScope menolak koordinator yang membuka atau mengubah instrumen program lain.
func (h *SurveyHandler) surveyInScope(c *gin.Context, id string) bool {
	return h.scopeAllowed(c, inAnyRole(c, func(r model.Role) error { return h.usecase.CheckSurveyScope(id, r) }), "Survei tidak ditemukan")
}

// surveyFilter menilai ruang lingkup banyak baris dengan membaca tiap instrumen paling banyak sekali.
func (h *SurveyHandler) surveyFilter(c *gin.Context) func(surveyID string) bool {
	seen := map[string]bool{}
	return func(surveyID string) bool {
		ok, known := seen[surveyID]
		if !known {
			ok = inAnyRole(c, func(r model.Role) error { return h.usecase.CheckSurveyScope(surveyID, r) }) == nil
			seen[surveyID] = ok
		}
		return ok
	}
}

func (h *SurveyHandler) scopeAllowed(c *gin.Context, err error, notFound string) bool {
	switch {
	case err == nil:
		return true
	case errors.Is(err, usecase.ErrInvitationOutOfScope):
		response.Forbidden(c, err.Error())
	default:
		response.NotFound(c, notFound)
	}
	return false
}
