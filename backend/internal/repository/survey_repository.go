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
	"simpro-backend/pkg/parallel"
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
	// SatisfactionByProgram merangkum seluruh respons sah per kode program (KP/PSI/PDLK).
	SatisfactionByProgram() (map[string]model.SatisfactionScore, error)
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
	ids := make([]string, len(surveys))
	byID := make(map[string]*model.PartnerSurvey, len(surveys))
	for i, s := range surveys {
		ids[i] = s.ID
		byID[s.ID] = s
	}
	questions, err := loadRelated[model.SurveyQuestion](r.client, "survey_questions", "survey_id", "urutan.asc", ids)
	if err != nil {
		return nil, err
	}
	for _, q := range questions {
		if s := byID[q.SurveyID]; s != nil {
			s.Questions = append(s.Questions, q)
		}
	}
	return surveys, nil
}

func (r *supabaseSurveyRepository) FindSurveyByID(id string) (*model.PartnerSurvey, error) {
	var (
		surveys   []*model.PartnerSurvey
		questions []*model.SurveyQuestion
		surveyErr error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			surveyErr = r.client.Select("partner_surveys", map[string]string{
				"id":    fmt.Sprintf("eq.%s", id),
				"limit": "1",
			}, &surveys)
		},
		func() {
			_ = r.client.Select("survey_questions", map[string]string{
				"survey_id": fmt.Sprintf("eq.%s", id),
				"order":     "urutan.asc",
			}, &questions)
		},
	)
	if surveyErr != nil || len(surveys) == 0 {
		return nil, errors.New("survei tidak ditemukan")
	}

	survey := surveys[0]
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

	if len(survey.Questions) > 0 {
		rows := make([]map[string]interface{}, 0, len(survey.Questions))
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
			rows = append(rows, qPayload)
		}
		if err := insertBatch(r.client, "survey_questions", rows); err != nil {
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
	var toInsert []map[string]interface{}
	type qUpdate struct {
		id  string
		row map[string]interface{}
	}
	var toUpdate []qUpdate
	for _, q := range questions {
		row := map[string]interface{}{
			"aspek": q.Aspek, "pertanyaan": q.Pertanyaan, "bobot": q.Bobot,
			"urutan": q.Urutan, "skala_min": q.SkalaMin, "skala_max": q.SkalaMax,
		}
		if exists[q.ID] {
			delete(exists, q.ID)
			toUpdate = append(toUpdate, qUpdate{id: q.ID, row: row})
		} else {
			row["id"], row["survey_id"] = q.ID, surveyID
			toInsert = append(toInsert, row)
		}
	}
	removedIDs := make([]string, 0, len(exists))
	for removed := range exists {
		removedIDs = append(removedIDs, removed)
	}
	var (
		mu       sync.Mutex
		firstErr error
	)
	setErr := func(err error) {
		if err == nil {
			return
		}
		mu.Lock()
		if firstErr == nil {
			firstErr = err
		}
		mu.Unlock()
	}
	var jobs []func()
	if len(toInsert) > 0 {
		jobs = append(jobs, func() {
			if err := insertBatch(r.client, "survey_questions", toInsert); err != nil {
				setErr(fmt.Errorf("gagal menyimpan aspek penilaian: %w", err))
			}
		})
	}
	for _, u := range toUpdate {
		u := u
		jobs = append(jobs, func() {
			if err := r.client.Update("survey_questions", map[string]string{"id": fmt.Sprintf("eq.%s", u.id)}, u.row, nil); err != nil {
				setErr(fmt.Errorf("gagal menyimpan aspek penilaian: %w", err))
			}
		})
	}
	if len(removedIDs) > 0 {
		jobs = append(jobs, func() {
			if err := deleteByIDs(r.client, "survey_questions", removedIDs); err != nil {
				setErr(fmt.Errorf("gagal menghapus aspek penilaian: %w", err))
			}
		})
	}
	parallel.Run(database.ConcurrentReads(r.client), jobs...)
	return firstErr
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
	for _, inv := range invs {
		inv.RestoreColumns()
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
	invs[0].RestoreColumns()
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
	for column, value := range map[string]string{
		"status": inv.Status, "dikirim_via": inv.DikirimVia,
		"nama_mahasiswa": inv.NamaMahasiswa, "nim": inv.NIM, "periode": inv.Periode,
	} {
		if value != "" {
			payload[column] = value
		}
	}
	if inv.PlacementID != "" {
		payload["placement_id"] = inv.PlacementID
	}
	if inv.AcademicPeriodID != "" {
		payload["academic_period_id"] = inv.AcademicPeriodID
	}
	if inv.ExpiredAt != nil {
		at := inv.ExpiredAt.Format(time.RFC3339)
		payload["expired_at"], payload["kedaluwarsa_at"] = at, at
	}

	var inserted []*model.PartnerInvitation
	if err := r.client.Insert("partner_invitations", payload, &inserted); err != nil {
		if msg := err.Error(); strings.Contains(msg, "nama_mahasiswa") || strings.Contains(msg, `"nim"`) || strings.Contains(msg, "'nim'") || strings.Contains(msg, `"periode"`) || strings.Contains(msg, "'periode'") {
			return nil, errors.New("data mahasiswa pada undangan belum didukung database; jalankan migrasi terbaru")
		}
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

	respPayload := map[string]interface{}{
		"id":              responseID,
		"invitation_id":   inv.ID,
		"survey_id":       inv.SurveyID,
		"partner_id":      inv.PartnerID,
		"nama_pengisi":    sub.NamaPengisi,
		"jabatan_pengisi": sub.Jabatan,
		"sumber":          "TAUTAN_MITRA",
		"skor_rata_rata":  sub.SkorRataRata, // berbobot, dihitung usecase dari instrumen
		"saran_masukan":   sub.SaranMasukan,
	}
	if inv.PlacementID != "" {
		respPayload["placement_id"] = inv.PlacementID
	}

	if err := r.client.Insert("partner_responses", respPayload, nil); err != nil {
		return fmt.Errorf("gagal menyimpan respon survei: %w", err)
	}

	items := make([]map[string]interface{}, 0, len(sub.Answers))
	for _, a := range sub.Answers {
		items = append(items, map[string]interface{}{
			"id":          uuid.New().String(),
			"response_id": responseID,
			"question_id": a.QuestionID,
			"nilai":       a.Nilai,
		})
	}
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			if len(items) > 0 {
				_ = insertBatch(r.client, "partner_response_items", items)
			}
		},
		func() {
			_ = r.client.Update("partner_invitations", map[string]string{
				"id": fmt.Sprintf("eq.%s", inv.ID),
			}, map[string]interface{}{"is_completed": true, "status": "DIISI"}, nil)
		},
	)

	return nil
}

func (r *supabaseSurveyRepository) SubmitManualResponse(sub *model.PartnerResponseSubmission) error {
	responseID := uuid.New().String()

	respPayload := map[string]interface{}{
		"id":                  responseID,
		"survey_id":           sub.SurveyID,
		"nama_pengisi":        sub.NamaPengisi,
		"jabatan_pengisi":     sub.Jabatan,
		"sumber":              "INPUT_KOORDINATOR",
		"alasan_input_manual": sub.AlasanInputManual,
		"bukti_dokumen_url":   sub.BuktiDokumenURL,
		"skor_rata_rata":      sub.SkorRataRata,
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
	items := make([]map[string]interface{}, 0, len(sub.Answers))
	for _, a := range sub.Answers {
		items = append(items, map[string]interface{}{
			"id":          uuid.New().String(),
			"response_id": responseID,
			"question_id": a.QuestionID,
			"nilai":       a.Nilai,
		})
	}
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			if sub.InvitationID != "" {
				_ = r.client.Update("partner_invitations", map[string]string{
					"id": fmt.Sprintf("eq.%s", sub.InvitationID),
				}, map[string]interface{}{"is_completed": true, "status": "DIISI"}, nil)
			}
		},
		func() {
			if len(items) > 0 {
				_ = insertBatch(r.client, "partner_response_items", items)
			}
		},
	)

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
	if len(orig.Questions) > 0 {
		cloned := make([]*model.SurveyQuestion, 0, len(orig.Questions))
		for _, q := range orig.Questions {
			newQ := *q
			newQ.ID = uuid.New().String()
			newQ.SurveyID = newID
			cloned = append(cloned, &newQ)
		}
		_ = insertBatch(r.client, "survey_questions", cloned)
		newSurvey.Questions = cloned
	}
	if len(inserted) > 0 {
		inserted[0].Questions = newSurvey.Questions
		return inserted[0], nil
	}
	return newSurvey, nil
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
	invs[0].RestoreColumns()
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
	var (
		survey    *model.PartnerSurvey
		surveyErr error
		responses []recapResponse
		totalInv  int
		filledInv int
		all       []*model.PartnerSurvey
	)
	concurrent := database.ConcurrentReads(r.client)
	parallel.Run(concurrent,
		func() { survey, surveyErr = r.FindSurveyByID(surveyID) },
		func() { responses = r.loadRecapResponses(surveyID) },
		func() {
			totalInv, _ = r.client.Count("partner_invitations", map[string]string{
				"survey_id": fmt.Sprintf("eq.%s", surveyID),
				"status":    "in.(TERKIRIM,DIISI,KEDALUWARSA)",
			})
		},
		func() {
			filledInv, _ = r.client.Count("partner_invitations", map[string]string{
				"survey_id": fmt.Sprintf("eq.%s", surveyID),
				"status":    "eq.DIISI",
			})
		},
		func() { all, _ = r.surveysWithQuestions() },
	)
	if surveyErr != nil {
		return nil, surveyErr
	}

	nums := computeRecap(survey.Questions, responses)

	// Indeks per program memakai semua instrumen; tren antar periode hanya instrumen
	// pada program yang sama, dikelompokkan per tahun akademik.
	buckets := map[string]*trendBucket{}
	programs := map[string]*trendBucket{}
	addTrend(buckets, survey.TahunAkademik, responses)
	addTrend(programs, recapProgram(survey.Program), responses)

	others := make([]*model.PartnerSurvey, 0, len(all))
	for _, s := range all {
		if s.ID != surveyID {
			others = append(others, s)
		}
	}
	otherResponses := make([][]recapResponse, len(others))
	jobs := make([]func(), len(others))
	for i, s := range others {
		i, s := i, s
		jobs[i] = func() { otherResponses[i] = r.loadRecapResponses(s.ID) }
	}
	parallel.Run(concurrent, jobs...)
	for i, s := range others {
		resp := otherResponses[i]
		weighResponses(s.Questions, resp)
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
		UndanganTerisi: filledInv,
		ResponseRate:   responseRate(totalInv, filledInv),
		SkorRataRata:   nums.SkorRataRata,
		SkorPerAspek:   nums.SkorPerAspek,
		SkorPerProgram: bucketScores(programs),
		SkorPerMitra:   nums.SkorPerMitra,
		TrenPeriode:    trendPoints(buckets),
	}, nil
}

// surveysWithQuestions memuat semua instrumen beserta aspeknya dalam dua query paralel.
func (r *supabaseSurveyRepository) surveysWithQuestions() ([]*model.PartnerSurvey, error) {
	var (
		surveys   []*model.PartnerSurvey
		questions []*model.SurveyQuestion
		sErr      error
		qErr      error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			sErr = r.client.Select("partner_surveys", map[string]string{
				"select": "id,program,tahun_akademik",
			}, &surveys)
		},
		func() {
			qErr = r.client.Select("survey_questions", map[string]string{
				"select": "id,survey_id,aspek,bobot",
			}, &questions)
		},
	)
	if sErr != nil {
		return nil, fmt.Errorf("gagal mengambil daftar survei: %w", sErr)
	}
	if qErr != nil {
		return nil, fmt.Errorf("gagal mengambil aspek survei: %w", qErr)
	}
	byID := make(map[string]*model.PartnerSurvey, len(surveys))
	for _, s := range surveys {
		byID[s.ID] = s
	}
	for _, q := range questions {
		if s := byID[q.SurveyID]; s != nil {
			s.Questions = append(s.Questions, q)
		}
	}
	return surveys, nil
}

func (r *supabaseSurveyRepository) SatisfactionByProgram() (map[string]model.SatisfactionScore, error) {
	surveys, err := r.surveysWithQuestions()
	if err != nil {
		return nil, err
	}
	responses := make([][]recapResponse, len(surveys))
	jobs := make([]func(), len(surveys))
	for i, s := range surveys {
		jobs[i] = func() { responses[i] = r.loadRecapResponses(s.ID) }
	}
	parallel.Run(database.ConcurrentReads(r.client), jobs...)
	programs := map[string]*trendBucket{}
	for i, s := range surveys {
		weighResponses(s.Questions, responses[i])
		addTrend(programs, recapProgram(s.Program), responses[i])
	}
	return satisfactionScores(programs), nil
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

// loadRecapResponses mengambil respons sah (bukan VOID) sebuah instrumen beserta nilai per butir.
func (r *supabaseSurveyRepository) loadRecapResponses(surveyID string) []recapResponse {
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
	if len(ids) == 0 {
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
	// Penempatan hanya berasal dari Supabase; mode memori dimulai kosong.
	return []*model.StudentPlacement{}, nil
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

	totalInv, filledInv := 0, 0
	for _, inv := range r.invitations {
		if inv.SurveyID == surveyID && inv.Status != "DIBUAT" && inv.Status != "DIBATALKAN" {
			totalInv++
			if inv.Status == "DIISI" {
				filledInv++
			}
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
			weighResponses(other.Questions, resp)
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
		UndanganTerisi: filledInv,
		ResponseRate:   responseRate(totalInv, filledInv),
		SkorRataRata:   nums.SkorRataRata,
		SkorPerAspek:   nums.SkorPerAspek,
		SkorPerProgram: bucketScores(programs),
		SkorPerMitra:   nums.SkorPerMitra,
		TrenPeriode:    trendPoints(buckets),
	}, nil
}

func (r *memorySurveyRepository) SatisfactionByProgram() (map[string]model.SatisfactionScore, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	programs := map[string]*trendBucket{}
	for _, s := range r.surveys {
		resp := r.recapResponsesLocked(s.ID)
		weighResponses(s.Questions, resp)
		addTrend(programs, recapProgram(s.Program), resp)
	}
	return satisfactionScores(programs), nil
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
