package repository

import (
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"simpro-backend/internal/model"
)

type UserRepository interface {
	FindAll(search string, page, limit int) ([]*model.User, int, error)
	FindByID(id string) (*model.User, error)
	FindByEmail(email string) (*model.User, error)
	Create(user *model.User) (*model.User, error)
	Update(id string, user *model.User) (*model.User, error)
	Delete(id string) error
}

type memoryUserRepository struct {
	mu    sync.RWMutex
	users map[string]*model.User
}

func NewMemoryUserRepository() UserRepository {
	repo := &memoryUserRepository{
		users: make(map[string]*model.User),
	}

	// Seed default Kaprodi / Dosen user for development & unit test compatibility
	hashedPass, _ := bcrypt.GenerateFromPassword([]byte("password123"), bcrypt.DefaultCost)
	allRoles := []model.Role{
		model.RoleKaprodi,
		model.RoleGKM,
		model.RoleAdminProdi,
		model.RoleDosen,
		model.RoleDosenVerifikator,
		model.RoleDosenWali,
		model.RoleDosenPembina,
		model.RoleKetuaKelas,
		model.RoleMahasiswa,
		model.RolePengurusHimpunan,
		model.RoleHimpunan,
		model.RoleKoordKP_PSI_PDLK,
		model.RoleKoordKP,
		model.RoleKoordPSI,
		model.RoleKoordPDLK,
		model.RolePengelolaAduan,
		model.RolePetugasKekerasan,
	}
	now := time.Now()
	defaultUser := &model.User{
		ID:                  "u1",
		NamaLengkap:         "Dr. Eng. Dosen Kaprodi, S.T., M.Eng.",
		Email:               "kaprodi@universitas.ac.id",
		Password:            string(hashedPass),
		Roles:               allRoles,
		ActiveRole:          model.RoleKaprodi,
		PenangananKekerasan: true,
		IsActive:            true,
		AcademicStatus:      "AKTIF",
		CreatedAt:           now,
		UpdatedAt:           now,
	}
	repo.users[defaultUser.ID] = defaultUser

	angkatan := 2022
	personas := []*model.User{
		{
			ID:             "a0000000-0000-0000-0000-000000000001",
			NomorInduk:     "198501152010121001",
			TipePengguna:   "DOSEN",
			NamaLengkap:    "Dr. Ahmad Fauzi, M.T.",
			Email:          "kaprodi@univ.ac.id",
			Password:       string(hashedPass),
			Roles:          []model.Role{model.RoleKaprodi, model.RoleDosen},
			ActiveRole:     model.RoleKaprodi,
			IsActive:       true,
			AcademicStatus: "AKTIF",
			CreatedAt:      now,
			UpdatedAt:      now,
		},
		{
			ID:                  "a0000000-0000-0000-0000-000000000002",
			NomorInduk:          "198703202014042002",
			TipePengguna:        "DOSEN",
			NamaLengkap:         "Dr. Siti Nurhaliza, M.Kom.",
			Email:               "gkm@univ.ac.id",
			Password:            string(hashedPass),
			Roles:               []model.Role{model.RoleGKM, model.RoleDosen, model.RolePengelolaAduan, model.RolePetugasKekerasan},
			ActiveRole:          model.RoleGKM,
			PenangananKekerasan: true,
			IsActive:            true,
			AcademicStatus:      "AKTIF",
			CreatedAt:           now,
			UpdatedAt:           now,
		},
		{
			ID:             "a0000000-0000-0000-0000-000000000003",
			NomorInduk:     "199208102019031003",
			TipePengguna:   "TENDIK",
			NamaLengkap:    "Budi Santoso, S.Kom.",
			Email:          "admin@univ.ac.id",
			Password:       string(hashedPass),
			Roles:          []model.Role{model.RoleAdminProdi, model.RolePengelolaAduan},
			ActiveRole:     model.RoleAdminProdi,
			IsActive:       true,
			AcademicStatus: "AKTIF",
			CreatedAt:      now,
			UpdatedAt:      now,
		},
		{
			ID:           "a0000000-0000-0000-0000-000000000004",
			NomorInduk:   "198911052018021004",
			TipePengguna: "DOSEN",
			NamaLengkap:  "Ir. Hendra Wijaya, M.Sc.",
			Email:        "dosen@univ.ac.id",
			Password:     string(hashedPass),
			Roles: []model.Role{
				model.RoleDosen,
				model.RoleDosenVerifikator,
				model.RoleDosenWali,
				model.RoleDosenPembina,
				model.RoleKoordKP_PSI_PDLK,
				model.RoleKoordKP,
				model.RoleKoordPSI,
				model.RoleKoordPDLK,
			},
			ActiveRole:     model.RoleDosen,
			IsActive:       true,
			AcademicStatus: "AKTIF",
			CreatedAt:      now,
			UpdatedAt:      now,
		},
		{
			ID:             "a0000000-0000-0000-0000-000000000005",
			NomorInduk:     "2211521001",
			Angkatan:       &angkatan,
			TipePengguna:   "MAHASISWA",
			NamaLengkap:    "Rian Pratama",
			Email:          "mahasiswa@univ.ac.id",
			Password:       string(hashedPass),
			Roles:          []model.Role{model.RoleMahasiswa, model.RoleKetuaKelas, model.RolePengurusHimpunan, model.RoleHimpunan},
			ActiveRole:     model.RoleMahasiswa,
			IsActive:       true,
			AcademicStatus: "AKTIF",
			CreatedAt:      now,
			UpdatedAt:      now,
		},
		{
			ID:             "a0000000-0000-0000-0000-000000000006",
			NomorInduk:     "199004122017032006",
			TipePengguna:   "DOSEN",
			NamaLengkap:    "Dr. Rina Fitriani, M.Kom.",
			Email:          "rina@univ.ac.id",
			Password:       string(hashedPass),
			Roles:          []model.Role{model.RoleDosen, model.RoleDosenVerifikator},
			ActiveRole:     model.RoleDosen,
			IsActive:       true,
			AcademicStatus: "AKTIF",
			CreatedAt:      now,
			UpdatedAt:      now,
		},
	}
	for _, p := range personas {
		repo.users[p.ID] = p
	}

	return repo
}

func (r *memoryUserRepository) FindAll(search string, page, limit int) ([]*model.User, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var filtered []*model.User
	searchLower := strings.ToLower(search)

	for _, u := range r.users {
		if search == "" ||
			strings.Contains(strings.ToLower(u.NamaLengkap), searchLower) ||
			strings.Contains(strings.ToLower(u.Email), searchLower) {
			filtered = append(filtered, u)
		}
	}

	total := len(filtered)
	if limit <= 0 {
		limit = 10
	}
	if page <= 0 {
		page = 1
	}

	start := (page - 1) * limit
	if start >= total {
		return []*model.User{}, total, nil
	}

	end := start + limit
	if end > total {
		end = total
	}

	return filtered[start:end], total, nil
}

func (r *memoryUserRepository) FindByID(id string) (*model.User, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	u, exists := r.users[id]
	if !exists {
		return nil, errors.New("user not found")
	}
	copy := *u
	return &copy, nil
}

func (r *memoryUserRepository) FindByEmail(email string) (*model.User, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	for _, u := range r.users {
		if strings.EqualFold(u.Email, email) {
			copy := *u
			return &copy, nil
		}
	}
	return nil, errors.New("user not found")
}

func (r *memoryUserRepository) Create(user *model.User) (*model.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if user.ID == "" {
		user.ID = uuid.New().String()
	}
	user.CreatedAt = time.Now()
	user.UpdatedAt = time.Now()

	r.users[user.ID] = user
	return user, nil
}

func (r *memoryUserRepository) Update(id string, user *model.User) (*model.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	existing, exists := r.users[id]
	if !exists {
		return nil, errors.New("user not found")
	}

	if user.NamaLengkap != "" {
		existing.NamaLengkap = user.NamaLengkap
	}
	if user.ActiveRole != "" {
		existing.ActiveRole = user.ActiveRole
	}
	if user.Password != "" {
		existing.Password = user.Password
	}
	if len(user.Roles) > 0 {
		existing.Roles = user.Roles
	}
	existing.IsActive = user.IsActive
	existing.UpdatedAt = time.Now()

	return existing, nil
}

// ReplaceRoles sets the full role list of an account (used by role management
// in development/demo mode).
func (r *memoryUserRepository) ReplaceRoles(id string, roles []model.Role, penangananKekerasan bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	existing, exists := r.users[id]
	if !exists {
		return errors.New("user not found")
	}
	existing.Roles = append([]model.Role{}, roles...)
	existing.PenangananKekerasan = penangananKekerasan
	active := false
	for _, role := range roles {
		if role == existing.ActiveRole {
			active = true
		}
	}
	if !active {
		existing.ActiveRole = ""
		if len(roles) > 0 {
			existing.ActiveRole = roles[0]
		}
	}
	existing.UpdatedAt = time.Now()
	return nil
}

func (r *memoryUserRepository) Delete(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if _, exists := r.users[id]; !exists {
		return errors.New("user not found")
	}

	delete(r.users, id)
	return nil
}
