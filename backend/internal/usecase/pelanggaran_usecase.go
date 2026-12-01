package usecase

import (
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type PelanggaranUsecase interface {
	GetViolations(nim, status string) ([]*model.StudentViolation, error)
	CreateViolation(v *model.StudentViolation) (*model.StudentViolation, error)
	GetSanctionLogs(violationID, nim, status string) ([]*model.SanctionActivityLog, error)
	CreateSanctionLog(log *model.SanctionActivityLog) (*model.SanctionActivityLog, error)
	VerifySanctionLog(id string, req *model.VerifySanctionRequest) (*model.SanctionActivityLog, error)
	GetRetentionLogs() ([]*model.ViolationRetentionLog, error)
	PurgeInactiveStudent(req *model.RetentionPurgeRequest) (*model.ViolationRetentionLog, error)
}

type pelanggaranUsecase struct {
	repo repository.PelanggaranRepository
}

func NewPelanggaranUsecase(repo repository.PelanggaranRepository) PelanggaranUsecase {
	return &pelanggaranUsecase{repo: repo}
}

func (u *pelanggaranUsecase) GetViolations(nim, status string) ([]*model.StudentViolation, error) {
	return u.repo.FindAllViolations(nim, status)
}

func (u *pelanggaranUsecase) CreateViolation(v *model.StudentViolation) (*model.StudentViolation, error) {
	if strings.TrimSpace(v.MahasiswaNIM) == "" || strings.TrimSpace(v.JudulKasus) == "" || strings.TrimSpace(v.DasarKeputusan) == "" {
		return nil, errors.New("NIM mahasiswa, judul kasus, dan dasar keputusan wajib diisi")
	}
	if v.TotalJamSanksi < 0 {
		return nil, errors.New("total jam sanksi tidak boleh negatif")
	}
	return u.repo.CreateViolation(v)
}

func (u *pelanggaranUsecase) GetSanctionLogs(violationID, nim, status string) ([]*model.SanctionActivityLog, error) {
	return u.repo.FindAllSanctionLogs(violationID, nim, status)
}

func (u *pelanggaranUsecase) CreateSanctionLog(log *model.SanctionActivityLog) (*model.SanctionActivityLog, error) {
	if strings.TrimSpace(log.ViolationID) == "" || log.DurasiJam <= 0 || strings.TrimSpace(log.Lokasi) == "" {
		return nil, errors.New("violation_id, durasi jam (> 0), dan lokasi pelaksanaan wajib diisi")
	}
	return u.repo.CreateSanctionLog(log)
}

func (u *pelanggaranUsecase) VerifySanctionLog(id string, req *model.VerifySanctionRequest) (*model.SanctionActivityLog, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi sanksi harus TERVERIFIKASI atau DITOLAK")
	}
	if status == "DITOLAK" && strings.TrimSpace(req.CatatanVerifikator) == "" {
		return nil, errors.New("catatan penolakan wajib diisi")
	}
	return u.repo.VerifySanctionLog(id, status, req.CatatanVerifikator, req.VerifikatorNama)
}

func (u *pelanggaranUsecase) GetRetentionLogs() ([]*model.ViolationRetentionLog, error) {
	return u.repo.FindAllRetentionLogs()
}

func (u *pelanggaranUsecase) PurgeInactiveStudent(req *model.RetentionPurgeRequest) (*model.ViolationRetentionLog, error) {
	reason := strings.ToUpper(strings.TrimSpace(req.AlasanStatus))
	switch reason {
	case "LULUS", "KELUAR", "MENGUNDURKAN_DIRI", "DIKELUARKAN", "NON_AKTIF":
	default:
		return nil, errors.New("alasan_status harus LULUS, KELUAR, MENGUNDURKAN_DIRI, DIKELUARKAN, atau NON_AKTIF")
	}
	if strings.TrimSpace(req.MahasiswaNIM) == "" {
		return nil, errors.New("mahasiswa_nim wajib diisi")
	}
	return u.repo.PurgeInactiveStudentViolations(req.MahasiswaNIM, reason, req.Operator)
}
