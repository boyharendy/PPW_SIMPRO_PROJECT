package repository

import (
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/parallel"
)

type EvaluationRepository interface {
	FindAll() ([]*model.CourseEvaluation, error)
	FindByClassID(classID string) (*model.CourseEvaluation, error)
	FindByID(id string) (*model.CourseEvaluation, error)
	Save(eval *model.CourseEvaluation) (*model.CourseEvaluation, error)
	Delete(id string) error
	FindImprovementPlansByCourse(courseID string) ([]*model.CourseImprovementPlan, error)
	UpdateImprovementPlan(planID, status, rpsID, catatan string) error
	GetRecap() (*model.EvaluationRecap, error)

	GetStudentFeedback(evaluationIDOrClassID string) (*model.CourseFeedbackSummary, error)
	ReviewEvaluation(id string, reviewerID, catatanGKM, rekomendasi string, newPlans []*model.CourseImprovementPlan) error
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseEvaluationRepository struct {
	client database.Store
}

func NewSupabaseEvaluationRepository(client database.Store) EvaluationRepository {
	return &supabaseEvaluationRepository{client: client}
}

func (r *supabaseEvaluationRepository) FindAll() ([]*model.CourseEvaluation, error) {
	var evals []*model.CourseEvaluation
	err := r.client.Select("course_evaluations", map[string]string{
		"order": "created_at.desc",
	}, &evals)
	if err != nil {
		return nil, fmt.Errorf("gagal query course_evaluations: %w", err)
	}
	if len(evals) == 0 {
		return evals, nil
	}
	ids := make([]string, 0, len(evals))
	byID := make(map[string]*model.CourseEvaluation, len(evals))
	for _, e := range evals {
		e.RestoreColumns()
		ids = append(ids, e.ID)
		byID[e.ID] = e
	}
	var (
		cpmks            []*model.CpmkEvaluation
		grades           []*model.CourseGradeDistribution
		plans            []*model.CourseImprovementPlan
		errC, errG, errP error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			cpmks, errC = loadRelated[model.CpmkEvaluation](r.client, "cpmk_evaluations", "evaluation_id", "kode_cpmk.asc", ids)
		},
		func() {
			grades, errG = loadRelated[model.CourseGradeDistribution](r.client, "course_evaluation_grades", "evaluation_id", "", ids)
		},
		func() {
			plans, errP = loadRelated[model.CourseImprovementPlan](r.client, "course_improvement_plans", "evaluation_id", "", ids)
		},
	)
	for _, e := range []error{errC, errG, errP} {
		if e != nil {
			return nil, e
		}
	}
	for _, c := range cpmks {
		if e := byID[c.EvaluationID]; e != nil {
			e.CPMKList = append(e.CPMKList, c)
		}
	}
	for _, g := range grades {
		if e := byID[g.EvaluationID]; e != nil {
			e.Grades = append(e.Grades, g)
		}
	}
	for _, p := range plans {
		if e := byID[p.EvaluationID]; e != nil {
			e.ImprovementPlans = append(e.ImprovementPlans, p)
		}
	}
	for _, e := range evals {
		e.CountPassRate() // evaluasi lama tersimpan dengan kelulusan 0
	}
	return evals, nil
}

func (r *supabaseEvaluationRepository) FindByID(id string) (*model.CourseEvaluation, error) {
	var evals []*model.CourseEvaluation
	err := r.client.Select("course_evaluations", map[string]string{
		"id":    fmt.Sprintf("eq.%s", id),
		"limit": "1",
	}, &evals)
	if err != nil || len(evals) == 0 {
		return nil, errors.New("evaluasi perkuliahan tidak ditemukan")
	}
	eval := evals[0]
	r.loadRelations(eval)
	return eval, nil
}

func (r *supabaseEvaluationRepository) FindByClassID(classID string) (*model.CourseEvaluation, error) {
	var evals []*model.CourseEvaluation
	err := r.client.Select("course_evaluations", map[string]string{
		"course_class_id": fmt.Sprintf("eq.%s", classID),
		"limit":           "1",
	}, &evals)
	if err != nil || len(evals) == 0 {
		return nil, errors.New("evaluasi perkuliahan belum diisi")
	}
	eval := evals[0]
	r.loadRelations(eval)
	return eval, nil
}

func (r *supabaseEvaluationRepository) loadRelations(eval *model.CourseEvaluation) {
	eval.RestoreColumns()
	var (
		cpmks     []*model.CpmkEvaluation
		grades    []*model.CourseEvaluationGrade
		plans     []*model.CourseImprovementPlan
		feedbacks []*model.CourseFeedbackSummary
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			_ = r.client.Select("cpmk_evaluations", map[string]string{
				"evaluation_id": fmt.Sprintf("eq.%s", eval.ID),
				"order":         "kode_cpmk.asc",
			}, &cpmks)
		},
		func() {
			_ = r.client.Select("course_evaluation_grades", map[string]string{
				"evaluation_id": fmt.Sprintf("eq.%s", eval.ID),
			}, &grades)
		},
		func() {
			_ = r.client.Select("course_improvement_plans", map[string]string{
				"evaluation_id": fmt.Sprintf("eq.%s", eval.ID),
			}, &plans)
		},
		func() {
			_ = r.client.Select("course_feedback_summaries", map[string]string{
				"course_class_id": fmt.Sprintf("eq.%s", eval.CourseClassID),
				"limit":           "1",
			}, &feedbacks)
		},
	)
	eval.CPMKList = cpmks
	eval.Grades = grades
	eval.ImprovementPlans = plans
	if len(feedbacks) > 0 {
		eval.FeedbackSummary = feedbacks[0]
	}
}

func (r *supabaseEvaluationRepository) Save(eval *model.CourseEvaluation) (*model.CourseEvaluation, error) {
	if eval.ID == "" {
		eval.ID = uuid.New().String()
	}

	payload := map[string]interface{}{
		"id":                    eval.ID,
		"course_class_id":       eval.CourseClassID,
		"indeks_kepuasan_mhs":   eval.IndeksKepuasanMhs,
		"persentase_kelulusan":  eval.PersentaseKelulusan,
		"kesesuaian_rps":        eval.KesesuaianRPS,
		"penjelasan_kesesuaian": eval.PenjelasanKesesuaian,
		"kendala_pembelajaran":  eval.Kendala,
		"solusi_rekomendasi":    eval.Solusi,
		"is_submitted":          eval.IsSubmitted,
		"status":                eval.Status,
	}
	if eval.DiisiOleh != "" {
		payload["diisi_oleh"] = eval.DiisiOleh
	}

	if eval.IsSubmitted {
		payload["submitted_at"] = time.Now()
	}

	byID := map[string]string{"id": fmt.Sprintf("eq.%s", eval.ID)}
	var stored []*model.CourseEvaluation
	if err := r.client.Select("course_evaluations", byID, &stored); err != nil {
		return nil, err
	}
	var err error
	if len(stored) == 0 {
		err = r.client.Insert("course_evaluations", payload, nil)
	} else {
		err = r.client.Update("course_evaluations", byID, payload, nil)
	}
	if err != nil {
		return nil, fmt.Errorf("gagal menyimpan evaluasi perkuliahan: %w", err)
	}

	// Rincian CPMK dan nilai diganti seluruhnya secara batch agar penyimpanan ulang tidak menggandakan baris.
	concurrent := database.ConcurrentReads(r.client)
	byEvaluation := map[string]string{"evaluation_id": fmt.Sprintf("eq.%s", eval.ID)}
	var (
		delCpmkErr  error
		delGradeErr error
		storedPlans []*model.CourseImprovementPlan
		plansErr    error
	)
	parallel.Run(concurrent,
		func() { delCpmkErr = r.client.Delete("cpmk_evaluations", byEvaluation) },
		func() { delGradeErr = r.client.Delete("course_evaluation_grades", byEvaluation) },
		func() { plansErr = r.client.Select("course_improvement_plans", byEvaluation, &storedPlans) },
	)
	if delCpmkErr != nil || delGradeErr != nil {
		if delCpmkErr != nil {
			return nil, fmt.Errorf("gagal memperbarui rincian evaluasi: %w", delCpmkErr)
		}
		return nil, fmt.Errorf("gagal memperbarui rincian evaluasi: %w", delGradeErr)
	}
	if plansErr != nil {
		return nil, plansErr
	}

	cpmkRows := make([]map[string]interface{}, 0, len(eval.CPMKList))
	for _, cpmk := range eval.CPMKList {
		if cpmk.ID == "" {
			cpmk.ID = uuid.New().String()
		}
		cpmkRows = append(cpmkRows, map[string]interface{}{
			"id":                     cpmk.ID,
			"evaluation_id":          eval.ID,
			"kode_cpmk":              cpmk.KodeCPMK,
			"deskripsi":              cpmk.Deskripsi,
			"target_ketercapaian":    cpmk.TargetKetercapaian,
			"realisasi_ketercapaian": cpmk.RealisasiKetercapaian,
			"persentase_lulus":       cpmk.PersentaseLulus,
		})
	}
	gradeRows := make([]map[string]interface{}, 0, len(eval.Grades))
	for _, g := range eval.Grades {
		gradeRows = append(gradeRows, map[string]interface{}{
			"evaluation_id":    eval.ID,
			"nilai_huruf":      g.NilaiHuruf,
			"jumlah_mahasiswa": g.JumlahMahasiswa,
		})
	}

	obsolete := make(map[string]bool, len(storedPlans))
	for _, p := range storedPlans {
		obsolete[p.ID] = true
	}
	var newPlanRows []map[string]interface{}
	type planUpdate struct {
		id      string
		payload map[string]interface{}
	}
	var updatedPlans []planUpdate
	for _, p := range eval.ImprovementPlans {
		if p.ID == "" {
			p.ID = uuid.New().String()
		}
		pPayload := map[string]interface{}{
			"uraian":              p.Uraian,
			"target_komponen_rps": p.TargetKomponenRPS,
			"status":              p.Status,
		}
		if eval.CourseID != "" {
			pPayload["course_id"] = eval.CourseID
		}
		if obsolete[p.ID] {
			delete(obsolete, p.ID)
			updatedPlans = append(updatedPlans, planUpdate{id: p.ID, payload: pPayload})
		} else {
			pPayload["id"] = p.ID
			pPayload["evaluation_id"] = eval.ID
			newPlanRows = append(newPlanRows, pPayload)
		}
	}
	obsoleteIDs := make([]string, 0, len(obsolete))
	for id := range obsolete {
		obsoleteIDs = append(obsoleteIDs, id)
	}

	var (
		mu       sync.Mutex
		firstErr error
	)
	recordErr := func(e error) {
		if e == nil {
			return
		}
		mu.Lock()
		if firstErr == nil {
			firstErr = e
		}
		mu.Unlock()
	}
	var writeJobs []func()
	if len(cpmkRows) > 0 {
		writeJobs = append(writeJobs, func() {
			if e := insertBatch(r.client, "cpmk_evaluations", cpmkRows); e != nil {
				recordErr(fmt.Errorf("gagal menyimpan capaian CPMK: %w", e))
			}
		})
	}
	if len(gradeRows) > 0 {
		writeJobs = append(writeJobs, func() {
			if e := insertBatch(r.client, "course_evaluation_grades", gradeRows); e != nil {
				recordErr(fmt.Errorf("gagal menyimpan distribusi nilai: %w", e))
			}
		})
	}
	if len(newPlanRows) > 0 {
		writeJobs = append(writeJobs, func() {
			if e := insertBatch(r.client, "course_improvement_plans", newPlanRows); e != nil {
				recordErr(fmt.Errorf("gagal menyimpan rencana perbaikan: %w", e))
			}
		})
	}
	for _, u := range updatedPlans {
		u := u
		writeJobs = append(writeJobs, func() {
			if e := r.client.Update("course_improvement_plans", map[string]string{"id": fmt.Sprintf("eq.%s", u.id)}, u.payload, nil); e != nil {
				recordErr(fmt.Errorf("gagal menyimpan rencana perbaikan: %w", e))
			}
		})
	}
	if len(obsoleteIDs) > 0 {
		writeJobs = append(writeJobs, func() {
			if e := deleteByIDs(r.client, "course_improvement_plans", obsoleteIDs); e != nil {
				recordErr(fmt.Errorf("gagal menghapus rencana perbaikan lama: %w", e))
			}
		})
	}
	parallel.Run(concurrent, writeJobs...)
	if firstErr != nil {
		return nil, firstErr
	}

	return eval, nil
}

func (r *supabaseEvaluationRepository) Delete(id string) error {
	filter := map[string]string{"evaluation_id": fmt.Sprintf("eq.%s", id)}
	parallel.Run(database.ConcurrentReads(r.client),
		func() { _ = r.client.Delete("cpmk_evaluations", filter) },
		func() { _ = r.client.Delete("course_evaluation_grades", filter) },
		func() { _ = r.client.Delete("course_improvement_plans", filter) },
	)
	return r.client.Delete("course_evaluations", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	})
}

func (r *supabaseEvaluationRepository) FindImprovementPlansByCourse(courseID string) ([]*model.CourseImprovementPlan, error) {
	params := map[string]string{
		"order": "created_at.desc",
	}
	if courseID != "" {
		params["course_id"] = fmt.Sprintf("eq.%s", courseID)
	}
	var plans []*model.CourseImprovementPlan
	err := r.client.Select("course_improvement_plans", params, &plans)
	return plans, err
}

func (r *supabaseEvaluationRepository) UpdateImprovementPlan(planID, status, rpsID, catatan string) error {
	payload := map[string]interface{}{
		"status": status,
	}
	if rpsID != "" {
		payload["applied_in_rps_id"] = rpsID
	}
	if catatan != "" {
		payload["catatan_penerapan"] = catatan
	}
	return r.client.Update("course_improvement_plans", map[string]string{
		"id": fmt.Sprintf("eq.%s", planID),
	}, payload, nil)
}

func (r *supabaseEvaluationRepository) GetStudentFeedback(evaluationIDOrClassID string) (*model.CourseFeedbackSummary, error) {
	eval, err := r.FindByID(evaluationIDOrClassID)
	classID := evaluationIDOrClassID
	if err == nil && eval != nil {
		classID = eval.CourseClassID
	}

	var feedbacks []*model.CourseFeedbackSummary
	err = r.client.Select("course_feedback_summaries", map[string]string{
		"course_class_id": fmt.Sprintf("eq.%s", classID),
		"limit":           "1",
	}, &feedbacks)
	if err != nil || len(feedbacks) == 0 {
		// Belum ada hasil kuesioner: kembalikan ringkasan kosong, bukan angka pengganti.
		return &model.CourseFeedbackSummary{CourseClassID: classID}, nil
	}
	return feedbacks[0], nil
}

func (r *supabaseEvaluationRepository) ReviewEvaluation(id string, reviewerID, catatanGKM, rekomendasi string, newPlans []*model.CourseImprovementPlan) error {
	now := time.Now()
	payload := map[string]interface{}{
		"status":        "DITINJAU",
		"catatan_gkm":   catatanGKM,
		"ditinjau_oleh": reviewerID,
		"ditinjau_at":   now,
	}
	err := r.client.Update("course_evaluations", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
	if err != nil {
		return err
	}

	if len(newPlans) > 0 {
		planRows := make([]map[string]interface{}, 0, len(newPlans))
		for _, p := range newPlans {
			if p.ID == "" {
				p.ID = uuid.New().String()
			}
			pPayload := map[string]interface{}{
				"id":                  p.ID,
				"evaluation_id":       id,
				"uraian":              p.Uraian,
				"target_komponen_rps": p.TargetKomponenRPS,
				"status":              "BELUM_DITERAPKAN",
			}
			if p.CourseID != "" {
				pPayload["course_id"] = p.CourseID
			}
			planRows = append(planRows, pPayload)
		}
		if err := insertBatch(r.client, "course_improvement_plans", planRows); err != nil {
			return fmt.Errorf("gagal menyimpan rencana perbaikan: %w", err)
		}
	}
	return nil
}

func (r *supabaseEvaluationRepository) GetRecap() (*model.EvaluationRecap, error) {
	evals, err := r.FindAll()
	if err != nil {
		return nil, err
	}
	return computeEvaluationRecap(evals), nil
}

// ============================================================
// In-Memory Implementation
// ============================================================

type memoryEvaluationRepository struct {
	mu        sync.RWMutex
	evals     map[string]*model.CourseEvaluation
	plans     map[string]*model.CourseImprovementPlan
	feedbacks map[string]*model.CourseFeedbackSummary
}

func NewMemoryEvaluationRepository() EvaluationRepository {
	repo := &memoryEvaluationRepository{
		evals:     make(map[string]*model.CourseEvaluation),
		plans:     make(map[string]*model.CourseImprovementPlan),
		feedbacks: make(map[string]*model.CourseFeedbackSummary),
	}
	return repo
}

func (r *memoryEvaluationRepository) FindAll() ([]*model.CourseEvaluation, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	res := make([]*model.CourseEvaluation, 0, len(r.evals))
	for _, e := range r.evals {
		res = append(res, e)
	}
	return res, nil
}

func (r *memoryEvaluationRepository) FindByID(id string) (*model.CourseEvaluation, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, e := range r.evals {
		if e.ID == id {
			return e, nil
		}
	}
	return nil, errors.New("evaluasi tidak ditemukan")
}

func (r *memoryEvaluationRepository) FindByClassID(classID string) (*model.CourseEvaluation, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, e := range r.evals {
		if e.CourseClassID == classID {
			return e, nil
		}
	}
	return nil, errors.New("evaluasi tidak ditemukan")
}

func (r *memoryEvaluationRepository) Save(eval *model.CourseEvaluation) (*model.CourseEvaluation, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if eval.ID == "" {
		eval.ID = uuid.New().String()
	}
	if eval.Status == "" {
		if eval.IsSubmitted {
			eval.Status = "SUBMITTED"
		} else {
			eval.Status = "DRAFT"
		}
	}
	for _, cpmk := range eval.CPMKList {
		if cpmk.ID == "" {
			cpmk.ID = uuid.New().String()
		}
		cpmk.EvaluationID = eval.ID
	}
	keep := make(map[string]bool, len(eval.ImprovementPlans))
	for _, p := range eval.ImprovementPlans {
		keep[p.ID] = true
	}
	for id, p := range r.plans {
		if p.EvaluationID == eval.ID && !keep[id] {
			delete(r.plans, id)
		}
	}
	for _, g := range eval.Grades {
		if g.ID == "" {
			g.ID = uuid.New().String()
		}
		g.EvaluationID = eval.ID
	}
	for _, p := range eval.ImprovementPlans {
		if p.ID == "" {
			p.ID = uuid.New().String()
		}
		if p.Status == "" {
			p.Status = "BELUM_DITERAPKAN"
		}
		p.EvaluationID = eval.ID
		r.plans[p.ID] = p
	}
	now := time.Now()
	if prev, ok := r.evals[eval.CourseClassID]; ok && !prev.CreatedAt.IsZero() {
		eval.CreatedAt = prev.CreatedAt
	} else {
		eval.CreatedAt = now
	}
	eval.UpdatedAt = now
	r.evals[eval.CourseClassID] = eval
	return eval, nil
}

func (r *memoryEvaluationRepository) Delete(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	var targetClassID, targetEvalID string
	for classID, e := range r.evals {
		if e.ID == id || classID == id {
			targetClassID = classID
			targetEvalID = e.ID
			break
		}
	}
	if targetClassID == "" {
		return errors.New("evaluasi perkuliahan tidak ditemukan")
	}
	delete(r.evals, targetClassID)
	for planID, p := range r.plans {
		if p.EvaluationID == targetEvalID {
			delete(r.plans, planID)
		}
	}
	return nil
}

func (r *memoryEvaluationRepository) FindImprovementPlansByCourse(courseID string) ([]*model.CourseImprovementPlan, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var res []*model.CourseImprovementPlan
	for _, p := range r.plans {
		if courseID == "" || p.CourseID == courseID {
			res = append(res, p)
		}
	}
	return res, nil
}

func (r *memoryEvaluationRepository) UpdateImprovementPlan(planID, status, rpsID, catatan string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	p, ok := r.plans[planID]
	if !ok {
		return errors.New("rencana perbaikan tidak ditemukan")
	}
	p.Status = status
	p.StatusPenerapan = status
	p.AppliedInRpsID = rpsID
	p.CatatanPenerapan = catatan
	return nil
}

func (r *memoryEvaluationRepository) GetStudentFeedback(evaluationIDOrClassID string) (*model.CourseFeedbackSummary, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	// Try direct class ID first
	if fb, ok := r.feedbacks[evaluationIDOrClassID]; ok {
		return fb, nil
	}

	// Try find by evaluation ID
	for _, e := range r.evals {
		if e.ID == evaluationIDOrClassID {
			if fb, ok := r.feedbacks[e.CourseClassID]; ok {
				return fb, nil
			}
			if e.FeedbackSummary != nil {
				return e.FeedbackSummary, nil
			}
		}
	}

	// Belum ada hasil kuesioner: ringkasan kosong, bukan angka pengganti.
	return &model.CourseFeedbackSummary{CourseClassID: evaluationIDOrClassID}, nil
}

func (r *memoryEvaluationRepository) ReviewEvaluation(id string, reviewerID, catatanGKM, rekomendasi string, newPlans []*model.CourseImprovementPlan) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	var eval *model.CourseEvaluation
	for _, e := range r.evals {
		if e.ID == id {
			eval = e
			break
		}
	}
	if eval == nil {
		return errors.New("evaluasi tidak ditemukan")
	}

	now := time.Now()
	eval.Status = "DITINJAU"
	eval.CatatanGKM = catatanGKM
	eval.DitinjauOleh = reviewerID
	eval.DitinjauAt = &now
	eval.UpdatedAt = now

	for _, p := range newPlans {
		if p.ID == "" {
			p.ID = uuid.New().String()
		}
		p.EvaluationID = id
		if p.CourseID == "" {
			p.CourseID = eval.CourseID
		}
		p.Status = "BELUM_DITERAPKAN"
		eval.ImprovementPlans = append(eval.ImprovementPlans, p)
		r.plans[p.ID] = p
	}
	return nil
}

func (r *memoryEvaluationRepository) GetRecap() (*model.EvaluationRecap, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	list := make([]*model.CourseEvaluation, 0, len(r.evals))
	for _, e := range r.evals {
		list = append(list, e)
	}
	return computeEvaluationRecap(list), nil
}

// ============================================================
// Helper Functions
// ============================================================

func computeEvaluationRecap(evals []*model.CourseEvaluation) *model.EvaluationRecap {
	total := len(evals)
	recap := &model.EvaluationRecap{
		TotalEvaluasi:  total,
		TotalKelas:     total,
		RingkasanPerMK: []model.CourseEvaluationSummary{},
	}
	if total == 0 {
		return recap
	}

	var sumKepuasan, sumKelulusan, sumCPMK float64
	var cpmkCount, cpmkReached, ratedCount int
	submittedCount := 0

	for _, e := range evals {
		if e.IndeksKepuasanMhs > 0 {
			sumKepuasan += e.IndeksKepuasanMhs
			ratedCount++
		}
		if e.IsSubmitted {
			submittedCount++
			sumKelulusan += e.PersentaseKelulusan
		}
		var classCPMKSum float64
		for _, c := range e.CPMKList {
			sumCPMK += c.RealisasiKetercapaian
			classCPMKSum += c.RealisasiKetercapaian
			cpmkCount++
			if c.RealisasiKetercapaian >= c.TargetKetercapaian {
				cpmkReached++
			}
		}
		var classCPMKAvg float64
		if len(e.CPMKList) > 0 {
			classCPMKAvg = classCPMKSum / float64(len(e.CPMKList))
		}
		recap.RingkasanPerMK = append(recap.RingkasanPerMK, model.CourseEvaluationSummary{
			CourseClassID:       e.CourseClassID,
			StatusPengisian:     e.Status,
			RataRataCPMK:        classCPMKAvg,
			PersentaseKelulusan: e.PersentaseKelulusan,
			IndeksKepuasanMhs:   e.IndeksKepuasanMhs,
		})
	}

	if cpmkCount > 0 {
		recap.RataRataCPMK = sumCPMK / float64(cpmkCount)
		recap.PersentaseCpmkTercapai = float64(cpmkReached) / float64(cpmkCount) * 100
	}
	recap.SudahMengisi = submittedCount
	recap.BelumMengisi = total - submittedCount
	if ratedCount > 0 {
		recap.RataRataKepuasan = sumKepuasan / float64(ratedCount)
		recap.RataRataKepuasanMhs = recap.RataRataKepuasan
	}
	if submittedCount > 0 {
		// Draf belum punya nilai final, jadi tidak ikut menurunkan rata-rata.
		recap.RataRataKelulusan = sumKelulusan / float64(submittedCount)
	}
	recap.PersentaseSubmitted = (float64(submittedCount) / float64(total)) * 100
	return recap
}
