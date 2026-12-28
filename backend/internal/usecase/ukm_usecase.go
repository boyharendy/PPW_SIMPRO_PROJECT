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
	// pembinaID kosong berarti tanpa pembatasan pembina (Admin Prodi/Kaprodi).
	UpdateDirectory(id string, dir *model.UkmDirectory, pembinaID string) (*model.UkmDirectory, error)
	// GetPembinaOptions mengembalikan akun aktif berperan Dosen Pembina.
	GetPembinaOptions() ([]DosenOption, error)
	GetMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error)
	// CreateMembership: pembinaID diisi bila Dosen Pembina yang mendaftarkan,
	// agar hanya UKM binaannya yang bisa ditambah anggota.
	CreateMembership(m *model.UkmMembership, pembinaID string) (*model.UkmMembership, error)
	VerifyMembership(id string, req *model.VerifyUkmMembershipRequest, pembinaID string) (*model.UkmMembership, error)
	// PembinaUkmIDs mengembalikan id UKM yang dibina oleh dosen pembina tersebut.
	PembinaUkmIDs(pembinaID string) (map[string]bool, error)
	GetParticipationStats() ([]*model.UkmParticipationStat, error)
}

type ukmUsecase struct {
	repo  repository.UkmRepository
	dosen repository.DosenRoleDirectory
}

// NewUkmUsecase: dosen (opsional) memastikan dosen pembina UKM memang memegang
// peran DOSEN_PEMBINA, sehingga ia bisa memverifikasi anggota UKM-nya.
func NewUkmUsecase(repo repository.UkmRepository, dosen ...repository.DosenRoleDirectory) UkmUsecase {
	return &ukmUsecase{repo: repo, dosen: firstDosenDirectory(dosen)}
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

func (u *ukmUsecase) CreateMembership(m *model.UkmMembership, pembinaID string) (*model.UkmMembership, error) {
	if strings.TrimSpace(m.UkmID) == "" || strings.TrimSpace(m.MahasiswaNIM) == "" {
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
	if err := u.ensureNotRegistered(m.UkmID, m.MahasiswaNIM); err != nil {
		return nil, err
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

func (u *ukmUsecase) GetParticipationStats() ([]*model.UkmParticipationStat, error) {
	return u.repo.GetParticipationStats()
}
