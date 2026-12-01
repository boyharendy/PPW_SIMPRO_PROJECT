package usecase

import (
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type PerwalianUsecase interface {
	GetClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error)
	CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	VerifyClassReport(id, catatan string) (*model.ClassPerwalianReport, error)
	GetAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error)
	CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error)
	GetRecap() (*model.PerwalianRecap, error)
}

type perwalianUsecase struct {
	repo repository.PerwalianRepository
}

func NewPerwalianUsecase(repo repository.PerwalianRepository) PerwalianUsecase {
	return &perwalianUsecase{repo: repo}
}

func (u *perwalianUsecase) GetClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error) {
	return u.repo.FindAllClassReports(kelas, status)
}

func (u *perwalianUsecase) CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if strings.TrimSpace(report.Kelas) == "" || strings.TrimSpace(report.KetuaKelasNIM) == "" {
		return nil, errors.New("kelas dan NIM ketua kelas wajib diisi")
	}
	return u.repo.CreateClassReport(report)
}

func (u *perwalianUsecase) VerifyClassReport(id, catatan string) (*model.ClassPerwalianReport, error) {
	return u.repo.VerifyClassReport(id, catatan)
}

func (u *perwalianUsecase) GetAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error) {
	return u.repo.FindAllAdvisorSessions(kelas, status)
}

func (u *perwalianUsecase) CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error) {
	if strings.TrimSpace(session.Kelas) == "" || strings.TrimSpace(session.TopikBahasan) == "" {
		return nil, errors.New("kelas dan topik bahasan perwalian wajib diisi")
	}
	return u.repo.CreateAdvisorSession(session)
}

func (u *perwalianUsecase) GetRecap() (*model.PerwalianRecap, error) {
	reports, err := u.repo.FindAllClassReports("", "")
	if err != nil {
		return nil, err
	}
	sessions, err := u.repo.FindAllAdvisorSessions("", "")
	if err != nil {
		return nil, err
	}

	recap := &model.PerwalianRecap{
		TotalLaporanKelas:  len(reports),
		TotalSesiBimbingan: len(sessions),
		IsuBerulang:        []string{},
	}

	issueFreq := map[string]int{}
	for _, r := range reports {
		switch r.Status {
		case "TERVERIFIKASI":
			recap.Terverifikasi++
		case "TERKIRIM":
			recap.MenungguVerifikasi++
		default:
			recap.BelumMengisi++
		}
		if issue := strings.TrimSpace(r.KendalaAkademik); issue != "" {
			issueFreq[issue]++
		}
		if issue := strings.TrimSpace(r.KendalaNonAkademik); issue != "" {
			issueFreq[issue]++
		}
	}
	for _, s := range sessions {
		if s.Status == "SELESAI" {
			recap.SesiSelesai++
		}
	}
	for isu, count := range issueFreq {
		if count > 1 {
			recap.IsuBerulang = append(recap.IsuBerulang, isu)
		}
	}
	return recap, nil
}
