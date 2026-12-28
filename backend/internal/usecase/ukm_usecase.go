package usecase

import (
	"errors"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type UkmUsecase interface {
	GetDirectories(kategori, status string) ([]*model.UkmDirectory, error)
	CreateDirectory(dir *model.UkmDirectory) (*model.UkmDirectory, error)
	// pembinaID kosong berarti tanpa pembatasan pembina (Admin Prodi/Kaprodi).
	UpdateDirectory(id string, dir *model.UkmDirectory, pembinaID string) (*model.UkmDirectory, error)
	// GetPembinaOptions mengembalikan akun aktif berperan Dosen Pembina.
	GetPembinaOptions() ([]DosenOption, error)
	GetMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error)
	// CreateMembership: ownerNIM diisi bila mahasiswa mendaftar sendiri (identitas
	// diambil dari akunnya); pembinaID diisi bila Dosen Pembina yang mendaftarkan,
	// agar hanya UKM binaannya yang bisa ditambah anggota.
	CreateMembership(m *model.UkmMembership, ownerNIM, pembinaID string) (*model.UkmMembership, error)
	VerifyMembership(id string, req *model.VerifyUkmMembershipRequest, pembinaID string) (*model.UkmMembership, error)
	// PembinaUkmIDs mengembalikan id UKM yang dibina oleh dosen pembina tersebut.
	PembinaUkmIDs(pembinaID string) (map[string]bool, error)
	GetParticipationStats() ([]*model.UkmParticipationStat, error)
}

type ukmUsecase struct {
	repo      repository.UkmRepository
	dosen     repository.DosenRoleDirectory
	mahasiswa repository.MahasiswaDirectory
}

// NewUkmUsecase: akun (opsional) memastikan dosen pembina UKM memang memegang
// peran DOSEN_PEMBINA, dan identitas anggota mengikuti akun mahasiswanya.
func NewUkmUsecase(repo repository.UkmRepository, akun ...AccountSources) UkmUsecase {
	a := firstAccountSources(akun)
	return &ukmUsecase{repo: repo, dosen: a.Dosen, mahasiswa: a.Mahasiswa}
}

func (u *ukmUsecase) GetPembinaOptions() ([]DosenOption, error) {
	return listDosenOptions(u.dosen, model.RoleDosenPembina)
}

// checkPembina memeriksa peran dosen pembina yang baru ditunjuk dan memakai
// nama dari profil akunnya.
func (u *ukmUsecase) checkPembina(dir *model.UkmDirectory) error {
	id := optionalID(dir.DosenPembinaID)
	if id == "" {
		return nil
	}
	nama, err := requireDosenRole(u.dosen, id, model.RoleDosenPembina)
	if err != nil {
		return err
	}
	if nama != "" {
		dir.DosenPembinaNama = nama
	}
	return nil
}

func (u *ukmUsecase) GetDirectories(kategori, status string) ([]*model.UkmDirectory, error) {
	return u.repo.FindAllDirectories(kategori, status)
}

func (u *ukmUsecase) CreateDirectory(dir *model.UkmDirectory) (*model.UkmDirectory, error) {
	if strings.TrimSpace(dir.KodeUkm) == "" || strings.TrimSpace(dir.NamaUkm) == "" {
		return nil, errors.New("kode UKM dan nama UKM wajib diisi")
	}
	if err := u.checkPembina(dir); err != nil {
		return nil, err
	}
	return u.repo.CreateDirectory(dir)
}

func (u *ukmUsecase) UpdateDirectory(id string, dir *model.UkmDirectory, pembinaID string) (*model.UkmDirectory, error) {
	existing, err := u.findDirectory(id)
	if err != nil {
		return nil, err
	}
	if err := ensurePembinaOf(existing, pembinaID); err != nil {
		return nil, err
	}
	if pembinaID != "" {
		// Dosen pembina tidak boleh memindahkan pembinaan UKM ke dosen lain.
		dir.DosenPembinaID = existing.DosenPembinaID
		dir.DosenPembinaNama = existing.DosenPembinaNama
	} else if optionalID(dir.DosenPembinaID) != optionalID(existing.DosenPembinaID) {
		// Peran hanya diperiksa saat pembina diganti, agar data lama tetap bisa
		// disunting tanpa harus mengganti pembinanya.
		if err := u.checkPembina(dir); err != nil {
			return nil, err
		}
	}
	return u.repo.UpdateDirectory(id, dir)
}

func (u *ukmUsecase) GetMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error) {
	return u.repo.FindAllMemberships(ukmID, nim, status)
}

func (u *ukmUsecase) CreateMembership(m *model.UkmMembership, ownerNIM, pembinaID string) (*model.UkmMembership, error) {
	ownerNIM = strings.TrimSpace(ownerNIM)
	if ownerNIM != "" {
		m.MahasiswaNIM = ownerNIM
	}
	m.MahasiswaNIM = strings.TrimSpace(m.MahasiswaNIM)
	if strings.TrimSpace(m.UkmID) == "" || m.MahasiswaNIM == "" {
		return nil, errors.New("ukm_id dan NIM mahasiswa wajib diisi")
	}
	dir, err := u.findDirectory(m.UkmID)
	if err != nil {
		return nil, err
	}
	if err := ensurePembinaOf(dir, pembinaID); err != nil {
		return nil, err
	}
	if dir.StatusAktif != "" && dir.StatusAktif != "AKTIF" {
		return nil, invalidState("UKM ini sedang tidak aktif dan belum menerima anggota baru")
	}
	// Identitas anggota mengikuti akun mahasiswa. Pendaftaran mandiri memakai akun
	// yang login (isian form diabaikan); pendaftaran oleh staf wajib NIM dan nama
	// yang cocok dengan akun, agar salah ketik NIM tidak mendaftarkan mahasiswa lain.
	var profile *repository.MahasiswaProfile
	if ownerNIM != "" {
		profile, err = findMahasiswaAktif(u.mahasiswa, m.MahasiswaNIM, "sehingga tidak dapat mendaftar UKM")
	} else {
		profile, err = requireMahasiswa(u.mahasiswa, m.MahasiswaNIM, m.MahasiswaNama, "sehingga tidak dapat didaftarkan ke UKM")
	}
	if err != nil {
		return nil, err
	}
	if profile != nil {
		if profile.Nama != "" {
			m.MahasiswaNama = profile.Nama
		}
		if profile.Angkatan != nil && *profile.Angkatan > 0 {
			m.Angkatan = *profile.Angkatan
		}
	}
	if err := u.ensureNotRegistered(m.UkmID, m.MahasiswaNIM); err != nil {
		return nil, err
	}
	// Angkatan dipakai rekap partisipasi per angkatan, jadi harus tahun masuk yang wajar.
	if m.Angkatan < 2000 || m.Angkatan > time.Now().Year() {
		return nil, errors.New("angkatan wajib diisi dengan tahun masuk mahasiswa, misalnya 2023")
	}
	m.UkmNama = dir.NamaUkm
	return u.repo.CreateMembership(m)
}

func (u *ukmUsecase) VerifyMembership(id string, req *model.VerifyUkmMembershipRequest, pembinaID string) (*model.UkmMembership, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi harus TERVERIFIKASI atau DITOLAK")
	}
	if status == "DITOLAK" && strings.TrimSpace(req.Catatan) == "" {
		return nil, errors.New("catatan alasan penolakan wajib diisi")
	}
	membership, err := u.findMembership(id)
	if err != nil {
		return nil, err
	}
	if membership.Status != "MENUNGGU" {
		return nil, invalidState("hanya pengajuan berstatus MENUNGGU yang dapat diverifikasi")
	}
	if pembinaID != "" {
		dir, err := u.findDirectory(membership.UkmID)
		if err != nil {
			return nil, err
		}
		if err := ensurePembinaOf(dir, pembinaID); err != nil {
			return nil, err
		}
	}
	return u.repo.VerifyMembership(id, status, req.Catatan, req.DiverifikasiOleh)
}

// GetParticipationStats menghitung partisipasi UKM per angkatan dari data asli:
// jumlah mahasiswa aktif per angkatan (dari akun) dan mahasiswa yang
// keanggotaannya sudah terverifikasi (dihitung sekali walau ikut beberapa UKM).
func (u *ukmUsecase) GetParticipationStats() ([]*model.UkmParticipationStat, error) {
	memberships, err := u.repo.FindAllMemberships("", "", "")
	if err != nil {
		return nil, err
	}
	cadangan := map[string]int{}
	for _, m := range memberships {
		if m.Angkatan > 0 {
			cadangan[strings.TrimSpace(m.MahasiswaNIM)] = m.Angkatan
		}
	}
	populasi, err := angkatanMahasiswaAktif(u.mahasiswa, cadangan)
	if err != nil {
		return nil, err
	}
	total := jumlahPerAngkatan(populasi)
	aktif := map[int]int{}
	dihitung := map[string]bool{}
	for _, m := range memberships {
		nim := strings.TrimSpace(m.MahasiswaNIM)
		angkatan, ok := populasi[nim]
		if m.Status != "TERVERIFIKASI" || !ok || dihitung[nim] {
			continue
		}
		dihitung[nim] = true
		aktif[angkatan]++
	}
	now := time.Now()
	stats := make([]*model.UkmParticipationStat, 0, len(total))
	for _, a := range urutAngkatan(total) {
		stats = append(stats, &model.UkmParticipationStat{
			Angkatan:               a,
			TotalMahasiswaAngkatan: total[a],
			MahasiswaAktifUkm:      aktif[a],
			PersentaseAktif:        persen(aktif[a], total[a]),
			UpdatedAt:              now,
		})
	}
	return stats, nil
}
