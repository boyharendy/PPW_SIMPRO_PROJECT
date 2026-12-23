package repository

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

type SurveyRepository interface {
	FindSurveys() ([]*model.PartnerSurvey, error)
	FindSurveyByID(id string) (*model.PartnerSurvey, error)
	CreateSurvey(survey *model.PartnerSurvey) (*model.PartnerSurvey, error)
	UpdateSurvey(id string, survey *model.PartnerSurvey) (*model.PartnerSurvey, error)
	DeleteSurvey(id string) error
	FindInvitations() ([]*model.PartnerInvitation, error)
	FindInvitationByToken(token string) (*model.PartnerInvitation, error)
	CreateInvitation(inv *model.PartnerInvitation) (*model.PartnerInvitation, error)
	SubmitResponse(sub *model.PartnerResponseSubmission) error
	SubmitManualResponse(sub *model.PartnerResponseSubmission) error
	ActivateTemplate(id string) error
	DuplicateTemplate(id string, createdBy string) (*model.PartnerSurvey, error)
	ArchiveTemplate(id string) error
	UpdateInvitationStatus(id string, status string) error
	FindInvitationByID(id string) (*model.PartnerInvitation, error)
	ExtendInvitation(id string, until time.Time) error
	FindPlacements(program, academicPeriodID string) ([]*model.StudentPlacement, error)
	VoidResponse(id string, voidedBy, alasan string) error
	GetRecap(surveyID string) (*model.SurveyRecap, error)
	FindResponses(surveyID string) ([]*model.PartnerResponseSubmission, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseSurveyRepository struct {
	client database.Store
}

func NewSupabaseSurveyRepository(client database.Store) SurveyRepository {
	return &supabaseSurveyRepository{client: client}
}

func (r *supabaseSurveyRepository) FindSurveys() ([]*model.PartnerSurvey, error) {
	var surveys []*model.PartnerSurvey
	err := r.client.Select("partner_surveys", map[string]string{
		"order": "created_at.desc",
	}, &surveys)
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil daftar survei: %w", err)
	}
	return surveys, nil
}

func (r *supabaseSurveyRepository) FindSurveyByID(id string) (*model.PartnerSurvey, error) {
	var surveys []*model.PartnerSurvey
	err := r.client.Select("partner_surveys", map[string]string{
		"id":    fmt.Sprintf("eq.%s", id),
		"limit": "1",
	}, &surveys)
	if err != nil || len(surveys) == 0 {
		return nil, errors.New("survei tidak ditemukan")
	}

	survey := surveys[0]
	var questions []*model.SurveyQuestion
	_ = r.client.Select("survey_questions", map[string]string{
		"survey_id": fmt.Sprintf("eq.%s", id),
		"order":     "urutan.asc",
	}, &questions)
	survey.Questions = questions

	return survey, nil
}

func (r *supabaseSurveyRepository) CreateSurvey(survey *model.PartnerSurvey) (*model.PartnerSurvey, error) {
	if survey.ID == "" {
		survey.ID = uuid.New().String()
	}
	if survey.Judul == "" && survey.Nama != "" {
		survey.Judul = survey.Nama
	}

	payload := map[string]interface{}{
		"id":             survey.ID,
		"judul":          survey.Judul,
		"program":        string(survey.Program),
		"tahun_akademik": survey.TahunAkademik,
		"is_active":      survey.IsActive,
	}
	if survey.Status != "" {
		payload["status"] = survey.Status
	}
	if survey.SkalaMaks > 0 {
		payload["skala_maks"] = survey.SkalaMaks
	}

	var inserted []*model.PartnerSurvey
	if err := r.client.Insert("partner_surveys", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal membuat survei: %w", err)
	}

	for _, q := range survey.Questions {
		if q.ID == "" {
			q.ID = uuid.New().String()
		}
		qPayload := map[string]interface{}{
			"id":         q.ID,
			"survey_id":  survey.ID,
			"aspek":      q.Aspek,
			"pertanyaan": q.Pertanyaan,
			"urutan":     q.Urutan,
			"skala_min":  q.SkalaMin,
			"skala_max":  q.SkalaMax,
		}
		if q.Bobot > 0 {
			qPayload["bobot"] = q.Bobot
		}
		if err := r.client.Insert("survey_questions", qPayload, nil); err != nil {
			return nil, fmt.Errorf("gagal menyimpan aspek penilaian: %w", err)
		}
	}

	survey.CreatedAt = time.Now()
	survey.UpdatedAt = time.Now()
	return survey, nil
}

func (r *supabaseSurveyRepository) UpdateSurvey(id string, survey *model.PartnerSurvey) (*model.PartnerSurvey, error) {
	payload := map[string]interface{}{
		"judul":     survey.Judul,
		"is_active": survey.IsActive,
	}
	if survey.Program != "" {
		payload["program"] = string(survey.Program)
	}
	if survey.TahunAkademik != "" {
		payload["tahun_akademik"] = survey.TahunAkademik
	}
	if survey.SkalaMaks > 0 {
		payload["skala_maks"] = survey.SkalaMaks
	}
	var updated []*model.PartnerSurvey
	err := r.client.Update("partner_surveys", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, &updated)
	if err != nil {
		return nil, err
	}
	if err := r.replaceQuestions(id, survey.Questions); err != nil {
		return nil, err
	}
	return r.FindSurveyByID(id)
}

// replaceQuestions menyamakan aspek tersimpan dengan daftar baru. Pemanggil sudah memastikan
// instrumen belum memiliki respons, jadi aspek yang dihapus tidak membawa nilai mitra.
func (r *supabaseSurveyRepository) replaceQuestions(surveyID string, questions []*model.SurveyQuestion) error {
	if len(questions) == 0 {
		return nil
	}
	var stored []struct {
		ID string `json:"id"`
	}
	if err := r.client.Select("survey_questions", map[string]string{
		"survey_id": fmt.Sprintf("eq.%s", surveyID), "select": "id",
	}, &stored); err != nil {
		return fmt.Errorf("gagal membaca aspek penilaian: %w", err)
	}
	exists := map[string]bool{}
	for _, s := range stored {
		exists[s.ID] = true
	}
	for _, q := range questions {
		row := map[string]interface{}{
			"aspek": q.Aspek, "pertanyaan": q.Pertanyaan, "bobot": q.Bobot,
			"urutan": q.Urutan, "skala_min": q.SkalaMin, "skala_max": q.SkalaMax,
		}
		var err error
		if exists[q.ID] {
			delete(exists, q.ID)
			err = r.client.Update("survey_questions", map[string]string{"id": fmt.Sprintf("eq.%s", q.ID)}, row, nil)
		} else {
			row["id"], row["survey_id"] = q.ID, surveyID
			err = r.client.Insert("survey_questions", row, nil)
		}
		if err != nil {
			return fmt.Errorf("gagal menyimpan aspek penilaian: %w", err)
		}
	}
	for removed := range exists {
		if err := r.client.Delete("survey_questions", map[string]string{"id": fmt.Sprintf("eq.%s", removed)}); err != nil {
			return fmt.Errorf("gagal menghapus aspek penilaian: %w", err)
		}
	}
	return nil
}

func (r *supabaseSurveyRepository) DeleteSurvey(id string) error {
	return r.client.Delete("partner_surveys", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	})
}

func (r *supabaseSurveyRepository) FindInvitations() ([]*model.PartnerInvitation, error) {
	var invs []*model.PartnerInvitation
	err := r.client.Select("partner_invitations", map[string]string{
		"order": "created_at.desc",
	}, &invs)
	if err != nil {
		return nil, err
	}
	return invs, nil
}

func (r *supabaseSurveyRepository) FindInvitationByToken(token string) (*model.PartnerInvitation, error) {
	var invs []*model.PartnerInvitation
	err := r.client.Select("partner_invitations", map[string]string{
		"token": fmt.Sprintf("eq.%s", token),
		"limit": "1",
	}, &invs)
	if err != nil || len(invs) == 0 {
		return nil, errors.New("token survei tidak valid atau tidak ditemukan")
	}
	return invs[0], nil
}

func (r *supabaseSurveyRepository) CreateInvitation(inv *model.PartnerInvitation) (*model.PartnerInvitation, error) {
	if inv.ID == "" {
		inv.ID = uuid.New().String()
	}
	if inv.Token == "" {
		inv.Token = uuid.New().String()
	}

	payload := map[string]interface{}{
		"id":                       inv.ID,
		"survey_id":                inv.SurveyID,
		"partner_id":               inv.PartnerID,
		"token":                    inv.Token,
		"nama_pembimbing_lapangan": inv.NamaPembimbing,
		"email_tujuan":             inv.EmailTujuan,
		"is_completed":             false,
	}
	if inv.PlacementID != "" {
		payload["placement_id"] = inv.PlacementID
	}
	if inv.AcademicPeriodID != "" {
		payload["academic_period_id"] = inv.AcademicPeriodID
	}

	var inserted []*model.PartnerInvitation
	if err := r.client.Insert("partner_invitations", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal membuat undangan survei: %w", err)
	}
	inv.CreatedAt = time.Now()
	return inv, nil
}

func (r *supabaseSurveyRepository) SubmitResponse(sub *model.PartnerResponseSubmission) error {
	inv, err := r.FindInvitationByToken(sub.InvitationToken)
	if err != nil {
		return err
	}
	if inv.IsCompleted {
		return errors.New("survei ini sudah pernah diisi sebelumnya")
	}

	responseID := uuid.New().String()
	var totalScore float64
	for _, a := range sub.Answers {
		totalScore += float64(a.Nilai)
	}
	avgScore := 0.0
	if len(sub.Answers) > 0 {
		avgScore = totalScore / float64(len(sub.Answers))
	}

	respPayload := map[string]interface{}{
		"id":              responseID,
		"invitation_id":   inv.ID,
		"survey_id":       inv.SurveyID,
		"partner_id":      inv.PartnerID,
		"nama_pengisi":    sub.NamaPengisi,
		"jabatan_pengisi": sub.Jabatan,
		"sumber":          "TAUTAN_MITRA",
		"skor_rata_rata":  avgScore,
		"saran_masukan":   sub.SaranMasukan,
	}
	if inv.PlacementID != "" {
		respPayload["placement_id"] = inv.PlacementID
	}

	if err := r.client.Insert("partner_responses", respPayload, nil); err != nil {
		return fmt.Errorf("gagal menyimpan respon survei: %w", err)
	}

	for _, a := range sub.Answers {
		itemPayload := map[string]interface{}{
			"id":          uuid.New().String(),
			"response_id": responseID,
			"question_id": a.QuestionID,
			"nilai":       a.Nilai,
		}
		_ = r.client.Insert("partner_response_items", itemPayload, nil)
	}

	_ = r.client.Update("partner_invitations", map[string]string{
		"id": fmt.Sprintf("eq.%s", inv.ID),
	}, map[string]interface{}{"is_completed": true, "status": "DIISI"}, nil)

	return nil
}

func (r *supabaseSurveyRepository) SubmitManualResponse(sub *model.PartnerResponseSubmission) error {
	responseID := uuid.New().String()
	var totalScore float64
	for _, a := range sub.Answers {
		totalScore += float64(a.Nilai)
	}
	avgScore := sub.SkorRataRata
	if avgScore == 0 && len(sub.Answers) > 0 {
		avgScore = totalScore / float64(len(sub.Answers))
	}

	respPayload := map[string]interface{}{
		"id":                  responseID,
		"survey_id":           sub.SurveyID,
		"nama_pengisi":        sub.NamaPengisi,
		"jabatan_pengisi":     sub.Jabatan,
		"sumber":              "INPUT_KOORDINATOR",
		"alasan_input_manual": sub.AlasanInputManual,
		"bukti_dokumen_url":   sub.BuktiDokumenURL,
		"skor_rata_rata":      avgScore,
		"saran_masukan":       sub.SaranMasukan,
	}
	if sub.PartnerID != "" {
		respPayload["partner_id"] = sub.PartnerID
	}
	if sub.PlacementID != "" {
		respPayload["placement_id"] = sub.PlacementID
	}
	if sub.DiinputOleh != "" {
		respPayload["diinput_oleh"] = sub.DiinputOleh
	}
	if sub.InvitationID != "" {
		respPayload["invitation_id"] = sub.InvitationID
	}

	if err := r.client.Insert("partner_responses", respPayload, nil); err != nil {
		return fmt.Errorf("gagal menyimpan input manual survei: %w", err)
	}
	if sub.InvitationID != "" {
		_ = r.client.Update("partner_invitations", map[string]string{
			"id": fmt.Sprintf("eq.%s", sub.InvitationID),
		}, map[string]interface{}{"is_completed": true, "status": "DIISI"}, nil)
	}

	for _, a := range sub.Answers {
		itemPayload := map[string]interface{}{
			"id":          uuid.New().String(),
			"response_id": responseID,
			"question_id": a.QuestionID,
			"nilai":       a.Nilai,
		}
		_ = r.client.Insert("partner_response_items", itemPayload, nil)
	}

	return nil
}

func (r *supabaseSurveyRepository) ActivateTemplate(id string) error {
	return r.client.Update("partner_surveys", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, map[string]interface{}{
		"status":    "AKTIF",
		"is_active": true,
	}, nil)
}

func (r *supabaseSurveyRepository) DuplicateTemplate(id string, createdBy string) (*model.PartnerSurvey, error) {
	orig, err := r.FindSurveyByID(id)
	if err != nil {
		return nil, err
	}
	newID := uuid.New().String()
	newSurvey := &model.PartnerSurvey{
		ID:            newID,
		Judul:         orig.Judul + " (Salinan)",
		Nama:          orig.Judul + " (Salinan)",
		Program:       orig.Program,
		TahunAkademik: orig.TahunAkademik,
		SkalaMaks:     orig.SkalaMaks,
		Status:        "DRAF",
		IsActive:      false,
	}
	var inserted []*model.PartnerSurvey
	if err := r.client.Insert("partner_surveys", newSurvey, &inserted); err != nil {
		return nil, err
	}
	for _, q := range orig.Questions {
		newQ := *q
		newQ.ID = uuid.New().String()
		newQ.SurveyID = newID
		_ = r.client.Insert("survey_questions", newQ, nil)
	}
	return r.FindSurveyByID(newID)
}

func (r *supabaseSurveyRepository) ArchiveTemplate(id string) error {
	return r.client.Update("partner_surveys", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, map[string]interface{}{
		"status":    "DIARSIPKAN",
		"is_active": false,
	}, nil)
}

func (r *supabaseSurveyRepository) UpdateInvitationStatus(id string, status string) error {
	payload := map[string]interface{}{
		"status": status,
	}
	return r.client.Update("partner_invitations", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseSurveyRepository) FindInvitationByID(id string) (*model.PartnerInvitation, error) {
	var invs []*model.PartnerInvitation
	err := r.client.Select("partner_invitations", map[string]string{
		"id":    fmt.Sprintf("eq.%s", id),
		"limit": "1",
	}, &invs)
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil undangan survei: %w", err)
	}
	if len(invs) == 0 {
		return nil, errors.New("undangan survei tidak ditemukan")
	}
	return invs[0], nil
}

func (r *supabaseSurveyRepository) ExtendInvitation(id string, until time.Time) error {
	at := until.Format(time.RFC3339)
	return r.client.Update("partner_invitations", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, map[string]interface{}{"expired_at": at, "kedaluwarsa_at": at}, nil)
}

func (r *supabaseSurveyRepository) FindPlacements(program, academicPeriodID string) ([]*model.StudentPlacement, error) {
	params := map[string]string{
		"order": "nama_mahasiswa.asc",
	}
	if program != "" {
		params["program"] = fmt.Sprintf("eq.%s", program)
	}
	if academicPeriodID != "" {
		params["academic_period_id"] = fmt.Sprintf("eq.%s", academicPeriodID)
	}
	var list []*model.StudentPlacement
	err := r.client.Select("student_placements", params, &list)
	if err != nil {
		return nil, fmt.Errorf("gagal query student placements: %w", err)
	}
	return list, nil
}

func (r *supabaseSurveyRepository) VoidResponse(id string, voidedBy, alasan string) error {
	now := time.Now()
	return r.client.Update("partner_responses", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, map[string]interface{}{
		"is_void":     true,
		"alasan_void": alasan,
		"divoid_oleh": voidedBy,
		"divoid_at":   now.Format(time.RFC3339),
	}, nil)
}

func (r *supabaseSurveyRepository) GetRecap(surveyID string) (*model.SurveyRecap, error) {
	survey, err := r.FindSurveyByID(surveyID)
	if err != nil {
		return nil, err
	}

	responses := r.loadRecapResponses(surveyID, true)

	totalInv, _ := r.client.Count("partner_invitations", map[string]string{
		"survey_id": fmt.Sprintf("eq.%s", surveyID),
	})

	nums := computeRecap(survey.Questions, responses)

	// Indeks per program memakai semua instrumen; tren antar periode hanya instrumen
	// pada program yang sama, dikelompokkan per tahun akademik.
	buckets := map[string]*trendBucket{}
	programs := map[string]*trendBucket{}
	addTrend(buckets, survey.TahunAkademik, responses)
	addTrend(programs, recapProgram(survey.Program), responses)
	var all []*model.PartnerSurvey
	_ = r.client.Select("partner_surveys", map[string]string{
		"select": "id,program,tahun_akademik",
	}, &all)
	for _, s := range all {
		if s.ID == surveyID {
			continue // sudah dihitung di atas
		}
		resp := r.loadRecapResponses(s.ID, false)
		addTrend(programs, recapProgram(s.Program), resp)
		if s.Program == survey.Program {
			addTrend(buckets, s.TahunAkademik, resp)
		}
	}

	return &model.SurveyRecap{
		SurveyID:       surveyID,
		Judul:          survey.Judul,
		TotalUndangan:  totalInv,
		TotalResponden: nums.Responden,
		ResponseRate:   responseRate(totalInv, nums.Responden),
		SkorRataRata:   nums.SkorRataRata,
		SkorPerAspek:   nums.SkorPerAspek,
		SkorPerProgram: bucketScores(programs),
		SkorPerMitra:   nums.SkorPerMitra,
		TrenPeriode:    trendPoints(buckets),
	}, nil
}

// FindResponses mengembalikan respons mitra (termasuk yang VOID) beserta nilai per butir,
// terbaru lebih dulu. surveyID kosong = semua instrumen.
func (r *supabaseSurveyRepository) FindResponses(surveyID string) ([]*model.PartnerResponseSubmission, error) {
	var rows []struct {
		ID                string     `json:"id"`
		InvitationID      *string    `json:"invitation_id"`
		SurveyID          string     `json:"survey_id"`
		PartnerID         *string    `json:"partner_id"`
		PlacementID       *string    `json:"placement_id"`
		NamaPengisi       string     `json:"nama_pengisi"`
		JabatanPengisi    *string    `json:"jabatan_pengisi"`
		Sumber            string     `json:"sumber"`
		DiinputOleh       *string    `json:"diinput_oleh"`
		AlasanInputManual *string    `json:"alasan_input_manual"`
		BuktiDokumenURL   *string    `json:"bukti_dokumen_url"`
		Status            string     `json:"status"`
		SkorRataRata      float64    `json:"skor_rata_rata"`
		SaranMasukan      *string    `json:"saran_masukan"`
		IsVoid            bool       `json:"is_void"`
		AlasanVoid        *string    `json:"alasan_void"`
		DivoidOleh        *string    `json:"divoid_oleh"`
		DivoidAt          *time.Time `json:"divoid_at"`
		SubmittedAt       time.Time  `json:"submitted_at"`
	}
	params := map[string]string{"order": "submitted_at.desc"}
	if surveyID != "" {
		params["survey_id"] = fmt.Sprintf("eq.%s", surveyID)
	}
	if err := r.client.Select("partner_responses", params, &rows); err != nil {
		return nil, fmt.Errorf("gagal mengambil respons survei: %w", err)
	}
	str := func(p *string) string {
		if p == nil {
			return ""
		}
		return *p
	}
	out := make([]*model.PartnerResponseSubmission, 0, len(rows))
	index := map[string]*model.PartnerResponseSubmission{}
	ids := make([]string, 0, len(rows))
	for _, row := range rows {
		sub := &model.PartnerResponseSubmission{
			ID:                row.ID,
			InvitationID:      str(row.InvitationID),
			SurveyID:          row.SurveyID,
			PartnerID:         str(row.PartnerID),
			PlacementID:       str(row.PlacementID),
			NamaPengisi:       row.NamaPengisi,
			Jabatan:           str(row.JabatanPengisi),
			Sumber:            row.Sumber,
			DiinputOleh:       str(row.DiinputOleh),
			AlasanInputManual: str(row.AlasanInputManual),
			BuktiDokumenURL:   str(row.BuktiDokumenURL),
			Status:            row.Status,
			SkorRataRata:      row.SkorRataRata,
			SaranMasukan:      str(row.SaranMasukan),
			IsVoid:            row.IsVoid,
			AlasanVoid:        str(row.AlasanVoid),
			DivoidOleh:        str(row.DivoidOleh),
			DivoidAt:          row.DivoidAt,
			SubmittedAt:       row.SubmittedAt,
			Answers:           []*model.PartnerResponseAnswer{},
		}
		if sub.IsVoid {
			sub.Status = "VOID"
		}
		out = append(out, sub)
		index[row.ID] = sub
		ids = append(ids, row.ID)
	}
	if len(ids) == 0 {
		return out, nil
	}
	var items []struct {
		ResponseID string  `json:"response_id"`
		QuestionID string  `json:"question_id"`
		Nilai      int     `json:"nilai"`
		Catatan    *string `json:"catatan"`
	}
	if err := r.client.Select("partner_response_items", map[string]string{
		"response_id": fmt.Sprintf("in.(%s)", strings.Join(ids, ",")),
	}, &items); err != nil {
		return nil, fmt.Errorf("gagal mengambil nilai respons survei: %w", err)
	}
	for _, it := range items {
		if sub, ok := index[it.ResponseID]; ok {
			sub.Answers = append(sub.Answers, &model.PartnerResponseAnswer{QuestionID: it.QuestionID, Nilai: it.Nilai, Catatan: str(it.Catatan)})
		}
	}
	return out, nil
}

// loadRecapResponses mengambil respons sah (bukan VOID) sebuah instrumen. withAnswers=true
// sekaligus memuat nilai per butir untuk indeks per aspek.
func (r *supabaseSurveyRepository) loadRecapResponses(surveyID string, withAnswers bool) []recapResponse {
	var rows []struct {
		ID           string  `json:"id"`
		PartnerID    string  `json:"partner_id"`
		SkorRataRata float64 `json:"skor_rata_rata"`
		IsVoid       bool    `json:"is_void"`
		Status       string  `json:"status"`
	}
	_ = r.client.Select("partner_responses", map[string]string{
		"survey_id": fmt.Sprintf("eq.%s", surveyID),
	}, &rows)

	out := make([]recapResponse, 0, len(rows))
	index := map[string]int{}
	ids := make([]string, 0, len(rows))
	for _, row := range rows {
		if row.IsVoid || row.Status == "VOID" {
			continue
		}
		index[row.ID] = len(out)
		ids = append(ids, row.ID)
		out = append(out, recapResponse{PartnerID: row.PartnerID, Skor: row.SkorRataRata})
	}
	if !withAnswers || len(ids) == 0 {
		return out
	}

	var items []struct {
		ResponseID string `json:"response_id"`
		QuestionID string `json:"question_id"`
		Nilai      int    `json:"nilai"`
	}
	_ = r.client.Select("partner_response_items", map[string]string{
		"response_id": fmt.Sprintf("in.(%s)", strings.Join(ids, ",")),
	}, &items)
	for _, it := range items {
		if i, ok := index[it.ResponseID]; ok {
			out[i].Answers = append(out[i].Answers, recapAnswer{QuestionID: it.QuestionID, Nilai: it.Nilai})
		}
	}
	return out
}

// ============================================================
// In-Memory Implementation
// ============================================================

type memorySurveyRepository struct {
	mu          sync.RWMutex
	surveys     map[string]*model.PartnerSurvey
	invitations map[string]*model.PartnerInvitation
	submissions map[string]*model.PartnerResponseSubmission
}

func NewMemorySurveyRepository() SurveyRepository {
	return &memorySurveyRepository{
		surveys:     make(map[string]*model.PartnerSurvey),
		invitations: make(map[string]*model.PartnerInvitation),
		submissions: make(map[string]*model.PartnerResponseSubmission),
	}
}

func (r *memorySurveyRepository) FindSurveys() ([]*model.PartnerSurvey, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	res := make([]*model.PartnerSurvey, 0, len(r.surveys))
	for _, s := range r.surveys {
		res = append(res, s)
	}
	return res, nil
}

func (r *memorySurveyRepository) FindSurveyByID(id string) (*model.PartnerSurvey, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	s, ok := r.surveys[id]
	if !ok {
		return nil, errors.New("survei tidak ditemukan")
	}
	return s, nil
}

func (r *memorySurveyRepository) CreateSurvey(survey *model.PartnerSurvey) (*model.PartnerSurvey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if survey.ID == "" {
		survey.ID = uuid.New().String()
	}
	if survey.Judul == "" && survey.Nama != "" {
		survey.Judul = survey.Nama
	}
	for _, q := range survey.Questions {
		if q.ID == "" {
			q.ID = uuid.New().String()
		}
	}
	survey.CreatedAt = time.Now()
	survey.UpdatedAt = time.Now()
	r.surveys[survey.ID] = survey
	return survey, nil
}

func (r *memorySurveyRepository) UpdateSurvey(id string, survey *model.PartnerSurvey) (*model.PartnerSurvey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.surveys[id]
	if !ok {
		return nil, errors.New("survei tidak ditemukan")
	}
	existing.Judul = survey.Judul
	existing.IsActive = survey.IsActive
	if survey.Program != "" {
		existing.Program = survey.Program
	}
	if survey.TahunAkademik != "" {
		existing.TahunAkademik = survey.TahunAkademik
	}
	if survey.SkalaMaks > 0 {
		existing.SkalaMaks = survey.SkalaMaks
	}
	if len(survey.Questions) > 0 {
		existing.Questions = survey.Questions
	}
	existing.UpdatedAt = time.Now()
	return existing, nil
}

func (r *memorySurveyRepository) DeleteSurvey(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.surveys, id)
	return nil
}

func (r *memorySurveyRepository) FindInvitations() ([]*model.PartnerInvitation, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	res := make([]*model.PartnerInvitation, 0, len(r.invitations))
	for _, inv := range r.invitations {
		res = append(res, inv)
	}
	return res, nil
}

func (r *memorySurveyRepository) FindInvitationByToken(token string) (*model.PartnerInvitation, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	inv, ok := r.invitations[token]
	if !ok {
		return nil, errors.New("token tidak valid")
	}
	return inv, nil
}

func (r *memorySurveyRepository) CreateInvitation(inv *model.PartnerInvitation) (*model.PartnerInvitation, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if inv.ID == "" {
		inv.ID = uuid.New().String()
	}
	if inv.Token == "" {
		inv.Token = uuid.New().String()
	}
	inv.CreatedAt = time.Now()
	r.invitations[inv.Token] = inv
	return inv, nil
}

func (r *memorySurveyRepository) SubmitResponse(sub *model.PartnerResponseSubmission) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	inv, ok := r.invitations[sub.InvitationToken]
	if !ok {
		return errors.New("token tidak valid")
	}
	if inv.IsCompleted {
		return errors.New("survei sudah pernah diisi")
	}
	inv.IsCompleted = true
	inv.Status = "DIISI"
	if sub.SurveyID == "" {
		sub.SurveyID = inv.SurveyID
	}
	if sub.PartnerID == "" {
		sub.PartnerID = inv.PartnerID
	}
	if sub.Sumber == "" {
		sub.Sumber = "TAUTAN_MITRA"
	}
	if sub.ID == "" {
		sub.ID = uuid.New().String()
	}
	sub.InvitationID = inv.ID
	if sub.PlacementID == "" {
		sub.PlacementID = inv.PlacementID
	}
	sub.SubmittedAt = time.Now()
	r.submissions[sub.InvitationToken] = sub
	return nil
}

func (r *memorySurveyRepository) SubmitManualResponse(sub *model.PartnerResponseSubmission) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sub.ID == "" {
		sub.ID = uuid.New().String()
	}
	sub.Sumber = "INPUT_KOORDINATOR"
	sub.SubmittedAt = time.Now()
	if sub.InvitationID != "" {
		for _, inv := range r.invitations {
			if inv.ID == sub.InvitationID {
				inv.IsCompleted = true
				inv.Status = "DIISI"
			}
		}
	}
	key := "manual-" + sub.ID
	r.submissions[key] = sub
	return nil
}

func (r *memorySurveyRepository) ActivateTemplate(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.surveys[id]
	if !ok {
		return errors.New("survei template tidak ditemukan")
	}
	s.Status = "AKTIF"
	s.IsActive = true
	s.UpdatedAt = time.Now()
	return nil
}

func (r *memorySurveyRepository) DuplicateTemplate(id string, createdBy string) (*model.PartnerSurvey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.surveys[id]
	if !ok {
		return nil, errors.New("survei template tidak ditemukan")
	}
	newID := uuid.New().String()
	newSurvey := &model.PartnerSurvey{
		ID:            newID,
		Judul:         s.Judul + " (Salinan)",
		Nama:          s.Judul + " (Salinan)",
		Program:       s.Program,
		TahunAkademik: s.TahunAkademik,
		SkalaMaks:     s.SkalaMaks,
		Status:        "DRAF",
		IsActive:      false,
		CreatedAt:     time.Now(),
		UpdatedAt:     time.Now(),
	}
	var newQuestions []*model.SurveyQuestion
	for _, q := range s.Questions {
		newQ := *q
		newQ.ID = uuid.New().String()
		newQ.SurveyID = newID
		newQuestions = append(newQuestions, &newQ)
	}
	newSurvey.Questions = newQuestions
	r.surveys[newID] = newSurvey
	return newSurvey, nil
}

func (r *memorySurveyRepository) ArchiveTemplate(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.surveys[id]
	if !ok {
		return errors.New("survei template tidak ditemukan")
	}
	s.Status = "DIARSIPKAN"
	s.IsActive = false
	s.UpdatedAt = time.Now()
	return nil
}

func (r *memorySurveyRepository) UpdateInvitationStatus(id string, status string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, inv := range r.invitations {
		if inv.ID == id || inv.Token == id {
			inv.Status = status
			if status == "DIISI" {
				inv.IsCompleted = true
			}
			return nil
		}
	}
	return errors.New("undangan survei tidak ditemukan")
}

func (r *memorySurveyRepository) FindInvitationByID(id string) (*model.PartnerInvitation, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, inv := range r.invitations {
		if inv.ID == id {
			copied := *inv
			return &copied, nil
		}
	}
	return nil, errors.New("undangan survei tidak ditemukan")
}

func (r *memorySurveyRepository) ExtendInvitation(id string, until time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, inv := range r.invitations {
		if inv.ID == id {
			inv.ExpiredAt = &until
			return nil
		}
	}
	return errors.New("undangan survei tidak ditemukan")
}

func (r *memorySurveyRepository) FindPlacements(program, academicPeriodID string) ([]*model.StudentPlacement, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	mockPlacements := []*model.StudentPlacement{
		{
			ID:               "plc-001",
			StudentID:        "mhs-101",
			NamaMahasiswa:    "Fajar Pratama",
			NIM:              "1202200001",
			PartnerID:        "part-001",
			NamaMitra:        "PT Telkom Indonesia (Persero) Tbk",
			AcademicPeriodID: "2024-ganjil",
			PeriodeLabel:     "Ganjil 2024/2025",
			Program:          model.ProgramKP,
			TanggalMulai:     "2024-07-01",
			TanggalSelesai:   "2024-09-30",
		},
		{
			ID:               "plc-002",
			StudentID:        "mhs-102",
			NamaMahasiswa:    "Nabila Putri",
			NIM:              "1202200002",
			PartnerID:        "part-002",
			NamaMitra:        "Bank Mandiri (Persero) Tbk",
			AcademicPeriodID: "2024-ganjil",
			PeriodeLabel:     "Ganjil 2024/2025",
			Program:          model.ProgramPSI,
			TanggalMulai:     "2024-08-01",
			TanggalSelesai:   "2024-11-30",
		},
		{
			ID:               "plc-003",
			StudentID:        "mhs-103",
			NamaMahasiswa:    "Budi Santoso",
			NIM:              "1202200003",
			PartnerID:        "part-003",
			NamaMitra:        "PT Astra Graphia Information Technology",
			AcademicPeriodID: "2024-ganjil",
			PeriodeLabel:     "Ganjil 2024/2025",
			Program:          model.ProgramPDLK,
			TanggalMulai:     "2024-07-15",
			TanggalSelesai:   "2024-12-15",
		},
	}
	var results []*model.StudentPlacement
	for _, p := range mockPlacements {
		if program != "" && string(p.Program) != program {
			continue
		}
		if academicPeriodID != "" && p.AcademicPeriodID != academicPeriodID {
			continue
		}
		results = append(results, p)
	}
	return results, nil
}

func (r *memorySurveyRepository) VoidResponse(id string, voidedBy, alasan string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, resp := range r.submissions {
		if resp.ID == id || resp.InvitationToken == id {
			now := time.Now()
			resp.IsVoid = true
			resp.AlasanVoid = alasan
			resp.DivoidOleh = voidedBy
			resp.DivoidAt = &now
			return nil
		}
	}
	return errors.New("respons survei tidak ditemukan")
}

func (r *memorySurveyRepository) FindResponses(surveyID string) ([]*model.PartnerResponseSubmission, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*model.PartnerResponseSubmission, 0, len(r.submissions))
	for _, sub := range r.submissions {
		if surveyID != "" && sub.SurveyID != surveyID {
			continue
		}
		cp := *sub
		cp.InvitationToken = ""
		if cp.IsVoid {
			cp.Status = "VOID"
		} else if cp.Status == "" {
			cp.Status = "VALID"
		}
		out = append(out, &cp)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SubmittedAt.After(out[j].SubmittedAt) })
	return out, nil
}

func (r *memorySurveyRepository) GetRecap(surveyID string) (*model.SurveyRecap, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	s, ok := r.surveys[surveyID]
	if !ok {
		return nil, errors.New("survei tidak ditemukan")
	}

	totalInv := 0
	for _, inv := range r.invitations {
		if inv.SurveyID == surveyID {
			totalInv++
		}
	}

	responses := r.recapResponsesLocked(surveyID)
	nums := computeRecap(s.Questions, responses)

	// Indeks per program memakai semua instrumen; tren antar periode hanya instrumen
	// pada program yang sama, per tahun akademik.
	buckets := map[string]*trendBucket{}
	programs := map[string]*trendBucket{}
	for _, other := range r.surveys {
		resp := responses
		if other.ID != surveyID {
			resp = r.recapResponsesLocked(other.ID)
		}
		addTrend(programs, recapProgram(other.Program), resp)
		if other.Program == s.Program {
			addTrend(buckets, other.TahunAkademik, resp)
		}
	}

	return &model.SurveyRecap{
		SurveyID:       s.ID,
		Judul:          s.Judul,
		TotalUndangan:  totalInv,
		TotalResponden: nums.Responden,
		ResponseRate:   responseRate(totalInv, nums.Responden),
		SkorRataRata:   nums.SkorRataRata,
		SkorPerAspek:   nums.SkorPerAspek,
		SkorPerProgram: bucketScores(programs),
		SkorPerMitra:   nums.SkorPerMitra,
		TrenPeriode:    trendPoints(buckets),
	}, nil
}

// recapResponsesLocked mengumpulkan respons sah (bukan VOID) sebuah instrumen. Pemanggil memegang r.mu.
func (r *memorySurveyRepository) recapResponsesLocked(surveyID string) []recapResponse {
	var out []recapResponse
	for token, sub := range r.submissions {
		if sub.IsVoid {
			continue
		}
		matches := sub.SurveyID == surveyID
		partner := sub.PartnerID
		if inv, exists := r.invitations[token]; exists && inv.SurveyID == surveyID {
			matches = true
			if partner == "" {
				partner = inv.PartnerID
			}
		}
		if !matches {
			continue
		}
		resp := recapResponse{PartnerID: partner, Skor: sub.SkorRataRata}
		for _, a := range sub.Answers {
			resp.Answers = append(resp.Answers, recapAnswer{QuestionID: a.QuestionID, Aspek: a.Aspek, Nilai: a.Nilai})
		}
		out = append(out, resp)
	}
	return out
}
