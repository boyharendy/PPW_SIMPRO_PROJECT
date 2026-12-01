package usecase

import (
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type BeasiswaUsecase interface {
	GetRecipients(status string) ([]*model.ScholarshipRecipient, error)
	CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error)
	GetWorkLogs(penerimaID, nim, status string) ([]*model.WorkLog, error)
	CreateWorkLog(log *model.WorkLog) (*model.WorkLog, error)
	VerifyWorkLog(id string, req *model.VerifyWorkLogRequest) (*model.WorkLog, error)
	GetRecap() (*model.BeasiswaRecap, error)
}

type beasiswaUsecase struct {
	repo repository.BeasiswaRepository
}

func NewBeasiswaUsecase(repo repository.BeasiswaRepository) BeasiswaUsecase {
	return &beasiswaUsecase{repo: repo}
}

func (u *beasiswaUsecase) GetRecipients(status string) ([]*model.ScholarshipRecipient, error) {
	return u.repo.FindAllRecipients(status)
}

func (u *beasiswaUsecase) CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error) {
	if strings.TrimSpace(rec.MahasiswaNIM) == "" || strings.TrimSpace(rec.JenisBeasiswa) == "" {
		return nil, errors.New("NIM mahasiswa dan jenis beasiswa wajib diisi")
	}
	return u.repo.CreateRecipient(rec)
}

func (u *beasiswaUsecase) GetWorkLogs(penerimaID, nim, status string) ([]*model.WorkLog, error) {
	return u.repo.FindAllWorkLogs(penerimaID, nim, status)
}

func (u *beasiswaUsecase) CreateWorkLog(log *model.WorkLog) (*model.WorkLog, error) {
	if strings.TrimSpace(log.PenerimaID) == "" || log.JumlahJam <= 0 {
		return nil, errors.New("penerima_id dan jumlah jam (> 0) wajib diisi")
	}
	return u.repo.CreateWorkLog(log)
}

func (u *beasiswaUsecase) VerifyWorkLog(id string, req *model.VerifyWorkLogRequest) (*model.WorkLog, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi harus TERVERIFIKASI atau DITOLAK")
	}
	if status == "DITOLAK" && strings.TrimSpace(req.CatatanVerifikator) == "" {
		return nil, errors.New("catatan verifikator wajib diisi saat menolak jam karya")
	}
	return u.repo.VerifyWorkLog(id, status, req.CatatanVerifikator, req.VerifikatorNama)
}

func (u *beasiswaUsecase) GetRecap() (*model.BeasiswaRecap, error) {
	recs, err := u.repo.FindAllRecipients("")
	if err != nil {
		return nil, err
	}
	logs, err := u.repo.FindAllWorkLogs("", "", "")
	if err != nil {
		return nil, err
	}
	recap := &model.BeasiswaRecap{TotalPenerima: len(recs)}
	for _, r := range recs {
		switch r.Status {
		case "AKTIF":
			recap.Aktif++
		case "SELESAI":
			recap.Selesai++
		}
		if r.IsBerisiko {
			recap.Berisiko++
		}
		recap.TotalJamTerverifikasi += r.JamTerverifikasi
	}
	for _, l := range logs {
		if l.Status == "MENUNGGU" {
			recap.LogMenunggu++
		}
	}
	return recap, nil
}
