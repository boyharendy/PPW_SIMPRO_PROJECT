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
	// UpdateClassReport mengubah laporan yang belum diverifikasi. ownerNIM diisi
	// untuk Ketua Kelas agar hanya laporan miliknya yang bisa diubah.
	UpdateClassReport(id string, report *model.ClassPerwalianReport, ownerNIM string) (*model.ClassPerwalianReport, error)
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
	status, err := ketuaKelasStatus(report.Status)
	if err != nil {
		return nil, err
	}
	report.Status = status
	report.CatatanVerifikasiDosen = nil
	report.DiverifikasiAt = nil
	return u.repo.CreateClassReport(report)
}

func (u *perwalianUsecase) UpdateClassReport(id string, report *model.ClassPerwalianReport, ownerNIM string) (*model.ClassPerwalianReport, error) {
	if strings.TrimSpace(report.Kelas) == "" {
		return nil, errors.New("kelas wajib diisi")
	}
	status, err := ketuaKelasStatus(report.Status)
	if err != nil {
		return nil, err
	}
	existing, err := u.repo.FindClassReportByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("laporan perwalian kelas tidak ditemukan")
	}
	if ownerNIM != "" && existing.KetuaKelasNIM != ownerNIM {
		return nil, accessDenied("laporan ini bukan milik Anda")
	}
	if existing.Status == "TERVERIFIKASI" {
		return nil, invalidState("laporan yang sudah diverifikasi tidak dapat diubah")
	}
	report.Status = status
	return u.repo.UpdateClassReport(id, report)
}

// ketuaKelasStatus membatasi status yang boleh ditulis Ketua Kelas: draf atau
// kirim. Status TERVERIFIKASI hanya lewat endpoint verifikasi Dosen Wali.
func ketuaKelasStatus(status string) (string, error) {
	switch strings.ToUpper(strings.TrimSpace(status)) {
	case "", "TERKIRIM":
		return "TERKIRIM", nil
	case "DRAF":
		return "DRAF", nil
	default:
		return "", errors.New("status laporan hanya boleh DRAF atau TERKIRIM")
	}
}

func (u *perwalianUsecase) VerifyClassReport(id, catatan string) (*model.ClassPerwalianReport, error) {
	existing, err := u.repo.FindClassReportByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("laporan perwalian kelas tidak ditemukan")
	}
	if existing.Status != "TERKIRIM" {
		return nil, invalidState("hanya laporan berstatus TERKIRIM yang dapat diverifikasi")
	}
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
