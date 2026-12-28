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
	// ownerNIM diisi untuk mahasiswa agar hanya sertifikat miliknya yang bisa
	// dibuat, diubah, atau dihapus. Kosong untuk dosen/kaprodi.
	CreateCertificate(cert *model.StudentCertificate, ownerNIM string) (*model.StudentCertificate, error)
	UpdateCertificate(id string, cert *model.StudentCertificate, ownerNIM string) (*model.StudentCertificate, error)
	DeleteCertificate(id string, ownerNIM string) error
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

func (u *sertifikatUsecase) CreateCertificate(cert *model.StudentCertificate, ownerNIM string) (*model.StudentCertificate, error) {
	if ownerNIM != "" {
		cert.MahasiswaNIM = ownerNIM
	}
	if err := validateCertificateInput(cert); err != nil {
		return nil, err
	}
	return u.repo.Create(cert)
}

func (u *sertifikatUsecase) UpdateCertificate(id string, cert *model.StudentCertificate, ownerNIM string) (*model.StudentCertificate, error) {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("sertifikat tidak ditemukan")
	}
	if ownerNIM != "" && existing.MahasiswaNIM != ownerNIM {
		return nil, accessDenied("sertifikat ini bukan milik Anda")
	}
	if existing.Status != "DRAF" && existing.Status != "DITOLAK" {
		return nil, invalidState("hanya sertifikat berstatus DRAF atau DITOLAK yang dapat diubah")
	}
	// NIM pemilik tidak boleh dipindahkan lewat edit.
	cert.MahasiswaNIM = existing.MahasiswaNIM
	if err := validateCertificateInput(cert); err != nil {
		return nil, err
	}
	return u.repo.Update(id, cert)
}

func (u *sertifikatUsecase) DeleteCertificate(id string, ownerNIM string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if existing == nil {
		return notFound("sertifikat tidak ditemukan")
	}
	if ownerNIM != "" && existing.MahasiswaNIM != ownerNIM {
		return accessDenied("sertifikat ini bukan milik Anda")
	}
	if existing.Status != "DRAF" {
		return invalidState("hanya draf sertifikat yang dapat dihapus")
	}
	return u.repo.Delete(id)
}

// validateCertificateInput menormalkan status masukan (hanya DRAF atau
// MENUNGGU; status verifikasi hanya lewat endpoint verifikasi) dan memeriksa
// isian wajib.
func validateCertificateInput(cert *model.StudentCertificate) error {
	switch strings.ToUpper(strings.TrimSpace(cert.Status)) {
	case "", "MENUNGGU":
		cert.Status = "MENUNGGU"
	case "DRAF":
		cert.Status = "DRAF"
	default:
		return errors.New("status sertifikat hanya boleh DRAF atau MENUNGGU")
	}
	cert.AlasanPenolakan = nil
	cert.CatatanPerbaikan = nil
	cert.DiverifikasiOleh = nil
	cert.DiverifikasiOlehID = nil
	cert.DiverifikasiAt = nil
	if strings.TrimSpace(cert.MahasiswaNIM) == "" || strings.TrimSpace(cert.JenisSertifikasi) == "" || strings.TrimSpace(cert.NomorSertifikat) == "" {
		return errors.New("NIM mahasiswa, jenis sertifikasi, dan nomor sertifikat wajib diisi")
	}
	// Pengajuan verifikasi harus menyertakan berkas sertifikat asli; draf boleh menyusul.
	if cert.Status == "MENUNGGU" && (cert.BerkasURL == nil || strings.TrimSpace(*cert.BerkasURL) == "") {
		return errors.New("unggah berkas sertifikat sebelum mengajukan verifikasi")
	}
	return checkEvidence(cert.BerkasURL, "sertifikat")
}

func (u *sertifikatUsecase) VerifyCertificate(id string, req *model.VerifyCertificateRequest) (*model.StudentCertificate, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi sertifikat harus TERVERIFIKASI atau DITOLAK")
	}
	if status == "DITOLAK" && strings.TrimSpace(req.AlasanPenolakan) == "" {
		return nil, errors.New("alasan penolakan wajib diisi saat menolak sertifikat")
	}
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("sertifikat tidak ditemukan")
	}
	if existing.Status != "MENUNGGU" {
		return nil, invalidState("hanya sertifikat berstatus MENUNGGU yang dapat diverifikasi")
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
