package usecase

import (
	"fmt"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

// DosenOption adalah pilihan dosen pemegang peran tertentu untuk form penunjukan.
type DosenOption struct {
	ID   string `json:"id"`
	Nama string `json:"nama"`
}

func dosenRoleLabel(role model.Role) string {
	switch role {
	case model.RoleDosenWali:
		return "Dosen Wali"
	case model.RoleDosenVerifikator:
		return "Dosen Verifikator"
	case model.RoleDosenPembina:
		return "Dosen Pembina"
	}
	return string(role)
}

func firstDosenDirectory(dirs []repository.DosenRoleDirectory) repository.DosenRoleDirectory {
	for _, d := range dirs {
		if d != nil {
			return d
		}
	}
	return nil
}

// requireDosenRole memastikan akun yang ditunjuk terdaftar, aktif, dan sudah
// memegang peran yang dibutuhkan (diberikan lewat Pengaturan Peran). Nama yang
// dikembalikan berasal dari profil akun, bukan isian form. Tanpa direktori
// (pengujian unit), pemeriksaan dilewati dan nama kosong.
func requireDosenRole(dir repository.DosenRoleDirectory, userID string, role model.Role) (string, error) {
	if dir == nil {
		return "", nil
	}
	label := dosenRoleLabel(role)
	account, err := dir.FindAccount(strings.TrimSpace(userID))
	if err != nil {
		return "", fmt.Errorf("gagal memeriksa peran %s: %w", label, err)
	}
	if account == nil {
		return "", fmt.Errorf("akun %s yang dipilih tidak terdaftar, pilih dosen dari daftar", label)
	}
	nama := strings.TrimSpace(account.NamaLengkap)
	if nama == "" {
		nama = "Dosen ini"
	}
	if !account.IsActive {
		return "", fmt.Errorf("akun %s sudah nonaktif, pilih dosen lain", nama)
	}
	if !repository.HasRole(account.Roles, role) {
		return "", fmt.Errorf("%s belum punya peran %s. Berikan perannya dulu lewat Pengaturan Peran", nama, label)
	}
	return strings.TrimSpace(account.NamaLengkap), nil
}

// listDosenOptions mengembalikan dosen aktif pemegang peran tersebut.
func listDosenOptions(dir repository.DosenRoleDirectory, role model.Role) ([]DosenOption, error) {
	out := []DosenOption{}
	if dir == nil {
		return out, nil
	}
	accounts, err := dir.ListByRole(role)
	if err != nil {
		return nil, err
	}
	for _, a := range accounts {
		nama := strings.TrimSpace(a.NamaLengkap)
		if nama == "" {
			continue
		}
		out = append(out, DosenOption{ID: a.ID, Nama: nama})
	}
	return out, nil
}

// optionalID mengembalikan nilai ID yang sudah dirapikan, kosong bila nil.
func optionalID(id *string) string {
	if id == nil {
		return ""
	}
	return strings.TrimSpace(*id)
}
