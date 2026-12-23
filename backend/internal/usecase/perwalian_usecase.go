package usecase

import (
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type PerwalianUsecase interface {
	GetReports() ([]*model.ClassPerwalianReport, error)
	GetReportByID(id string) (*model.ClassPerwalianReport, error)
	CreateReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	UpdateReport(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	DeleteReport(id string) error
}

type perwalianUsecase struct {
	repo repository.PerwalianRepository
}

func NewPerwalianUsecase(repo repository.PerwalianRepository) PerwalianUsecase {
	return &perwalianUsecase{repo: repo}
}

func (u *perwalianUsecase) GetReports() ([]*model.ClassPerwalianReport, error) {
	return u.repo.FindAll()
}

func (u *perwalianUsecase) GetReportByID(id string) (*model.ClassPerwalianReport, error) {
	return u.repo.FindByID(id)
}

func (u *perwalianUsecase) CreateReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if strings.TrimSpace(report.Kelas) == "" {
		return nil, errors.New("kelas binaan wajib diisi")
	}
	status := model.PerwalianStatus(strings.ToUpper(strings.TrimSpace(string(report.Status))))
	if status != model.PerwalianStatusTerkirim {
		status = model.PerwalianStatusDraf
	}
	report.Status = status
	return u.repo.Create(report)
}

func (u *perwalianUsecase) UpdateReport(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if !existing.Editable() {
		return nil, errors.New("laporan perwalian yang sudah terverifikasi tidak dapat diubah")
	}
	if strings.TrimSpace(report.Kelas) == "" {
		report.Kelas = existing.Kelas
	}
	if report.Angkatan <= 0 {
		report.Angkatan = existing.Angkatan
	}
	nextStatus := model.PerwalianStatus(strings.ToUpper(strings.TrimSpace(string(report.Status))))
	switch nextStatus {
	case "":
		report.Status = existing.Status
	case model.PerwalianStatusDraft, model.PerwalianStatusDraf:
		report.Status = model.PerwalianStatusDraf
	case model.PerwalianStatusTerkirim:
		report.Status = model.PerwalianStatusTerkirim
	default:
		return nil, errors.New("status laporan hanya dapat diubah ke DRAF atau TERKIRIM")
	}
	return u.repo.Update(id, report)
}

func (u *perwalianUsecase) DeleteReport(id string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !existing.Deletable() {
		return errors.New("laporan perwalian yang sudah terverifikasi tidak dapat dihapus")
	}
	return u.repo.Delete(id)
}
