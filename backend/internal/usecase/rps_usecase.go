package usecase

import (
	"errors"
	"slices"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type RpsUsecase interface {
	AssignedReview(id, user string) bool
	GetSubmissions(courseID, status string) ([]*model.RpsSubmission, error)
	GetSubmissionByID(id string) (*model.RpsSubmission, error)
	CreateSubmission(userID string, sub *model.RpsSubmission) (*model.RpsSubmission, error)
	UpdateSubmission(id string, sub *model.RpsSubmission) (*model.RpsSubmission, error)
	SubmitForReview(id string) error
	AssignReviewer(id string, reviewerID string) error
	ReviewSubmission(id string, reviewerID string, komentar, rekomendasi string) error
	ReviewSubmissionWithChecklist(id string, reviewerID string, komentar, rekomendasi string, items []*model.RpsReviewItem) error
	RatifySubmission(id string, ratification ...model.RpsRatification) error
	GetRecap() (*model.RpsRecap, error)

	// AssignReviewers menetapkan reviewer beserta tenggat telaah (YYYY-MM-DD, opsional).
	AssignReviewers(id string, reviewerIDs []string, tenggat ...string) error
	UpdateReviewItems(reviewID string, items []*model.RpsReviewItem) error
	CompleteReview(reviewID string, rekomendasi, komentar string) error
	// CancelReviewer membatalkan penugasan reviewer dan mengembalikan status RPS sesudahnya.
	CancelReviewer(reviewID, actorID string) (model.RpsStatus, error)
	UpdateImprovementPlans(submissionID string, plans []*model.CourseImprovementPlan) error
}

type rpsUsecase struct {
	repo     repository.RpsRepository
	evalRepo repository.EvaluationRepository
	refs     repository.ReferenceRepository
}

// NewCheckedRpsUsecase juga memeriksa mata kuliah, periode, dan reviewer terhadap data referensi.
func NewCheckedRpsUsecase(repo repository.RpsRepository, evalRepo repository.EvaluationRepository, refs repository.ReferenceRepository) RpsUsecase {
	return &rpsUsecase{repo: repo, evalRepo: evalRepo, refs: refs}
}

func NewRpsUsecase(repo repository.RpsRepository, evalRepo ...repository.EvaluationRepository) RpsUsecase {
	var ev repository.EvaluationRepository
	if len(evalRepo) > 0 {
		ev = evalRepo[0]
	}
	return &rpsUsecase{repo: repo, evalRepo: ev}
}

func (u *rpsUsecase) GetSubmissions(courseID, status string) ([]*model.RpsSubmission, error) {
	subs, err := u.repo.FindAll(courseID, status)
	if err != nil {
		return nil, err
	}
	periods := u.periodsByID()
	out := make([]*model.RpsSubmission, 0, len(subs))
	for _, s := range subs {
		out = append(out, withPeriod(s, periods))
	}
	return out, nil
}

func (u *rpsUsecase) periodsByID() map[string]*model.AcademicPeriod {
	index := map[string]*model.AcademicPeriod{}
	if u.refs == nil {
		return index
	}
	periods, err := u.refs.GetAcademicPeriods()
	if err != nil {
		return index
	}
	for _, p := range periods {
		index[p.ID] = p
	}
	return index
}

// withPeriod melengkapi salinan RPS dengan tahun dan semester periode yang dipilih saat pengajuan;
// yang tersimpan pada RPS hanya ID periodenya.
func withPeriod(sub *model.RpsSubmission, periods map[string]*model.AcademicPeriod) *model.RpsSubmission {
	out := *sub
	if p := periods[sub.AcademicPeriodID]; p != nil {
		out.TahunAkademik, out.Semester = p.TahunAkademik, p.Semester
	}
	return &out
}

func (u *rpsUsecase) GetSubmissionByID(id string) (*model.RpsSubmission, error) {
	sub, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	out := withPeriod(sub, u.periodsByID())
	out.ImprovementPlans = u.carriedPlans(sub)
	return out, nil
}

// carriedPlans menggabungkan rencana perbaikan yang sudah ditandai pada RPS ini dengan rencana dari
// evaluasi perkuliahan sebelumnya yang belum diterapkan, agar terlihat selama proses review.
func (u *rpsUsecase) carriedPlans(sub *model.RpsSubmission) []*model.CourseImprovementPlan {
	plans := slices.Clone(sub.ImprovementPlans)
	if u.evalRepo == nil {
		return plans
	}
	source, err := u.evalRepo.FindImprovementPlansByCourse(sub.CourseID)
	if err != nil {
		return plans
	}
	for _, p := range source {
		if i := slices.IndexFunc(plans, func(known *model.CourseImprovementPlan) bool { return known.ID == p.ID }); i >= 0 {
			plans[i] = p
			continue
		}
		fromEarlierClass := !p.CreatedAt.After(sub.CreatedAt)
		if p.AppliedInRpsID == sub.ID || (p.Status != "SUDAH_DITERAPKAN" && fromEarlierClass) {
			plans = append(plans, p)
		}
	}
	return plans
}

func (u *rpsUsecase) checkReference(courseID, periodID, exceptID string) error {
	if u.refs == nil {
		return nil
	}
	courses, err := u.refs.GetCourses()
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(courses, func(c *model.Course) bool { return c.ID == courseID }) {
		return errors.New("mata kuliah tidak ditemukan")
	}
	periods, err := u.refs.GetAcademicPeriods()
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(periods, func(p *model.AcademicPeriod) bool { return p.ID == periodID }) {
		return errors.New("periode akademik tidak ditemukan")
	}
	same, err := u.repo.FindAll(courseID, "")
	if err != nil {
		return err
	}
	for _, s := range same {
		if s.AcademicPeriodID == periodID && s.ID != exceptID {
			return errors.New("RPS mata kuliah ini sudah diajukan untuk periode yang sama")
		}
	}
	return nil
}

func (u *rpsUsecase) CreateSubmission(userID string, sub *model.RpsSubmission) (*model.RpsSubmission, error) {
	if sub.CourseID == "" || sub.AcademicPeriodID == "" {
		return nil, errors.New("course_id dan academic_period_id wajib diisi")
	}
	if err := u.checkReference(sub.CourseID, sub.AcademicPeriodID, ""); err != nil {
		return nil, err
	}
	sub.DosenPenyusunID = userID
	sub.Status = model.RpsStatusDraft

	// Auto-Forwarding: Ambil rencana perbaikan semester sebelumnya untuk mata kuliah ini
	if u.evalRepo != nil && len(sub.ImprovementPlans) == 0 {
		plans, err := u.evalRepo.FindImprovementPlansByCourse(sub.CourseID)
		if err == nil && len(plans) > 0 {
			for _, p := range plans {
				if p.Status != "SUDAH_DITERAPKAN" {
					sub.ImprovementPlans = append(sub.ImprovementPlans, p)
				}
			}
		}
	}

	return u.repo.Create(sub)
}

func (u *rpsUsecase) UpdateSubmission(id string, sub *model.RpsSubmission) (*model.RpsSubmission, error) {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if !existing.Editable() {
		return nil, errors.New("pengajuan RPS hanya dapat diedit saat status Draf, Diajukan, atau Perlu Revisi")
	}
	if sub.CourseID != "" || sub.AcademicPeriodID != "" {
		courseID, periodID := sub.CourseID, sub.AcademicPeriodID
		if courseID == "" {
			courseID = existing.CourseID
		}
		if periodID == "" {
			periodID = existing.AcademicPeriodID
		}
		if err := u.checkReference(courseID, periodID, id); err != nil {
			return nil, err
		}
	}
	// Jaga integritas alur status & pengesahan: endpoint edit tidak boleh menimpa status/pengesahan.
	sub.Status = ""
	sub.DisahkanOleh = ""
	sub.DisahkanAt = nil
	sub.ReviewerIDs = nil
	sub.GkmReviewerID = ""
	sub.DosenPenyusunID = ""
	return u.repo.Update(id, sub)
}

func (u *rpsUsecase) SubmitForReview(id string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if existing.Status != model.RpsStatusDraft && existing.Status != model.RpsStatusRevisi && existing.Status != model.RpsStatusPerluRevisi {
		return errors.New("hanya pengajuan berstatus DRAFT atau REVISI yang dapat diajukan")
	}
	if existing.DokumenURL == "" && len(existing.Versions) == 0 {
		return errors.New("unggah dokumen RPS terlebih dahulu sebelum diajukan untuk direview")
	}
	if existing.Status != model.RpsStatusDraft && !revisedSinceReview(existing) {
		return errors.New("unggah versi baru hasil perbaikan sebelum mengajukan RPS kembali")
	}
	return u.repo.UpdateStatus(id, model.RpsStatusDiajukan)
}

// revisedSinceReview memastikan reviewer tidak menerima berkas yang sama persis. Dokumen berupa
// tautan tidak diperiksa karena isinya dapat diperbaiki tanpa mengganti alamatnya.
func revisedSinceReview(sub *model.RpsSubmission) bool {
	if len(sub.Versions) == 0 || len(sub.Reviews) == 0 || !strings.HasPrefix(sub.DokumenURL, "attachment:") {
		return true
	}
	latest := sub.Versions[0].CreatedAt
	for _, v := range sub.Versions {
		if v.CreatedAt.After(latest) {
			latest = v.CreatedAt
		}
	}
	for _, r := range sub.Reviews {
		if r.Status != "DIBATALKAN" && !latest.After(r.CreatedAt) {
			return false
		}
	}
	return true
}

func (u *rpsUsecase) AssignReviewer(id string, reviewerID string) error {
	return u.AssignReviewers(id, []string{reviewerID})
}

// rpsReviewDays adalah tenggat telaah bila Kaprodi/GKM tidak memilih tanggal.
const rpsReviewDays = 7

func (u *rpsUsecase) AssignReviewers(id string, reviewerIDs []string, tenggat ...string) error {
	if len(reviewerIDs) == 0 {
		return errors.New("minimal satu reviewer_id wajib ditentukan")
	}
	deadline := time.Now().AddDate(0, 0, rpsReviewDays).Format("2006-01-02")
	if len(tenggat) > 0 && tenggat[0] != "" {
		deadline = tenggat[0]
		if _, err := time.Parse("2006-01-02", deadline); err != nil {
			return errors.New("tenggat telaah tidak valid")
		}
		if deadline < time.Now().Format("2006-01-02") {
			return errors.New("tenggat telaah tidak boleh sudah lewat")
		}
	}
	sub, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	switch sub.Status {
	case model.RpsStatusDiajukan, model.RpsStatusDireview, model.RpsStatusSedangDireview:
	default:
		return errors.New("reviewer hanya dapat ditetapkan untuk RPS yang sudah diajukan dan belum selesai ditelaah")
	}
	var lecturers []model.Lecturer
	if u.refs != nil {
		if lecturers, err = u.refs.Lecturers(); err != nil {
			return err
		}
	}
	seen := map[string]bool{}
	for _, reviewerID := range reviewerIDs {
		if seen[reviewerID] {
			return errors.New("reviewer yang sama tidak dapat dipilih dua kali")
		}
		seen[reviewerID] = true
		if u.refs != nil && !slices.ContainsFunc(lecturers, func(l model.Lecturer) bool { return l.ID == reviewerID }) {
			return errors.New("reviewer harus dosen yang terdaftar")
		}
		for _, r := range sub.Reviews {
			if sub.Status != model.RpsStatusDiajukan && r.ReviewerID == reviewerID && r.Status == "DITUGASKAN" {
				return errors.New("dosen ini sudah ditugaskan sebagai reviewer")
			}
		}
	}
	return u.repo.AssignReviewers(id, reviewerIDs, deadline)
}

func (u *rpsUsecase) ReviewSubmission(id string, reviewerID string, komentar, rekomendasi string) error {
	return u.ReviewSubmissionWithChecklist(id, reviewerID, komentar, rekomendasi, nil)
}

func (u *rpsUsecase) ReviewSubmissionWithChecklist(id string, reviewerID string, komentar, rekomendasi string, items []*model.RpsReviewItem) error {
	sub, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if sub.DosenPenyusunID == reviewerID {
		return errors.New("penyusun tidak dapat menilai RPS sendiri")
	}
	if err := underReview(sub); err != nil {
		return err
	}
	for _, review := range sub.Reviews {
		if review.ReviewerID != reviewerID || review.Status != "DITUGASKAN" {
			continue
		}
		if err = validRecommendation(rekomendasi); err != nil {
			return err
		}
		checklist := items
		if len(checklist) == 0 {
			checklist = review.Items
		}
		if err = completeChecklist(checklist, rekomendasi); err != nil {
			return err
		}
		if len(items) > 0 {
			if err = u.UpdateReviewItems(review.ID, items); err != nil {
				return err
			}
		}
		return u.repo.CompleteReview(review.ID, rekomendasi, komentar)
	}
	return errors.New("penugasan review aktif tidak ditemukan")
}

func (u *rpsUsecase) UpdateReviewItems(reviewID string, items []*model.RpsReviewItem) error {
	if len(items) == 0 {
		return errors.New("daftar item instrumen review SPMI tidak boleh kosong")
	}
	for _, it := range items {
		if it == nil || !slices.Contains(rpsChecklist, it.Komponen) {
			return errors.New("komponen checklist review tidak dikenal")
		}
		if it.Hasil == "" && it.Sesuai {
			it.Hasil = "SESUAI"
		}
		switch it.Hasil {
		case "SESUAI":
		case "PERLU_PERBAIKAN", "TIDAK_SESUAI":
			if strings.TrimSpace(it.Catatan) == "" {
				return errors.New("catatan wajib diisi untuk komponen yang belum sesuai")
			}
		default:
			return errors.New("hasil setiap komponen harus Sesuai, Perlu Perbaikan, atau Tidak Sesuai")
		}
	}
	return u.repo.UpdateReviewItems(reviewID, items)
}

var rpsChecklist = []string{
	model.RpsKomponenCplCpmk,
	model.RpsKomponenBahanKajian,
	model.RpsKomponenMetode,
	model.RpsKomponenPenilaian,
	model.RpsKomponenReferensi,
}

func underReview(sub *model.RpsSubmission) error {
	if sub.Status != model.RpsStatusDireview && sub.Status != model.RpsStatusSedangDireview {
		return errors.New("RPS ini tidak sedang dalam proses review")
	}
	return nil
}

func validRecommendation(rekomendasi string) error {
	if rekomendasi != "PERLU_REVISI" && rekomendasi != "DISETUJUI" && rekomendasi != "DISETUJUI_GKM" {
		return errors.New("rekomendasi review (DISETUJUI / PERLU_REVISI) wajib dipilih")
	}
	return nil
}

// completeChecklist memastikan kelima komponen dinilai reviewer dan sejalan dengan rekomendasinya.
func completeChecklist(items []*model.RpsReviewItem, rekomendasi string) error {
	result := map[string]string{}
	for _, it := range items {
		if it == nil {
			continue
		}
		hasil := it.Hasil
		if hasil == "" && it.Sesuai {
			hasil = "SESUAI"
		}
		result[it.Komponen] = hasil
	}
	for _, komponen := range rpsChecklist {
		switch result[komponen] {
		case "SESUAI":
		case "PERLU_PERBAIKAN", "TIDAK_SESUAI":
			if rekomendasi != "PERLU_REVISI" {
				return errors.New("RPS tidak dapat disetujui selama masih ada komponen yang belum sesuai")
			}
		default:
			return errors.New("nilai kelima komponen checklist sebelum menyelesaikan review")
		}
	}
	return nil
}

func (u *rpsUsecase) CompleteReview(reviewID string, rekomendasi, komentar string) error {
	if err := validRecommendation(rekomendasi); err != nil {
		return err
	}
	review, err := u.repo.FindReview(reviewID)
	if err != nil {
		return err
	}
	sub, err := u.repo.FindByID(review.RpsSubmissionID)
	if err != nil {
		return err
	}
	if err := underReview(sub); err != nil {
		return err
	}
	if err := completeChecklist(review.Items, rekomendasi); err != nil {
		return err
	}
	return u.repo.CompleteReview(reviewID, rekomendasi, komentar)
}

func (u *rpsUsecase) CancelReviewer(reviewID, actorID string) (model.RpsStatus, error) {
	review, err := u.repo.FindReview(reviewID)
	if err != nil {
		return "", err
	}
	sub, err := u.repo.FindByID(review.RpsSubmissionID)
	if err != nil {
		return "", err
	}
	if sub.Author(actorID) {
		return "", errors.New("penyusun tidak dapat membatalkan reviewer RPS sendiri")
	}
	if err := underReview(sub); err != nil {
		return "", err
	}
	if err := u.repo.CancelReview(reviewID); err != nil {
		return "", err
	}
	// Baca ulang: reviewer lain bisa saja baru menyelesaikan penilaiannya.
	if sub, err = u.repo.FindByID(sub.ID); err != nil {
		return "", err
	}
	if !slices.ContainsFunc(sub.Reviews, func(r *model.RpsReview) bool { return r.ID == reviewID }) {
		return "", errors.New("penugasan dibatalkan, tetapi status RPS belum dapat diperbarui; muat ulang halaman")
	}
	if slices.ContainsFunc(sub.Reviews, func(r *model.RpsReview) bool { return r.Status == model.RpsReviewDitugaskan }) {
		return sub.Status, nil
	}
	next := model.RpsStatusDiajukan
	if sub.ApprovedThisRound() {
		next = model.RpsStatusDisetujuiGKM
	}
	if err := u.repo.EndReview(sub.ID, next); err != nil {
		return "", err
	}
	return next, nil
}

// ErrInvalidPlanStatus: status penerapan rencana perbaikan di luar nilai yang dikenal.
var ErrInvalidPlanStatus = errors.New("status penerapan rencana perbaikan harus BELUM_DITERAPKAN, SEBAGIAN_DITERAPKAN, atau SUDAH_DITERAPKAN")

func (u *rpsUsecase) UpdateImprovementPlans(submissionID string, plans []*model.CourseImprovementPlan) error {
	if _, err := u.repo.FindByID(submissionID); err != nil {
		return err
	}
	for _, p := range plans {
		if p == nil || p.ID == "" {
			return errors.New("id rencana perbaikan wajib diisi")
		}
		// Klien lama mengirim status_penerapan saja; samakan ke kolom status.
		if p.Status == "" {
			p.Status = p.StatusPenerapan
		}
		switch p.Status {
		case "BELUM_DITERAPKAN", "SEBAGIAN_DITERAPKAN", "SUDAH_DITERAPKAN":
		default:
			return ErrInvalidPlanStatus
		}
	}
	if err := u.repo.UpdateImprovementPlans(submissionID, plans); err != nil {
		return err
	}
	// Catat pula pada evaluasi asalnya supaya status penerapan terlihat dari kedua sisi.
	if u.evalRepo != nil {
		for _, p := range plans {
			if err := u.evalRepo.UpdateImprovementPlan(p.ID, p.Status, submissionID, p.CatatanPenerapan); err != nil {
				return err
			}
		}
	}
	return nil
}

func (u *rpsUsecase) RatifySubmission(id string, ratification ...model.RpsRatification) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if existing.Status != model.RpsStatusDisetujuiGKM && existing.Status != model.RpsStatusDisetujui {
		return errors.New("RPS harus disetujui GKM terlebih dahulu sebelum disahkan Kaprodi")
	}
	var by model.RpsRatification
	if len(ratification) > 0 {
		by = ratification[0]
	}
	return u.repo.Ratify(id, by)
}

func (u *rpsUsecase) GetRecap() (*model.RpsRecap, error) {
	return u.repo.GetRecap()
}

func (u *rpsUsecase) AssignedReview(id, user string) bool { return u.repo.AssignedReview(id, user) }
