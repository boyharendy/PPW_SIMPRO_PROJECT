package usecase

import (
	"errors"
	"strings"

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
	GetImprovementPlansByCourse(courseID string) ([]*model.CourseImprovementPlan, error)
	UpdateImprovementPlan(planID, status, rpsID, catatan string) error
	GetRecap() (*model.EvaluationRecap, error)

	GetStudentFeedback(idOrClassID string) (*model.CourseFeedbackSummary, error)
	ReviewEvaluation(id string, reviewerID, catatanGKM, rekomendasi string, newPlans []*model.CourseImprovementPlan) error
}

type evaluationUsecase struct {
	repo repository.EvaluationRepository
}

func NewEvaluationUsecase(repo repository.EvaluationRepository) EvaluationUsecase {
	return &evaluationUsecase{repo: repo}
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
		if eval.ID == "" {
			eval.ID = existing.ID
		}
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
	return u.repo.ReviewEvaluation(id, reviewerID, catatanGKM, rekomendasi, newPlans)
}
