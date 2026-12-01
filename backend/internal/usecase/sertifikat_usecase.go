package usecase

import (
	"errors"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type SertifikatUsecase interface {
	GetCertificates(kategori, status, nim string) ([]*model.StudentCertificate, error)
	CreateCertificate(cert *model.StudentCertificate) (*model.StudentCertificate, error)
	VerifyCertificate(id string, req *model.VerifyCertificateRequest) (*model.StudentCertificate, error)
	GetRecap() (*model.CertificateRecap, error)
}

type sertifikatUsecase struct {
	repo repository.SertifikatRepository
}

func NewSertifikatUsecase(repo repository.SertifikatRepository) SertifikatUsecase {
	return &sertifikatUsecase{repo: repo}
}

func (u *sertifikatUsecase) GetCertificates(kategori, status, nim string) ([]*model.StudentCertificate, error) {
	return u.repo.FindAll(kategori, status, nim)
}

func (u *sertifikatUsecase) CreateCertificate(cert *model.StudentCertificate) (*model.StudentCertificate, error) {
	if strings.TrimSpace(cert.MahasiswaNIM) == "" || strings.TrimSpace(cert.JenisSertifikasi) == "" || strings.TrimSpace(cert.NomorSertifikat) == "" {
		return nil, errors.New("NIM mahasiswa, jenis sertifikasi, dan nomor sertifikat wajib diisi")
	}
	return u.repo.Create(cert)
}

func (u *sertifikatUsecase) VerifyCertificate(id string, req *model.VerifyCertificateRequest) (*model.StudentCertificate, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi sertifikat harus TERVERIFIKASI atau DITOLAK")
	}
	if status == "DITOLAK" && strings.TrimSpace(req.AlasanPenolakan) == "" {
		return nil, errors.New("alasan penolakan wajib diisi saat menolak sertifikat")
	}
	return u.repo.Verify(id, status, req.AlasanPenolakan, req.CatatanPerbaikan, req.VerifikatorNama)
}

func (u *sertifikatUsecase) GetRecap() (*model.CertificateRecap, error) {
	certs, err := u.repo.FindAll("", "", "")
	if err != nil {
		return nil, err
	}
	stats, err := u.repo.GetBatchStats()
	if err != nil {
		return nil, err
	}

	recap := &model.CertificateRecap{
		TotalSertifikat: len(certs),
		BatchStats:      stats,
	}

	now := time.Now()
	soon := now.AddDate(0, 3, 0)
	for _, c := range certs {
		switch c.Status {
		case "TERVERIFIKASI":
			recap.Terverifikasi++
		case "MENUNGGU":
			recap.Menunggu++
		case "DITOLAK":
			recap.Ditolak++
		}

		if !c.IsSeumurHidup && c.TanggalKedaluwarsa != nil && *c.TanggalKedaluwarsa != "" {
			if exp, err := time.Parse("2006-01-02", *c.TanggalKedaluwarsa); err == nil {
				if exp.Before(now) {
					recap.SudahKedaluwarsa++
				} else if exp.Before(soon) {
					recap.SegeraKedaluwarsa++
				}
			}
		}
	}
	return recap, nil
}
