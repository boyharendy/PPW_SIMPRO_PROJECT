package repository

import (
	"fmt"
	"sort"
	"strings"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

// DosenRoleDirectory membaca akun beserta perannya (tabel user_roles) untuk
// penunjukan dosen di fitur kemahasiswaan: Dosen Wali, Dosen Verifikator, dan
// Dosen Pembina. Peran hanya diberikan lewat Pengaturan Peran; penunjukan
// tidak pernah menambah peran secara otomatis.
type DosenRoleDirectory interface {
	// FindAccount mengembalikan akun beserta seluruh perannya, atau nil bila
	// akun tidak terdaftar.
	FindAccount(userID string) (*model.User, error)
	// ListByRole mengembalikan akun aktif yang memegang peran tersebut,
	// diurutkan menurut nama.
	ListByRole(role model.Role) ([]*model.User, error)
}

// ============================================================
// Supabase Implementation (service_role)
// ============================================================

type supabaseDosenRoleDirectory struct {
	client *database.SupabaseClient
}

func NewSupabaseDosenRoleDirectory(client *database.SupabaseClient) DosenRoleDirectory {
	return &supabaseDosenRoleDirectory{client: client}
}

type dosenProfileRow struct {
	ID          string  `json:"id"`
	NamaLengkap *string `json:"nama_lengkap"`
	IsActive    *bool   `json:"is_active"`
}

func (p dosenProfileRow) user(roles []model.Role) *model.User {
	nama := ""
	if p.NamaLengkap != nil {
		nama = strings.TrimSpace(*p.NamaLengkap)
	}
	return &model.User{ID: p.ID, NamaLengkap: nama, Roles: roles, IsActive: p.IsActive == nil || *p.IsActive}
}

func (d *supabaseDosenRoleDirectory) FindAccount(userID string) (*model.User, error) {
	userID = strings.TrimSpace(userID)
	if _, err := uuid.Parse(userID); err != nil {
		return nil, nil
	}
	var profiles []dosenProfileRow
	if err := d.client.Select("profiles", map[string]string{
		"select": "id,nama_lengkap,is_active",
		"id":     fmt.Sprintf("eq.%s", userID),
		"limit":  "1",
	}, &profiles); err != nil {
		return nil, fmt.Errorf("gagal membaca akun dosen: %w", err)
	}
	if len(profiles) == 0 {
		return nil, nil
	}
	var rows []struct {
		Role string `json:"role"`
	}
	if err := d.client.Select("user_roles", map[string]string{
		"select":  "role",
		"user_id": fmt.Sprintf("eq.%s", userID),
	}, &rows); err != nil {
		return nil, fmt.Errorf("gagal membaca peran akun dosen: %w", err)
	}
	roles := make([]model.Role, 0, len(rows))
	for _, r := range rows {
		roles = append(roles, model.Role(r.Role))
	}
	return profiles[0].user(roles), nil
}

func (d *supabaseDosenRoleDirectory) ListByRole(role model.Role) ([]*model.User, error) {
	var holders []struct {
		UserID string `json:"user_id"`
	}
	if err := d.client.Select("user_roles", map[string]string{
		"select": "user_id",
		"role":   fmt.Sprintf("eq.%s", role),
	}, &holders); err != nil {
		return nil, fmt.Errorf("gagal membaca pemegang peran %s: %w", role, err)
	}
	seen := make(map[string]bool, len(holders))
	ids := make([]string, 0, len(holders))
	for _, h := range holders {
		if _, err := uuid.Parse(h.UserID); err == nil && !seen[h.UserID] {
			seen[h.UserID] = true
			ids = append(ids, h.UserID)
		}
	}
	out := []*model.User{}
	if len(ids) == 0 {
		return out, nil
	}
	var profiles []dosenProfileRow
	if err := d.client.Select("profiles", map[string]string{
		"select": "id,nama_lengkap,is_active",
		"id":     fmt.Sprintf("in.(%s)", strings.Join(ids, ",")),
		"order":  "nama_lengkap.asc",
	}, &profiles); err != nil {
		return nil, fmt.Errorf("gagal membaca akun pemegang peran %s: %w", role, err)
	}
	for _, p := range profiles {
		if u := p.user([]model.Role{role}); u.IsActive {
			out = append(out, u)
		}
	}
	return out, nil
}

// ============================================================
// Memory Implementation: membaca akun persona dari UserRepository
// ============================================================

type userRepositoryRoleDirectory struct {
	users UserRepository
}

// NewUserRepositoryRoleDirectory memakai UserRepository yang sama dengan
// Pengaturan Peran (mode memori), sehingga perubahan peran langsung berlaku.
func NewUserRepositoryRoleDirectory(users UserRepository) DosenRoleDirectory {
	return &userRepositoryRoleDirectory{users: users}
}

func (d *userRepositoryRoleDirectory) FindAccount(userID string) (*model.User, error) {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil, nil
	}
	u, err := d.users.FindByID(userID)
	if err != nil || u == nil {
		// Repositori memori hanya gagal bila akun tidak terdaftar.
		return nil, nil
	}
	return u, nil
}

func (d *userRepositoryRoleDirectory) ListByRole(role model.Role) ([]*model.User, error) {
	all, _, err := d.users.FindAll("", 1, 1000)
	if err != nil {
		return nil, err
	}
	out := []*model.User{}
	for _, u := range all {
		// Hanya akun ber-ID UUID (profil) yang bisa ditautkan ke data kemahasiswaan.
		if _, err := uuid.Parse(u.ID); err != nil {
			continue
		}
		if u.IsActive && HasRole(u.Roles, role) {
			copy := *u
			out = append(out, &copy)
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		return strings.ToLower(out[i].NamaLengkap) < strings.ToLower(out[j].NamaLengkap)
	})
	return out, nil
}

// HasRole melaporkan apakah daftar peran memuat peran tersebut.
func HasRole(roles []model.Role, role model.Role) bool {
	for _, r := range roles {
		if r == role {
			return true
		}
	}
	return false
}
