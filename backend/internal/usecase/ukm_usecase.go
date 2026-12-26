package usecase

import (
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type UkmUsecase interface {
	GetDirectories(kategori, status string) ([]*model.UkmDirectory, error)
	CreateDirectory(dir *model.UkmDirectory) (*model.UkmDirectory, error)
	UpdateDirectory(id string, dir *model.UkmDirectory) (*model.UkmDirectory, error)
	GetMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error)
	CreateMembership(m *model.UkmMembership) (*model.UkmMembership, error)
	VerifyMembership(id string, req *model.VerifyUkmMembershipRequest) (*model.UkmMembership, error)
	GetParticipationStats() ([]*model.UkmParticipationStat, error)
}

type ukmUsecase struct {
	repo repository.UkmRepository
}

func NewUkmUsecase(repo repository.UkmRepository) UkmUsecase {
	return &ukmUsecase{repo: repo}
}

func (u *ukmUsecase) GetDirectories(kategori, status string) ([]*model.UkmDirectory, error) {
	return u.repo.FindAllDirectories(kategori, status)
}

func (u *ukmUsecase) CreateDirectory(dir *model.UkmDirectory) (*model.UkmDirectory, error) {
	if strings.TrimSpace(dir.KodeUkm) == "" || strings.TrimSpace(dir.NamaUkm) == "" {
		return nil, errors.New("kode UKM dan nama UKM wajib diisi")
	}
	return u.repo.CreateDirectory(dir)
}

func (u *ukmUsecase) UpdateDirectory(id string, dir *model.UkmDirectory) (*model.UkmDirectory, error) {
	return u.repo.UpdateDirectory(id, dir)
}

func (u *ukmUsecase) GetMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error) {
	return u.repo.FindAllMemberships(ukmID, nim, status)
}

func (u *ukmUsecase) CreateMembership(m *model.UkmMembership) (*model.UkmMembership, error) {
	if strings.TrimSpace(m.UkmID) == "" || strings.TrimSpace(m.MahasiswaNIM) == "" {
		return nil, errors.New("ukm_id dan NIM mahasiswa wajib diisi")
	}
	return u.repo.CreateMembership(m)
}

func (u *ukmUsecase) VerifyMembership(id string, req *model.VerifyUkmMembershipRequest) (*model.UkmMembership, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi harus TERVERIFIKASI atau DITOLAK")
	}
	return u.repo.VerifyMembership(id, status, req.Catatan, req.DiverifikasiOleh)
}

func (u *ukmUsecase) GetParticipationStats() ([]*model.UkmParticipationStat, error) {
	return u.repo.GetParticipationStats()
}
