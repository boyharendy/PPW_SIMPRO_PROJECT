package usecase

import (
	"errors"
	"fmt"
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
	// KirimPengingatKedaluwarsa mencatat pengingat perpanjangan untuk sertifikat
	// terverifikasi yang segera atau sudah kedaluwarsa; mahasiswa melihatnya di beranda.
	KirimPengingatKedaluwarsa(id string) (*model.StudentCertificate, error)
	GetRecap() (*model.CertificateRecap, error)
}

type sertifikatUsecase struct {
	repo      repository.SertifikatRepository
	mahasiswa repository.MahasiswaDirectory
}

// NewSertifikatUsecase: akun (opsional) membuat nama & angkatan pemilik sertifikat
// mengikuti akun mahasiswanya, dan rekap per angkatan dihitung dari akun aktif.
func NewSertifikatUsecase(repo repository.SertifikatRepository, akun ...AccountSources) SertifikatUsecase {
	return &sertifikatUsecase{repo: repo, mahasiswa: firstAccountSources(akun).Mahasiswa}
}

// pakaiIdentitasAkun: nama, angkatan, dan id profil sertifikat mengikuti akun
// mahasiswa pemilik NIM (isian form diabaikan). Angkatan isian hanya dipakai bila
// profil belum mencatat angkatan.
func (u *sertifikatUsecase) pakaiIdentitasAkun(cert *model.StudentCertificate) error {
	profile, err := findMahasiswaAktif(u.mahasiswa, cert.MahasiswaNIM, "sehingga tidak dapat mengelola sertifikat")
	if err != nil || profile == nil {
		return err
	}
	if profile.Nama != "" {
		cert.MahasiswaNama = profile.Nama
	}
	if profile.Angkatan != nil && *profile.Angkatan > 0 {
		cert.Angkatan = *profile.Angkatan
	}
	cert.MahasiswaID = nil
	if id := strings.TrimSpace(profile.ID); id != "" {
		cert.MahasiswaID = &id
	}
	return nil
}

func (u *sertifikatUsecase) GetCertificates(kategori, status, nim string) ([]*model.StudentCertificate, error) {
	list, err := u.repo.FindAll(kategori, status, nim)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	out := make([]*model.StudentCertificate, 0, len(list))
	for _, c := range list {
		out = append(out, denganMasaBerlaku(c, now))
	}
	return out, nil
}

// hasilSimpan melengkapi sertifikat hasil simpan dengan status masa berlakunya.
func hasilSimpan(c *model.StudentCertificate, err error) (*model.StudentCertificate, error) {
	if err != nil {
		return nil, err
	}
	return denganMasaBerlaku(c, time.Now()), nil
}

func (u *sertifikatUsecase) CreateCertificate(cert *model.StudentCertificate, ownerNIM string) (*model.StudentCertificate, error) {
	if ownerNIM != "" {
		cert.MahasiswaNIM = ownerNIM
		if err := u.pakaiIdentitasAkun(cert); err != nil {
			return nil, err
		}
	}
	if err := validateCertificateInput(cert); err != nil {
		return nil, err
	}
	return hasilSimpan(u.repo.Create(cert))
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
	if ownerNIM != "" {
		if err := u.pakaiIdentitasAkun(cert); err != nil {
			return nil, err
		}
	}
	if err := validateCertificateInput(cert); err != nil {
		return nil, err
	}
	return hasilSimpan(u.repo.Update(id, cert))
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
	// Angkatan dipakai rekap per angkatan, jadi harus tahun masuk yang wajar.
	if cert.Angkatan < 2000 || cert.Angkatan > time.Now().Year() {
		return errors.New("angkatan wajib diisi dengan tahun masuk mahasiswa, misalnya 2023")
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
	return hasilSimpan(u.repo.Verify(id, status, req.AlasanPenolakan, req.CatatanPerbaikan, req.VerifikatorNama))
}

func (u *sertifikatUsecase) KirimPengingatKedaluwarsa(id string) (*model.StudentCertificate, error) {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("sertifikat tidak ditemukan")
	}
	if existing.Status != "TERVERIFIKASI" {
		return nil, invalidState("pengingat hanya untuk sertifikat yang sudah terverifikasi")
	}
	now := time.Now()
	if kedaluwarsa, segera := masaBerlaku(existing, now); !kedaluwarsa && !segera {
		return nil, invalidState(fmt.Sprintf("sertifikat ini masih berlaku lebih dari %d hari, pengingat belum diperlukan", batasSegeraKedaluwarsa))
	}
	if existing.NotifikasiKedaluwarsaTerkirim {
		return nil, invalidState("pengingat untuk sertifikat ini sudah pernah dikirim")
	}
	return hasilSimpan(u.repo.RecordExpiryReminder(id, now))
}

func (u *sertifikatUsecase) GetRecap() (*model.CertificateRecap, error) {
	certs, err := u.repo.FindAll("", "", "")
	if err != nil {
		return nil, err
	}
	stats, err := u.batchStats(certs)
	if err != nil {
		return nil, err
	}

	recap := &model.CertificateRecap{
		TotalSertifikat: len(certs),
		BatchStats:      stats,
	}

	now := time.Now()
	for _, c := range certs {
		switch c.Status {
		case "TERVERIFIKASI":
			recap.Terverifikasi++
			// Masa berlaku dipantau untuk sertifikat sah, sama seperti halaman Rekap & Masa Berlaku.
			kedaluwarsa, segera := masaBerlaku(c, now)
			if kedaluwarsa {
				recap.SudahKedaluwarsa++
			} else if segera {
				recap.SegeraKedaluwarsa++
			}
		case "MENUNGGU":
			recap.Menunggu++
		case "DITOLAK":
			recap.Ditolak++
		}
	}
	return recap, nil
}

// batchStats menghitung kepemilikan sertifikat per angkatan dari data asli:
// jumlah mahasiswa aktif per angkatan (dari akun) dan sertifikat terverifikasi
// milik mereka.
func (u *sertifikatUsecase) batchStats(certs []*model.StudentCertificate) ([]*model.CertificateBatchStat, error) {
	cadangan := map[string]int{}
	for _, c := range certs {
		if c.Angkatan > 0 {
			cadangan[strings.TrimSpace(c.MahasiswaNIM)] = c.Angkatan
		}
	}
	populasi, err := angkatanMahasiswaAktif(u.mahasiswa, cadangan)
	if err != nil {
		return nil, err
	}
	total := jumlahPerAngkatan(populasi)
	pemilik := map[int]map[string]bool{}
	terverifikasi, bahasa, profesi := map[int]int{}, map[int]int{}, map[int]int{}
	for _, c := range certs {
		nim := strings.TrimSpace(c.MahasiswaNIM)
		angkatan, ok := populasi[nim]
		if c.Status != "TERVERIFIKASI" || !ok {
			continue
		}
		terverifikasi[angkatan]++
		switch c.Kategori {
		case "BAHASA":
			bahasa[angkatan]++
		case "PROFESI_KOMPETENSI":
			profesi[angkatan]++
		}
		if pemilik[angkatan] == nil {
			pemilik[angkatan] = map[string]bool{}
		}
		pemilik[angkatan][nim] = true
	}
	now := time.Now()
	stats := make([]*model.CertificateBatchStat, 0, len(total))
	for _, a := range urutAngkatan(total) {
		stats = append(stats, &model.CertificateBatchStat{
			Angkatan:                     a,
			TotalMahasiswa:               total[a],
			MahasiswaMemilikiSertifikat:  len(pemilik[a]),
			TotalSertifikatTerverifikasi: terverifikasi[a],
			SertifikatBahasa:             bahasa[a],
			SertifikatProfesi:            profesi[a],
			PersentaseKepemilikan:        persen(len(pemilik[a]), total[a]),
			UpdatedAt:                    now,
		})
	}
	return stats, nil
}
