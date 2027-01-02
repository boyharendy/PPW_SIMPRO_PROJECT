package repository

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/parallel"
)

type RpsRepository interface {
	AssignedReview(id, user string) bool
	FindAll(courseID string, status string) ([]*model.RpsSubmission, error)
	FindByID(id string) (*model.RpsSubmission, error)
	Create(sub *model.RpsSubmission) (*model.RpsSubmission, error)
	Update(id string, sub *model.RpsSubmission) (*model.RpsSubmission, error)
	Delete(id string) error
	UpdateStatus(id string, status model.RpsStatus) error
	Ratify(id string, by model.RpsRatification) error
	FindReview(id string) (*model.RpsReview, error)
	AddReview(review *model.RpsReview) error
	GetRecap() (*model.RpsRecap, error)

	AssignReviewers(id string, reviewerIDs []string, tenggat string) error
	UpdateReviewItems(reviewID string, items []*model.RpsReviewItem) error
	CompleteReview(reviewID string, rekomendasi, komentar string) error
	// CancelReview membatalkan penugasan yang belum diselesaikan reviewer.
	CancelReview(reviewID string) error
	// EndReview memindahkan status RPS hanya bila masih direview.
	EndReview(id string, status model.RpsStatus) error
	UpdateImprovementPlans(submissionID string, plans []*model.CourseImprovementPlan) error
}

// ============================================================
// Supabase Implementation
// ============================================================

var errReviewNotPending = errors.New("reviewer ini sudah selesai menilai atau penugasannya sudah dibatalkan")

// rpsItemUnrated menandai komponen checklist yang belum dinilai reviewer.
const rpsItemUnrated = "BELUM_DINILAI"

type supabaseRpsRepository struct {
	client database.Store
}

func NewSupabaseRpsRepository(client database.Store) RpsRepository {
	return &supabaseRpsRepository{client: client}
}

func (r *supabaseRpsRepository) FindAll(courseID string, status string) ([]*model.RpsSubmission, error) {
	params := map[string]string{
		"order": "created_at.desc",
	}
	if courseID != "" {
		params["course_id"] = fmt.Sprintf("eq.%s", courseID)
	}
	if status != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}

	var subs []*model.RpsSubmission
	err := r.client.Select("rps_submissions", params, &subs)
	if err != nil {
		return nil, fmt.Errorf("gagal query rps_submissions: %w", err)
	}
	if len(subs) == 0 {
		return subs, nil
	}
	ids := make([]string, len(subs))
	byID := make(map[string]*model.RpsSubmission, len(subs))
	for i, s := range subs {
		ids[i] = s.ID
		byID[s.ID] = s
	}
	var (
		versions []*model.RpsVersion
		reviews  []*model.RpsReview
		errV     error
		errR     error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			versions, errV = loadRelated[model.RpsVersion](r.client, "rps_versions", "rps_submission_id", "nomor_versi.asc", ids)
		},
		func() {
			reviews, errR = loadRelated[model.RpsReview](r.client, "rps_reviews", "rps_submission_id", "created_at.asc", ids)
		},
	)
	if errV != nil {
		return nil, errV
	}
	if errR != nil {
		return nil, errR
	}
	for _, v := range versions {
		if s := byID[v.RpsSubmissionID]; s != nil {
			s.Versions = append(s.Versions, v)
		}
	}
	reviewIDs := make([]string, len(reviews))
	reviewByID := make(map[string]*model.RpsReview, len(reviews))
	for i, rev := range reviews {
		reviewIDs[i] = rev.ID
		reviewByID[rev.ID] = rev
		if s := byID[rev.RpsSubmissionID]; s != nil {
			s.Reviews = append(s.Reviews, rev)
		}
	}
	items, err := loadRelated[model.RpsReviewItem](r.client, "rps_review_items", "rps_review_id", "", reviewIDs)
	if err != nil {
		return nil, err
	}
	for _, item := range items {
		if rev := reviewByID[item.RpsReviewID]; rev != nil {
			rev.Items = append(rev.Items, item)
		}
	}
	for _, s := range subs {
		fillFromLatestVersion(s)
	}
	return subs, nil
}

// fillFromLatestVersion mengisi dokumen, nomor versi, dan reviewer yang di database
// tersimpan pada tabel versi dan review, bukan pada baris pengajuan.
func fillFromLatestVersion(s *model.RpsSubmission) {
	s.NomorVersi = 1
	if n := len(s.Versions); n > 0 {
		latest := s.Versions[n-1]
		s.NomorVersi = latest.NomorVersi
		s.DokumenURL = latest.DokumenURL
		s.CatatanPengaju = latest.CatatanRevisi
	}
	s.ReviewerIDs = nil
	for _, rev := range s.Reviews {
		if rev.Status != "DIBATALKAN" && !slices.Contains(s.ReviewerIDs, rev.ReviewerID) {
			s.ReviewerIDs = append(s.ReviewerIDs, rev.ReviewerID)
		}
	}
}

func (r *supabaseRpsRepository) FindByID(id string) (*model.RpsSubmission, error) {
	var (
		subs     []*model.RpsSubmission
		versions []*model.RpsVersion
		reviews  []*model.RpsReview
		plans    []*model.CourseImprovementPlan
		subErr   error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			subErr = r.client.Select("rps_submissions", map[string]string{
				"id":    fmt.Sprintf("eq.%s", id),
				"limit": "1",
			}, &subs)
		},
		func() {
			_ = r.client.Select("rps_versions", map[string]string{
				"rps_submission_id": fmt.Sprintf("eq.%s", id),
				"order":             "nomor_versi.asc",
			}, &versions)
		},
		func() {
			_ = r.client.Select("rps_reviews", map[string]string{
				"rps_submission_id": fmt.Sprintf("eq.%s", id),
				"order":             "created_at.asc",
			}, &reviews)
		},
		func() {
			_ = r.client.Select("course_improvement_plans", map[string]string{
				"applied_in_rps_id": fmt.Sprintf("eq.%s", id),
			}, &plans)
		},
	)
	if subErr != nil || len(subs) == 0 {
		return nil, errors.New("pengajuan RPS tidak ditemukan")
	}

	sub := subs[0]
	sub.Versions = versions
	if len(reviews) > 0 {
		reviewIDs := make([]string, len(reviews))
		reviewByID := make(map[string]*model.RpsReview, len(reviews))
		for i, rev := range reviews {
			reviewIDs[i] = rev.ID
			reviewByID[rev.ID] = rev
		}
		if items, err := loadRelated[model.RpsReviewItem](r.client, "rps_review_items", "rps_review_id", "", reviewIDs); err == nil {
			for _, item := range items {
				if rev := reviewByID[item.RpsReviewID]; rev != nil {
					rev.Items = append(rev.Items, item)
				}
			}
		}
	}
	sub.Reviews = reviews
	sub.ImprovementPlans = plans
	fillFromLatestVersion(sub)

	return sub, nil
}

func (r *supabaseRpsRepository) Create(sub *model.RpsSubmission) (*model.RpsSubmission, error) {
	if sub.ID == "" {
		sub.ID = uuid.New().String()
	}
	if sub.Status == "" {
		sub.Status = model.RpsStatusDraft
	}
	if sub.NomorVersi == 0 {
		sub.NomorVersi = 1
	}

	payload := map[string]interface{}{
		"id":                 sub.ID,
		"course_id":          sub.CourseID,
		"academic_period_id": sub.AcademicPeriodID,
		"status":             string(sub.Status),
		"versi_terbaru":      sub.NomorVersi,
		"dosen_penyusun_id":  sub.DosenPenyusunID,
	}
	if sub.TahunAkademik != "" {
		payload["tahun_akademik"] = sub.TahunAkademik
	}

	var inserted []*model.RpsSubmission
	err := r.client.Insert("rps_submissions", payload, &inserted)
	if err != nil {
		return nil, fmt.Errorf("gagal membuat pengajuan RPS: %w", err)
	}

	if sub.DokumenURL != "" {
		verPayload := map[string]interface{}{
			"rps_submission_id": sub.ID,
			"nomor_versi":       sub.NomorVersi,
			"dokumen_url":       sub.DokumenURL,
		}
		if sub.CatatanPengaju != "" {
			verPayload["catatan_revisi"] = sub.CatatanPengaju
		}
		if err := r.client.Insert("rps_versions", verPayload, nil); err != nil {
			return nil, fmt.Errorf("gagal menyimpan dokumen RPS: %w", err)
		}
	}

	sub.CreatedAt = time.Now()
	sub.UpdatedAt = time.Now()
	return sub, nil
}

func (r *supabaseRpsRepository) Update(id string, sub *model.RpsSubmission) (*model.RpsSubmission, error) {
	existing, err := r.FindByID(id)
	if err != nil {
		return nil, err
	}
	payload := map[string]interface{}{}
	if sub.CourseID != "" {
		payload["course_id"] = sub.CourseID
	}
	if sub.AcademicPeriodID != "" {
		payload["academic_period_id"] = sub.AcademicPeriodID
	}
	if sub.TahunAkademik != "" {
		payload["tahun_akademik"] = sub.TahunAkademik
	}
	if sub.Status != "" {
		payload["status"] = string(sub.Status)
	}
	if sub.DokumenURL != "" {
		nextVer := existing.NomorVersi
		if nextVer <= 0 {
			nextVer = 1
		}
		firstDocument := existing.DokumenURL == "" && len(existing.Versions) == 0
		if firstDocument {
			// Dokumen pertama untuk pengajuan yang dibuat tanpa berkas: tetap versi saat ini.
			payload["versi_terbaru"] = nextVer
			verPayload := map[string]interface{}{
				"rps_submission_id": id,
				"nomor_versi":       nextVer,
				"dokumen_url":       sub.DokumenURL,
			}
			if sub.CatatanPengaju != "" {
				verPayload["catatan_revisi"] = sub.CatatanPengaju
			}
			if err := r.client.Insert("rps_versions", verPayload, nil); err != nil {
				return nil, fmt.Errorf("gagal menyimpan versi dokumen RPS: %w", err)
			}
		} else if sub.DokumenURL != existing.DokumenURL {
			nextVer++
			payload["versi_terbaru"] = nextVer
			verPayload := map[string]interface{}{
				"rps_submission_id": id,
				"nomor_versi":       nextVer,
				"dokumen_url":       sub.DokumenURL,
			}
			if sub.CatatanPengaju != "" {
				verPayload["catatan_revisi"] = sub.CatatanPengaju
			}
			if err := r.client.Insert("rps_versions", verPayload, nil); err != nil {
				return nil, fmt.Errorf("gagal menyimpan versi dokumen RPS: %w", err)
			}
		} else if n := len(existing.Versions); sub.CatatanPengaju != "" && n > 0 {
			// Dokumennya sama: hanya catatan versi terakhir yang diperbarui.
			if err := r.client.Update("rps_versions", map[string]string{"id": "eq." + existing.Versions[n-1].ID},
				map[string]interface{}{"catatan_revisi": sub.CatatanPengaju}, nil); err != nil {
				return nil, fmt.Errorf("gagal menyimpan catatan RPS: %w", err)
			}
		}
	}
	if sub.CatatanPengesahan != "" {
		payload["catatan_pengesahan"] = sub.CatatanPengesahan
	}
	if sub.DisahkanOleh != "" {
		payload["disahkan_oleh"] = sub.DisahkanOleh
		now := time.Now()
		payload["disahkan_at"] = now
	}

	if len(payload) > 0 {
		err := r.client.Update("rps_submissions", map[string]string{
			"id": fmt.Sprintf("eq.%s", id),
		}, payload, nil)
		if err != nil {
			return nil, err
		}
	}
	return r.FindByID(id)
}

func (r *supabaseRpsRepository) Delete(id string) error {
	return r.client.Delete("rps_submissions", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	})
}

func (r *supabaseRpsRepository) UpdateStatus(id string, status model.RpsStatus) error {
	payload := map[string]interface{}{
		"status": string(status),
	}
	if status == model.RpsStatusDisahkanKaprodi {
		payload["disahkan_at"] = time.Now()
	}
	return r.client.Update("rps_submissions", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseRpsRepository) Ratify(id string, by model.RpsRatification) error {
	payload := map[string]interface{}{
		"status":      string(model.RpsStatusDisahkanKaprodi),
		"disahkan_at": time.Now(),
	}
	if by.OlehID != "" {
		payload["disahkan_oleh"] = by.OlehID
	}
	if by.Catatan != "" {
		payload["catatan_pengesahan"] = by.Catatan
	}
	return r.client.Update("rps_submissions", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseRpsRepository) FindReview(id string) (*model.RpsReview, error) {
	var reviews []*model.RpsReview
	if err := r.client.Select("rps_reviews", map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}, &reviews); err != nil || len(reviews) == 0 {
		return nil, errors.New("review tidak ditemukan")
	}
	if err := r.client.Select("rps_review_items", map[string]string{"rps_review_id": fmt.Sprintf("eq.%s", id)}, &reviews[0].Items); err != nil {
		return nil, err
	}
	return reviews[0], nil
}

func (r *supabaseRpsRepository) AssignReviewers(id string, reviewerIDs []string, tenggat string) error {
	sub, err := r.FindByID(id)
	if err != nil {
		return err
	}

	if slices.Contains(reviewerIDs, sub.DosenPenyusunID) {
		return errors.New("guard SPMI: dosen penyusun/pengampu tidak boleh ditugaskan sebagai reviewer")
	}
	if sub.Status == model.RpsStatusDiajukan {
		// Putaran baru: penugasan lama yang belum selesai tidak boleh menahan persetujuan.
		if err := r.cancelPendingReviews(sub.Reviews); err != nil {
			return err
		}
	}

	if len(reviewerIDs) > 0 {
		komponens := []string{
			model.RpsKomponenCplCpmk,
			model.RpsKomponenBahanKajian,
			model.RpsKomponenMetode,
			model.RpsKomponenPenilaian,
			model.RpsKomponenReferensi,
		}
		reviewRows := make([]map[string]interface{}, 0, len(reviewerIDs))
		itemRows := make([]map[string]interface{}, 0, len(reviewerIDs)*len(komponens))
		for _, revID := range reviewerIDs {
			newReviewID := uuid.NewString()
			reviewRows = append(reviewRows, map[string]interface{}{
				"id":                newReviewID,
				"rps_submission_id": id,
				"reviewer_id":       revID,
				"komentar":          "-",
				"rekomendasi":       "SEDANG_DIREVIEW",
				"tenggat_review":    tenggat,
			})
			for _, k := range komponens {
				itemRows = append(itemRows, map[string]interface{}{
					"rps_review_id": newReviewID,
					"komponen":      k,
					"hasil":         rpsItemUnrated,
				})
			}
		}
		if err := insertBatch(r.client, "rps_reviews", reviewRows); err != nil {
			if strings.Contains(err.Error(), "tenggat_review") {
				return errors.New("tenggat telaah RPS belum tersedia di database; jalankan migrasi terbaru")
			}
			return err
		}
		if err := insertBatch(r.client, "rps_review_items", itemRows); err != nil {
			return err
		}
	}

	primaryReviewer := ""
	if len(reviewerIDs) > 0 {
		primaryReviewer = reviewerIDs[0]
	}
	return r.client.Update("rps_submissions", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, map[string]interface{}{
		"status":          string(model.RpsStatusDireview),
		"gkm_reviewer_id": primaryReviewer,
	}, nil)
}

func (r *supabaseRpsRepository) AddReview(review *model.RpsReview) error {
	if review.ID == "" {
		review.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                review.ID,
		"rps_submission_id": review.RpsSubmissionID,
		"reviewer_id":       review.ReviewerID,
		"komentar":          review.Komentar,
		"rekomendasi":       review.Rekomendasi,
	}
	err := r.client.Insert("rps_reviews", payload, nil)
	if err != nil {
		return err
	}

	if len(review.Items) > 0 {
		itemRows := make([]map[string]interface{}, 0, len(review.Items))
		for _, item := range review.Items {
			if item.ID == "" {
				item.ID = uuid.New().String()
			}
			itemRows = append(itemRows, map[string]interface{}{
				"id":            item.ID,
				"rps_review_id": review.ID,
				"komponen":      item.Komponen,
				"hasil":         item.Hasil,
				"catatan":       item.Catatan,
			})
		}
		_ = insertBatch(r.client, "rps_review_items", itemRows)
	}

	// Update status pengajuan sesuai rekomendasi
	var newStatus model.RpsStatus
	if review.Rekomendasi == "DISETUJUI" || review.Rekomendasi == "DISETUJUI_GKM" {
		newStatus = model.RpsStatusDisetujuiGKM
	} else {
		newStatus = model.RpsStatusPerluRevisi
	}
	return r.UpdateStatus(review.RpsSubmissionID, newStatus)
}

func (r *supabaseRpsRepository) UpdateReviewItems(reviewID string, items []*model.RpsReviewItem) error {
	for _, it := range items {
		if it == nil {
			return errors.New("item review tidak valid")
		}
	}
	var (
		mu       sync.Mutex
		firstErr error
	)
	jobs := make([]func(), 0, len(items))
	for _, it := range items {
		it := it
		jobs = append(jobs, func() {
			if err := r.client.Update("rps_review_items", map[string]string{
				"rps_review_id": fmt.Sprintf("eq.%s", reviewID),
				"komponen":      fmt.Sprintf("eq.%s", it.Komponen),
			}, map[string]interface{}{
				"hasil":   it.Hasil,
				"catatan": it.Catatan,
			}, nil); err != nil {
				mu.Lock()
				if firstErr == nil {
					firstErr = err
				}
				mu.Unlock()
			}
		})
	}
	parallel.Run(database.ConcurrentReads(r.client), jobs...)
	return firstErr
}

func (r *supabaseRpsRepository) CompleteReview(reviewID string, rekomendasi, komentar string) error {
	var revs []*model.RpsReview
	err := r.client.Select("rps_reviews", map[string]string{
		"id":    fmt.Sprintf("eq.%s", reviewID),
		"limit": "1",
	}, &revs)
	if err != nil || len(revs) == 0 {
		return errors.New("review tidak ditemukan")
	}

	rev := revs[0]
	err = r.client.Update("rps_reviews", map[string]string{
		"id": fmt.Sprintf("eq.%s", reviewID),
	}, map[string]interface{}{
		"status":      model.RpsReviewSelesai,
		"rekomendasi": rekomendasi,
		"komentar":    komentar,
	}, nil)
	if err != nil {
		return err
	}

	var reviews []*model.RpsReview
	if err := r.client.Select("rps_reviews", map[string]string{
		"rps_submission_id": fmt.Sprintf("eq.%s", rev.RpsSubmissionID),
	}, &reviews); err != nil {
		return fmt.Errorf("gagal memeriksa review lain: %w", err)
	}
	if rekomendasi == "PERLU_REVISI" {
		if err := r.UpdateStatus(rev.RpsSubmissionID, model.RpsStatusPerluRevisi); err != nil {
			return err
		}
		return r.cancelPendingReviews(reviews)
	}
	if len(pendingRpsReviews(reviews)) > 0 {
		return nil
	}
	return r.EndReview(rev.RpsSubmissionID, model.RpsStatusDisetujuiGKM)
}

// EndReview tidak menimpa status yang sudah diubah reviewer lain pada saat bersamaan.
func (r *supabaseRpsRepository) EndReview(id string, status model.RpsStatus) error {
	err := r.client.Update("rps_submissions", map[string]string{
		"id":     fmt.Sprintf("eq.%s", id),
		"status": fmt.Sprintf("in.(%s,%s)", model.RpsStatusDireview, model.RpsStatusSedangDireview),
	}, map[string]interface{}{"status": string(status)}, nil)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

func (r *supabaseRpsRepository) CancelReview(reviewID string) error {
	err := r.client.Update("rps_reviews", map[string]string{
		"id":     fmt.Sprintf("eq.%s", reviewID),
		"status": "eq." + model.RpsReviewDitugaskan,
	}, map[string]interface{}{"status": model.RpsReviewDibatalkan}, nil)
	if errors.Is(err, pgx.ErrNoRows) {
		return errReviewNotPending
	}
	return err
}

func (r *supabaseRpsRepository) cancelPendingReviews(reviews []*model.RpsReview) error {
	for _, rev := range pendingRpsReviews(reviews) {
		if err := r.client.Update("rps_reviews", map[string]string{"id": "eq." + rev.ID},
			map[string]interface{}{"status": model.RpsReviewDibatalkan}, nil); err != nil {
			return fmt.Errorf("gagal membatalkan penugasan review: %w", err)
		}
	}
	return nil
}

func (r *supabaseRpsRepository) UpdateImprovementPlans(submissionID string, plans []*model.CourseImprovementPlan) error {
	sub, err := r.FindByID(submissionID)
	if err != nil {
		return err
	}
	for _, p := range plans {
		if !isUUID(p.ID) {
			return fmt.Errorf("rencana perbaikan %q tidak dikenal", p.ID)
		}
	}
	var (
		mu       sync.Mutex
		firstErr error
	)
	jobs := make([]func(), 0, len(plans))
	for _, p := range plans {
		p := p
		jobs = append(jobs, func() {
			// Hanya rencana untuk mata kuliah yang sama dengan RPS ini yang boleh ditandai.
			if err := r.client.Update("course_improvement_plans", map[string]string{
				"id":        fmt.Sprintf("eq.%s", p.ID),
				"course_id": fmt.Sprintf("eq.%s", sub.CourseID),
			}, map[string]interface{}{
				"status":            p.Status,
				"applied_in_rps_id": submissionID,
				"catatan_penerapan": p.CatatanPenerapan,
			}, nil); err != nil {
				mu.Lock()
				if firstErr == nil {
					firstErr = fmt.Errorf("gagal memperbarui rencana perbaikan: %w", err)
				}
				mu.Unlock()
			}
		})
	}
	parallel.Run(database.ConcurrentReads(r.client), jobs...)
	return firstErr
}

func (r *supabaseRpsRepository) GetRecap() (*model.RpsRecap, error) {
	subs, err := r.FindAll("", "")
	if err != nil {
		return nil, err
	}
	return computeRpsRecap(subs), nil
}

// ============================================================
// In-Memory Implementation
// ============================================================

type memoryRpsRepository struct {
	mu       sync.RWMutex
	subs     map[string]*model.RpsSubmission
	versions map[string][]*model.RpsVersion
	reviews  map[string][]*model.RpsReview
	plans    map[string][]*model.CourseImprovementPlan
}

func NewMemoryRpsRepository() RpsRepository {
	repo := &memoryRpsRepository{
		subs:     make(map[string]*model.RpsSubmission),
		versions: make(map[string][]*model.RpsVersion),
		reviews:  make(map[string][]*model.RpsReview),
		plans:    make(map[string][]*model.CourseImprovementPlan),
	}
	return repo
}

func (r *memoryRpsRepository) FindAll(courseID string, status string) ([]*model.RpsSubmission, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	res := make([]*model.RpsSubmission, 0, len(r.subs))
	for _, s := range r.subs {
		if courseID != "" && s.CourseID != courseID {
			continue
		}
		if status != "" && string(s.Status) != status {
			continue
		}
		res = append(res, s)
	}
	return res, nil
}

func (r *memoryRpsRepository) FindByID(id string) (*model.RpsSubmission, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	s, ok := r.subs[id]
	if !ok {
		return nil, errors.New("pengajuan RPS tidak ditemukan")
	}
	s.Reviews = r.reviews[id]
	s.ImprovementPlans = r.plans[id]
	return s, nil
}

func (r *memoryRpsRepository) Create(sub *model.RpsSubmission) (*model.RpsSubmission, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sub.ID == "" {
		sub.ID = uuid.New().String()
	}
	if sub.Status == "" {
		sub.Status = model.RpsStatusDraft
	}
	if sub.NomorVersi == 0 {
		sub.NomorVersi = 1
	}
	now := time.Now()
	sub.CreatedAt = now
	sub.UpdatedAt = now
	if len(sub.Versions) == 0 && sub.DokumenURL != "" {
		sub.Versions = []*model.RpsVersion{
			{
				ID:              uuid.New().String(),
				RpsSubmissionID: sub.ID,
				NomorVersi:      sub.NomorVersi,
				DokumenURL:      sub.DokumenURL,
				CatatanRevisi:   sub.CatatanPengaju,
				CreatedAt:       now,
			},
		}
	}
	r.subs[sub.ID] = sub
	return sub, nil
}

func (r *memoryRpsRepository) Update(id string, sub *model.RpsSubmission) (*model.RpsSubmission, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.subs[id]
	if !ok {
		return nil, errors.New("pengajuan RPS tidak ditemukan")
	}
	if sub.CourseID != "" {
		existing.CourseID = sub.CourseID
	}
	if sub.CourseName != "" {
		existing.CourseName = sub.CourseName
	}
	if sub.AcademicPeriodID != "" {
		existing.AcademicPeriodID = sub.AcademicPeriodID
	}
	if sub.TahunAkademik != "" {
		existing.TahunAkademik = sub.TahunAkademik
	}
	if sub.CatatanPengaju != "" {
		existing.CatatanPengaju = sub.CatatanPengaju
	}
	if sub.DokumenURL != "" {
		urlChanged := sub.DokumenURL != existing.DokumenURL
		existing.DokumenURL = sub.DokumenURL
		if len(existing.Versions) == 0 {
			// Dokumen pertama: tetap memakai nomor versi saat ini (umumnya 1).
			if existing.NomorVersi <= 0 {
				existing.NomorVersi = 1
			}
			existing.Versions = append(existing.Versions, &model.RpsVersion{
				ID:              uuid.New().String(),
				RpsSubmissionID: id,
				NomorVersi:      existing.NomorVersi,
				DokumenURL:      sub.DokumenURL,
				CatatanRevisi:   sub.CatatanPengaju,
				CreatedAt:       time.Now(),
			})
		} else if urlChanged {
			existing.NomorVersi++
			existing.Versions = append(existing.Versions, &model.RpsVersion{
				ID:              uuid.New().String(),
				RpsSubmissionID: id,
				NomorVersi:      existing.NomorVersi,
				DokumenURL:      sub.DokumenURL,
				CatatanRevisi:   sub.CatatanPengaju,
				CreatedAt:       time.Now(),
			})
		} else if sub.CatatanPengaju != "" && len(existing.Versions) > 0 {
			existing.Versions[len(existing.Versions)-1].CatatanRevisi = sub.CatatanPengaju
		}
	}
	if sub.CatatanPengesahan != "" {
		existing.CatatanPengesahan = sub.CatatanPengesahan
	}
	existing.UpdatedAt = time.Now()
	return existing, nil
}

func (r *memoryRpsRepository) Delete(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.subs, id)
	return nil
}

func (r *memoryRpsRepository) UpdateStatus(id string, status model.RpsStatus) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.subs[id]
	if !ok {
		return errors.New("pengajuan RPS tidak ditemukan")
	}
	s.Status = status
	if status == model.RpsStatusDisahkanKaprodi {
		now := time.Now()
		s.DisahkanAt = &now
	}
	s.UpdatedAt = time.Now()
	return nil
}

func (r *memoryRpsRepository) Ratify(id string, by model.RpsRatification) error {
	if err := r.UpdateStatus(id, model.RpsStatusDisahkanKaprodi); err != nil {
		return err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.subs[id].DisahkanOleh = by.OlehID
	if by.Catatan != "" {
		r.subs[id].CatatanPengesahan = by.Catatan
	}
	return nil
}

func (r *memoryRpsRepository) FindReview(id string) (*model.RpsReview, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, reviews := range r.reviews {
		for _, review := range reviews {
			if review.ID == id {
				return review, nil
			}
		}
	}
	return nil, errors.New("review tidak ditemukan")
}

func (r *memoryRpsRepository) AssignReviewers(id string, reviewerIDs []string, tenggat string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.subs[id]
	if !ok {
		return errors.New("pengajuan RPS tidak ditemukan")
	}

	if slices.Contains(reviewerIDs, s.DosenPenyusunID) {
		return errors.New("guard SPMI: dosen penyusun/pengampu tidak boleh ditugaskan sebagai reviewer")
	}
	if s.Status == model.RpsStatusDiajukan {
		for _, rev := range pendingRpsReviews(r.reviews[id]) {
			rev.Status = model.RpsReviewDibatalkan
		}
	}
	for _, revID := range reviewerIDs {
		rev := &model.RpsReview{
			ID:              uuid.New().String(),
			RpsSubmissionID: id,
			ReviewerID:      revID,
			Status:          "DITUGASKAN",
			Komentar:        "-",
			Rekomendasi:     "SEDANG_DIREVIEW",
			TenggatReview:   tenggat,
			Items: []*model.RpsReviewItem{
				{ID: uuid.New().String(), Komponen: model.RpsKomponenCplCpmk, Hasil: rpsItemUnrated},
				{ID: uuid.New().String(), Komponen: model.RpsKomponenBahanKajian, Hasil: rpsItemUnrated},
				{ID: uuid.New().String(), Komponen: model.RpsKomponenMetode, Hasil: rpsItemUnrated},
				{ID: uuid.New().String(), Komponen: model.RpsKomponenPenilaian, Hasil: rpsItemUnrated},
				{ID: uuid.New().String(), Komponen: model.RpsKomponenReferensi, Hasil: rpsItemUnrated},
			},
			CreatedAt: time.Now(),
		}
		r.reviews[id] = append(r.reviews[id], rev)
	}

	s.Status = model.RpsStatusDireview
	s.ReviewerIDs = reviewerIDs
	if len(reviewerIDs) > 0 {
		s.GkmReviewerID = reviewerIDs[0]
	}
	s.UpdatedAt = time.Now()
	return nil
}

func (r *memoryRpsRepository) AddReview(review *model.RpsReview) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if review.ID == "" {
		review.ID = uuid.New().String()
	}
	review.CreatedAt = time.Now()
	r.reviews[review.RpsSubmissionID] = append(r.reviews[review.RpsSubmissionID], review)

	s, ok := r.subs[review.RpsSubmissionID]
	if ok {
		if review.Rekomendasi == "DISETUJUI" || review.Rekomendasi == "DISETUJUI_GKM" {
			s.Status = model.RpsStatusDisetujuiGKM
		} else {
			s.Status = model.RpsStatusPerluRevisi
		}
		s.UpdatedAt = time.Now()
	}
	return nil
}

func (r *memoryRpsRepository) UpdateReviewItems(reviewID string, items []*model.RpsReviewItem) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, revList := range r.reviews {
		for _, rev := range revList {
			if rev.ID == reviewID {
				rev.Items = items
				return nil
			}
		}
	}
	return errors.New("review tidak ditemukan")
}

func (r *memoryRpsRepository) CompleteReview(reviewID string, rekomendasi, komentar string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for subID, revList := range r.reviews {
		for _, rev := range revList {
			if rev.ID == reviewID {
				rev.Status = model.RpsReviewSelesai
				rev.Rekomendasi = rekomendasi
				rev.Komentar = komentar

				s, ok := r.subs[subID]
				if !ok {
					return nil
				}
				pending := pendingRpsReviews(revList)
				if rekomendasi == "PERLU_REVISI" {
					s.Status = model.RpsStatusPerluRevisi
					for _, other := range pending {
						other.Status = model.RpsReviewDibatalkan
					}
				} else if len(pending) == 0 {
					s.Status = model.RpsStatusDisetujuiGKM
				}
				s.UpdatedAt = time.Now()
				return nil
			}
		}
	}
	return errors.New("review tidak ditemukan")
}

func (r *memoryRpsRepository) CancelReview(reviewID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, revList := range r.reviews {
		for _, rev := range revList {
			if rev.ID == reviewID && rev.Status == model.RpsReviewDitugaskan {
				rev.Status = model.RpsReviewDibatalkan
				return nil
			}
		}
	}
	return errReviewNotPending
}

func (r *memoryRpsRepository) EndReview(id string, status model.RpsStatus) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	s, ok := r.subs[id]
	if ok && (s.Status == model.RpsStatusDireview || s.Status == model.RpsStatusSedangDireview) {
		s.Status = status
		s.UpdatedAt = time.Now()
	}
	return nil
}

func (r *memoryRpsRepository) UpdateImprovementPlans(submissionID string, plans []*model.CourseImprovementPlan) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.plans[submissionID] = plans
	return nil
}

func (r *memoryRpsRepository) GetRecap() (*model.RpsRecap, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	list := make([]*model.RpsSubmission, 0, len(r.subs))
	for _, s := range r.subs {
		list = append(list, s)
	}
	return computeRpsRecap(list), nil
}

// ============================================================
// Helper Functions
// ============================================================

// pendingRpsReviews mengembalikan penugasan yang belum diselesaikan reviewer. RPS baru disetujui
// setelah daftar ini kosong; satu permintaan revisi langsung mengakhiri putaran review.
func pendingRpsReviews(reviews []*model.RpsReview) []*model.RpsReview {
	var pending []*model.RpsReview
	for _, rev := range reviews {
		if rev.Status == model.RpsReviewDitugaskan {
			pending = append(pending, rev)
		}
	}
	return pending
}

func computeRpsRecap(subs []*model.RpsSubmission) *model.RpsRecap {
	recap := &model.RpsRecap{
		TotalPengajuan:   len(subs),
		StatusDistribusi: make(map[string]int),
	}

	courses := map[string]bool{}
	for _, s := range subs {
		courses[s.CourseID] = true
		if s.Status == model.RpsStatusDisahkanKaprodi || s.Status == model.RpsStatusDisetujuiGKM || s.Status == model.RpsStatusDisetujui {
			recap.TotalDisetujui++
		}
		if s.Status == model.RpsStatusDraft || s.Status == model.RpsStatusDraf {
			recap.BelumMengumpulkan++
		}
		if s.Status == model.RpsStatusRevisi || s.Status == model.RpsStatusPerluRevisi {
			recap.BelumSelesaiRevisi++
		}
		recap.StatusDistribusi[string(s.Status)]++
	}

	recap.TotalMataKuliah = len(courses)
	if recap.TotalPengajuan > 0 {
		recap.PersentaseKepatuhan = (float64(recap.TotalDisetujui) / float64(recap.TotalPengajuan)) * 100
	}
	return recap
}

func (r *supabaseRpsRepository) AssignedReview(id, user string) bool {
	var rows []model.RpsReview
	err := r.client.Select("rps_reviews", map[string]string{"id": "eq." + id, "reviewer_id": "eq." + user}, &rows)
	return err == nil && len(rows) == 1 && rows[0].Status == "DITUGASKAN"
}
func (r *memoryRpsRepository) AssignedReview(id, user string) bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, reviews := range r.reviews {
		for _, row := range reviews {
			if row.ID == id {
				return row.ReviewerID == user && row.Status == "DITUGASKAN"
			}
		}
	}
	return false
}
