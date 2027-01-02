package usecase

import (
	"errors"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type EvaluationUsecase interface {
	GetEvaluations() ([]*model.CourseEvaluation, error)
	GetEvaluationByID(id string) (*model.CourseEvaluation, error)
	GetEvaluationByClass(classID string) (*model.CourseEvaluation, error)
	SaveEvaluation(eval *model.CourseEvaluation) (*model.CourseEvaluation, error)
	DeleteEvaluation(id string) error
	SubmitEvaluation(classID string) error
	CheckClassOwner(classID, userID string) error
	FilterByClassOwner(evals []*model.CourseEvaluation, userID string) []*model.CourseEvaluation
	GetImprovementPlansByCourse(courseID string) ([]*model.CourseImprovementPlan, error)
	UpdateImprovementPlan(planID, status, rpsID, catatan string) error
	GetRecap() (*model.EvaluationRecap, error)

	GetStudentFeedback(idOrClassID string) (*model.CourseFeedbackSummary, error)
	ReviewEvaluation(id string, reviewerID, catatanGKM, rekomendasi string, newPlans []*model.CourseImprovementPlan) error
}

type evaluationUsecase struct {
	repo repository.EvaluationRepository
	refs repository.ReferenceRepository
}

func NewEvaluationUsecase(repo repository.EvaluationRepository, refs ...repository.ReferenceRepository) EvaluationUsecase {
	u := &evaluationUsecase{repo: repo}
	if len(refs) > 0 {
		u.refs = refs[0]
	}
	return u
}

// ErrNotClassLecturer: evaluasi kelas hanya untuk dosen pengampunya (akses hingga tingkat baris data).
var ErrNotClassLecturer = errors.New("evaluasi ini milik kelas yang diampu dosen lain")

// FilterByClassOwner menyaring daftar evaluasi untuk dosen pengampu dengan satu query course_classes
// (menghindari N+1 query per evaluasi).
func (u *evaluationUsecase) FilterByClassOwner(evals []*model.CourseEvaluation, userID string) []*model.CourseEvaluation {
	if len(evals) == 0 {
		return evals
	}
	ownerByClass := map[string]string{}
	classExists := map[string]bool{}
	if u.refs != nil {
		if classes, err := u.refs.GetCourseClasses(); err == nil {
			for _, cls := range classes {
				classExists[cls.ID] = true
				ownerByClass[cls.ID] = cls.DosenPengampuID
			}
		}
	}
	mine := make([]*model.CourseEvaluation, 0, len(evals))
	for _, e := range evals {
		if u.refs != nil {
			if !classExists[e.CourseClassID] {
				continue
			}
			if owner := ownerByClass[e.CourseClassID]; owner != "" {
				if strings.EqualFold(owner, userID) {
					mine = append(mine, e)
				}
				continue
			}
		}
		if e.DiisiOleh == "" || strings.EqualFold(e.DiisiOleh, userID) {
			mine = append(mine, e)
		}
	}
	return mine
}

// CheckClassOwner memastikan userID adalah pengampu kelas. Bila kelas tidak punya data pengampu,
// pengisi evaluasi yang sudah tersimpan menjadi acuannya.
func (u *evaluationUsecase) CheckClassOwner(classID, userID string) error {
	if u.refs != nil {
		class, err := u.refs.GetCourseClassByID(classID)
		if err != nil {
			return errors.New("kelas perkuliahan tidak ditemukan")
		}
		if class.DosenPengampuID != "" {
			if !strings.EqualFold(class.DosenPengampuID, userID) {
				return ErrNotClassLecturer
			}
			return nil
		}
	}
	existing, err := u.repo.FindByClassID(classID)
	if err == nil && existing.DiisiOleh != "" && !strings.EqualFold(existing.DiisiOleh, userID) {
		return ErrNotClassLecturer
	}
	return nil
}

// validateEvaluationNumbers menolak angka di luar batas, juga saat masih draf.
func validateEvaluationNumbers(eval *model.CourseEvaluation) error {
	for _, c := range eval.CPMKList {
		if c == nil || strings.TrimSpace(c.KodeCPMK) == "" {
			return errors.New("kode CPMK wajib diisi")
		}
		for _, n := range []float64{c.TargetKetercapaian, c.RealisasiKetercapaian, c.PersentaseLulus} {
			if math.IsNaN(n) || n < 0 || n > 100 {
				return errors.New("target dan capaian CPMK harus antara 0 dan 100 persen")
			}
		}
	}
	for _, g := range eval.Grades {
		if g == nil || g.JumlahMahasiswa < 0 {
			return errors.New("jumlah mahasiswa pada distribusi nilai tidak boleh negatif")
		}
	}
	return nil
}

// validateEvaluationComplete memeriksa isian wajib sebelum evaluasi dikirim ke GKM.
func validateEvaluationComplete(eval *model.CourseEvaluation) error {
	if err := validateEvaluationNumbers(eval); err != nil {
		return err
	}
	if len(eval.CPMKList) == 0 {
		return errors.New("isi minimal satu capaian CPMK sebelum mengirim evaluasi")
	}
	for _, c := range eval.CPMKList {
		if strings.TrimSpace(c.Deskripsi) == "" {
			return errors.New("deskripsi setiap CPMK wajib diisi")
		}
	}
	students := 0
	for _, g := range eval.Grades {
		students += g.JumlahMahasiswa
	}
	if students == 0 {
		return errors.New("distribusi nilai mahasiswa belum diisi")
	}
	if eval.KesesuaianRPS != "" && eval.KesesuaianRPS != "SESUAI" && strings.TrimSpace(eval.PenjelasanKesesuaian) == "" {
		return errors.New("penjelasan ketidaksesuaian pelaksanaan terhadap RPS wajib diisi")
	}
	return nil
}

// prepareChildren memberi ID database pada baris rincian dan mempertahankan status penerapan
// rencana perbaikan yang sudah tercatat, agar menyimpan ulang tidak menggandakan data.
func (u *evaluationUsecase) prepareChildren(eval, existing *model.CourseEvaluation) {
	for _, c := range eval.CPMKList {
		c.ID = uuid.NewString()
	}
	for _, g := range eval.Grades {
		if g != nil {
			g.ID = uuid.NewString()
		}
	}
	var saved []*model.CourseImprovementPlan
	if existing != nil {
		saved = existing.ImprovementPlans
	}
	used := map[string]bool{}
	plans := make([]*model.CourseImprovementPlan, 0, len(eval.ImprovementPlans))
	for _, p := range eval.ImprovementPlans {
		if p == nil || strings.TrimSpace(p.Uraian) == "" {
			continue
		}
		var prev *model.CourseImprovementPlan
		for _, s := range saved {
			if !used[s.ID] && (s.ID == p.ID || s.Uraian == p.Uraian) {
				prev = s
				break
			}
		}
		if prev != nil {
			used[prev.ID] = true
			p.ID, p.CreatedAt = prev.ID, prev.CreatedAt
			p.Status, p.StatusPenerapan = prev.Status, prev.StatusPenerapan
			p.AppliedInRpsID, p.CatatanPenerapan = prev.AppliedInRpsID, prev.CatatanPenerapan
		} else {
			p.ID, p.CreatedAt = uuid.NewString(), time.Now()
			p.Status, p.StatusPenerapan, p.AppliedInRpsID, p.CatatanPenerapan = "BELUM_DITERAPKAN", "", "", ""
		}
		p.CourseID = eval.CourseID
		plans = append(plans, p)
	}
	eval.ImprovementPlans = plans
}

func (u *evaluationUsecase) GetEvaluations() ([]*model.CourseEvaluation, error) {
	return u.repo.FindAll()
}

func (u *evaluationUsecase) GetEvaluationByID(id string) (*model.CourseEvaluation, error) {
	return u.repo.FindByID(id)
}

func (u *evaluationUsecase) GetEvaluationByClass(classID string) (*model.CourseEvaluation, error) {
	return u.repo.FindByClassID(classID)
}

func isEvaluationReviewed(status string) bool {
	return strings.EqualFold(strings.TrimSpace(status), "DITINJAU")
}

func (u *evaluationUsecase) SaveEvaluation(eval *model.CourseEvaluation) (*model.CourseEvaluation, error) {
	if eval.CourseClassID == "" && eval.ID != "" {
		if byID, err := u.repo.FindByID(eval.ID); err == nil && byID != nil {
			eval.CourseClassID = byID.CourseClassID
		}
	}
	if eval.CourseClassID == "" {
		return nil, errors.New("course_class_id wajib diisi")
	}

	var existing *model.CourseEvaluation
	if eval.ID != "" {
		if byID, err := u.repo.FindByID(eval.ID); err == nil {
			existing = byID
		}
	}
	if existing == nil {
		if byClass, err := u.repo.FindByClassID(eval.CourseClassID); err == nil {
			existing = byClass
		}
	}
	if existing != nil {
		if isEvaluationReviewed(existing.Status) {
			return nil, errors.New("evaluasi perkuliahan sudah ditinjau dan tidak dapat diubah lagi")
		}
		eval.ID = existing.ID
		if eval.DiisiOleh == "" {
			eval.DiisiOleh = existing.DiisiOleh
		}
	}

	normStatus := strings.ToUpper(strings.TrimSpace(eval.Status))
	if normStatus == "DITINJAU" {
		return nil, errors.New("status DITINJAU hanya dapat ditetapkan melalui peninjauan GKM/Kaprodi")
	}
	if normStatus == "TERKIRIM" || normStatus == "SUBMITTED" {
		eval.IsSubmitted = true
	}
	if existing != nil && existing.IsSubmitted && !eval.IsSubmitted {
		// Evaluasi yang sudah dikirim tetap terkirim meskipun disimpan ulang.
		eval.IsSubmitted, eval.Status = true, existing.Status
	}
	if u.refs != nil {
		class, err := u.refs.GetCourseClassByID(eval.CourseClassID)
		if err != nil {
			return nil, errors.New("kelas perkuliahan tidak ditemukan")
		}
		eval.CourseID = class.CourseID
	}
	check := validateEvaluationNumbers
	if eval.IsSubmitted && u.refs != nil {
		check = validateEvaluationComplete
	}
	if err := check(eval); err != nil {
		return nil, err
	}
	eval.CountPassRate()
	u.prepareChildren(eval, existing)
	return u.repo.Save(eval)
}

func (u *evaluationUsecase) DeleteEvaluation(id string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		existing, err = u.repo.FindByClassID(id)
		if err != nil {
			return errors.New("evaluasi perkuliahan tidak ditemukan")
		}
	}
	if isEvaluationReviewed(existing.Status) {
		return errors.New("evaluasi perkuliahan sudah ditinjau dan tidak dapat dihapus")
	}
	return u.repo.Delete(existing.ID)
}

func (u *evaluationUsecase) SubmitEvaluation(classID string) error {
	existing, err := u.repo.FindByClassID(classID)
	if err != nil {
		return err
	}
	if isEvaluationReviewed(existing.Status) {
		return errors.New("evaluasi perkuliahan sudah ditinjau dan tidak dapat dikirim ulang")
	}
	if u.refs != nil {
		if err := validateEvaluationComplete(existing); err != nil {
			return err
		}
	}
	existing.IsSubmitted = true
	existing.Status = "SUBMITTED"
	_, err = u.repo.Save(existing)
	return err
}

func (u *evaluationUsecase) GetImprovementPlansByCourse(courseID string) ([]*model.CourseImprovementPlan, error) {
	return u.repo.FindImprovementPlansByCourse(courseID)
}

func (u *evaluationUsecase) UpdateImprovementPlan(planID, status, rpsID, catatan string) error {
	if status == "" {
		status = "SUDAH_DITERAPKAN"
	}
	return u.repo.UpdateImprovementPlan(planID, status, rpsID, catatan)
}

func (u *evaluationUsecase) GetRecap() (*model.EvaluationRecap, error) {
	return u.repo.GetRecap()
}

func (u *evaluationUsecase) GetStudentFeedback(idOrClassID string) (*model.CourseFeedbackSummary, error) {
	fb, err := u.repo.GetStudentFeedback(idOrClassID)
	if err != nil || fb == nil {
		return fb, err
	}
	out := *fb
	if out.RataRataNilai == 0 && out.SkorRataRata > 0 {
		out.RataRataNilai = out.SkorRataRata
	}
	// Hanya dianggap tersedia bila memang ada responden kuesioner.
	out.Tersedia = out.JumlahResponden > 0
	return &out, nil
}

func (u *evaluationUsecase) ReviewEvaluation(id string, reviewerID, catatanGKM, rekomendasi string, newPlans []*model.CourseImprovementPlan) error {
	if catatanGKM == "" {
		return errors.New("catatan evaluasi tim GKM wajib diisi")
	}
	existing, err := u.repo.FindByID(id)
	if err != nil {
		if existing, err = u.repo.FindByClassID(id); err != nil {
			return errors.New("evaluasi perkuliahan tidak ditemukan")
		}
	}
	if !existing.IsSubmitted {
		return errors.New("evaluasi belum dikirim dosen sehingga belum dapat ditinjau")
	}
	if reviewerID != "" && strings.EqualFold(existing.DiisiOleh, reviewerID) {
		return errors.New("evaluasi kelas sendiri harus ditinjau anggota GKM lain atau Kaprodi")
	}
	courseID := existing.CourseID
	if u.refs != nil {
		if class, err := u.refs.GetCourseClassByID(existing.CourseClassID); err == nil {
			courseID = class.CourseID
		}
	}
	for _, p := range newPlans {
		if p != nil && courseID != "" {
			p.CourseID = courseID
		}
	}
	return u.repo.ReviewEvaluation(existing.ID, reviewerID, catatanGKM, rekomendasi, newPlans)
}
