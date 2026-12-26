package usecase

import (
	"simpro-backend/internal/model"
)

// Pembatasan akses Modul 4 (UKM): Dosen Pembina hanya boleh mengelola UKM
// yang ia bina (FR-15). Data UKM berskala prodi, sehingga pencarian per id
// cukup memakai daftar lengkap dari repositori.

func (u *ukmUsecase) findDirectory(id string) (*model.UkmDirectory, error) {
	dirs, err := u.repo.FindAllDirectories("", "")
	if err != nil {
		return nil, err
	}
	for _, d := range dirs {
		if d.ID == id {
			return d, nil
		}
	}
	return nil, notFound("UKM tidak ditemukan")
}

func (u *ukmUsecase) findMembership(id string) (*model.UkmMembership, error) {
	list, err := u.repo.FindAllMemberships("", "", "")
	if err != nil {
		return nil, err
	}
	for _, m := range list {
		if m.ID == id {
			return m, nil
		}
	}
	return nil, notFound("pengajuan keanggotaan UKM tidak ditemukan")
}

// ensurePembinaOf menolak bila pembinaID diisi tetapi bukan pembina UKM ini.
func ensurePembinaOf(dir *model.UkmDirectory, pembinaID string) error {
	if pembinaID == "" {
		return nil
	}
	if dir.DosenPembinaID == nil || *dir.DosenPembinaID != pembinaID {
		return accessDenied("Anda bukan dosen pembina UKM ini")
	}
	return nil
}

func (u *ukmUsecase) PembinaUkmIDs(pembinaID string) (map[string]bool, error) {
	dirs, err := u.repo.FindAllDirectories("", "")
	if err != nil {
		return nil, err
	}
	ids := make(map[string]bool)
	for _, d := range dirs {
		if d.DosenPembinaID != nil && *d.DosenPembinaID == pembinaID {
			ids[d.ID] = true
		}
	}
	return ids, nil
}

// ensureNotRegistered menolak pendaftaran ganda: mahasiswa yang masih menunggu
// verifikasi atau sudah menjadi anggota tidak dapat mendaftar lagi ke UKM yang
// sama. Pengajuan yang ditolak boleh diajukan ulang.
func (u *ukmUsecase) ensureNotRegistered(ukmID, nim string) error {
	list, err := u.repo.FindAllMemberships(ukmID, nim, "")
	if err != nil {
		return err
	}
	for _, m := range list {
		if m.UkmID != ukmID || m.MahasiswaNIM != nim {
			continue
		}
		switch m.Status {
		case "MENUNGGU":
			return invalidState("pendaftaran ke UKM ini masih menunggu verifikasi Dosen Pembina")
		case "TERVERIFIKASI":
			return invalidState("mahasiswa sudah terdaftar sebagai anggota UKM ini")
		}
	}
	return nil
}
