package usecase

import (
	"crypto/sha256"
	"errors"
	"slices"
	"strings"
	"sync"

	"golang.org/x/crypto/bcrypt"
	"simpro-backend/internal/config"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/pkg/utils"
)

type AuthUsecase interface {
	Authenticate(token string) (*model.User, error)
	Logout(token string) error
	ChangePassword(token string, req *model.ChangePasswordRequest) error
	Login(req *model.LoginRequest) (*model.AuthResponse, error)
	Register(req *model.RegisterRequest) (*model.AuthResponse, error)
	GetProfile(userID string) (*model.User, error)
	SwitchRole(userID string, role model.Role) (*model.AuthResponse, error)
	RoleSession(role model.Role) (*model.AuthResponse, error)
	RefreshToken(refreshToken string) (*model.AuthTokens, error)
}

type localSession struct {
	role            model.Role
	access, refresh [32]byte
}
type authUsecase struct {
	mu       sync.Mutex
	sessions map[[32]byte]localSession
	userRepo repository.UserRepository
	cfg      *config.Config
}

func NewAuthUsecase(userRepo repository.UserRepository, cfg *config.Config) AuthUsecase {
	return &authUsecase{
		userRepo: userRepo, sessions: make(map[[32]byte]localSession),
		cfg: cfg,
	}
}

func (u *authUsecase) Login(req *model.LoginRequest) (*model.AuthResponse, error) {
	email := strings.TrimSpace(req.Username)
	if !strings.Contains(email, "@") {
		email += "@univ.ac.id" // username akun lokal = nama di depan emailnya
	}
	user, err := u.userRepo.FindByEmail(email)
	if err != nil {
		return nil, errors.New("email atau password salah")
	}

	if !user.IsActive {
		return nil, errors.New("email atau password salah")
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.Password), []byte(req.Password)); err != nil {
		return nil, errors.New("email atau password salah")
	}

	tokens, err := u.start(user)
	if err != nil {
		return nil, errors.New("gagal membuat token autentikasi")
	}

	return &model.AuthResponse{
		User:   user,
		Tokens: tokens,
	}, nil
}

func (u *authUsecase) Register(req *model.RegisterRequest) (*model.AuthResponse, error) {
	if _, err := u.userRepo.FindByEmail(req.Email); err == nil {
		return nil, errors.New("email sudah terdaftar dalam sistem")
	}

	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, errors.New("gagal mengenkripsi password")
	}

	// NF-02: Self-registration strictly grants MAHASISWA. Administrative/academic roles are assigned by Kaprodi.
	roles := []model.Role{model.RoleMahasiswa}

	newUser := &model.User{
		NamaLengkap:    req.NamaLengkap,
		Email:          req.Email,
		Password:       string(hashedPassword),
		Roles:          roles,
		ActiveRole:     roles[0],
		IsActive:       true,
		AcademicStatus: "AKTIF",
	}

	createdUser, err := u.userRepo.Create(newUser)
	if err != nil {
		return nil, errors.New("gagal mendaftarkan pengguna baru")
	}

	tokens, err := u.start(createdUser)
	if err != nil {
		return nil, errors.New("gagal membuat token autentikasi")
	}

	return &model.AuthResponse{
		User:   createdUser,
		Tokens: tokens,
	}, nil
}

func (u *authUsecase) GetProfile(userID string) (*model.User, error) {
	return u.userRepo.FindByID(userID)
}

var errLocalSession = errors.New("sesi tidak valid")

func (u *authUsecase) start(user *model.User) (*model.AuthTokens, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.issue(user)
}
func (u *authUsecase) issue(user *model.User) (*model.AuthTokens, error) {
	tokens, err := utils.GenerateTokens(user, u.cfg.JWTSecret, u.cfg.JWTExpirationHours, u.cfg.JWTRefreshDays)
	if err != nil {
		return nil, err
	}
	sess := localSession{role: user.ActiveRole, access: sha256.Sum256([]byte(tokens.AccessToken)), refresh: sha256.Sum256([]byte(tokens.RefreshToken))}
	u.sessions[sess.access] = sess
	u.sessions[sess.refresh] = sess
	return tokens, nil
}
func (u *authUsecase) lookup(token string, refresh bool) (*model.User, localSession, error) {
	key := sha256.Sum256([]byte(token))
	s, ok := u.sessions[key]
	if !ok || (refresh && key != s.refresh) || (!refresh && key != s.access) {
		return nil, s, errLocalSession
	}
	claims, err := utils.ValidateToken(token, u.cfg.JWTSecret)
	if err != nil {
		return nil, s, errLocalSession
	}
	user, err := u.userRepo.FindByID(claims.Subject)
	if err != nil || !user.IsActive || !slices.Contains(user.Roles, s.role) {
		return nil, s, errLocalSession
	}
	view := *user
	view.ActiveRole = s.role
	return &view, s, nil
}
func (u *authUsecase) Authenticate(token string) (*model.User, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	user, _, err := u.lookup(token, false)
	return user, err
}
func (u *authUsecase) forget(s localSession) {
	delete(u.sessions, s.access)
	delete(u.sessions, s.refresh)
}
func (u *authUsecase) Logout(token string) error {
	u.mu.Lock()
	defer u.mu.Unlock()
	_, s, err := u.lookup(token, false)
	if err == nil {
		u.forget(s)
	}
	return err
}
func (u *authUsecase) ChangePassword(token string, req *model.ChangePasswordRequest) error {
	u.mu.Lock()
	defer u.mu.Unlock()
	user, _, err := u.lookup(token, false)
	if err != nil {
		return err
	}
	if user.Password == "" {
		return model.ErrNoPassword
	}
	if bcrypt.CompareHashAndPassword([]byte(user.Password), []byte(req.Current)) != nil {
		return model.ErrWrongPassword
	}
	hashed, err := bcrypt.GenerateFromPassword([]byte(req.New), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	_, err = u.userRepo.Update(user.ID, &model.User{Password: string(hashed), IsActive: user.IsActive})
	return err
}
func (u *authUsecase) SwitchRole(token string, role model.Role) (*model.AuthResponse, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	user, s, err := u.lookup(token, false)
	if err != nil {
		return nil, err
	}
	if !slices.Contains(user.Roles, role) {
		return nil, errLocalSession
	}
	user.ActiveRole, s.role = role, role
	// Tokennya tetap, seperti pada Supabase Auth, supaya permintaan yang sedang berjalan tidak ikut ditolak.
	u.sessions[s.access], u.sessions[s.refresh] = s, s
	return &model.AuthResponse{User: user, Tokens: &model.AuthTokens{AccessToken: token, TokenType: "Bearer"}}, nil
}
func (u *authUsecase) RefreshToken(token string) (*model.AuthTokens, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	user, s, err := u.lookup(token, true)
	if err != nil {
		return nil, err
	}
	tokens, err := u.issue(user)
	if err == nil {
		u.forget(s)
	}
	return tokens, err
}

func personaIDForRole(role model.Role) string {
	switch role {
	case model.RoleKaprodi:
		return "a0000000-0000-0000-0000-000000000001"
	case model.RoleGKM, model.RolePengelolaAduan, model.RolePetugasKekerasan:
		return "a0000000-0000-0000-0000-000000000002"
	case model.RoleAdminProdi:
		return "a0000000-0000-0000-0000-000000000003"
	case model.RoleDosen,
		model.RoleDosenVerifikator,
		model.RoleDosenWali,
		model.RoleDosenPembina,
		model.RoleKoordKP_PSI_PDLK,
		model.RoleKoordKP,
		model.RoleKoordPSI,
		model.RoleKoordPDLK:
		return "a0000000-0000-0000-0000-000000000004"
	case model.RoleMahasiswa, model.RoleKetuaKelas, model.RolePengurusHimpunan, model.RoleHimpunan:
		return "a0000000-0000-0000-0000-000000000005"
	default:
		return "u1"
	}
}

// holderOf mencari akun aktif yang sekarang memegang peran tersebut.
func (u *authUsecase) holderOf(role model.Role) *model.User {
	users, _, err := u.userRepo.FindAll("", 1, 500)
	if err != nil {
		return nil
	}
	for _, user := range users {
		if user.IsActive && slices.Contains(user.Roles, role) {
			return user
		}
	}
	return nil
}

func (u *authUsecase) RoleSession(role model.Role) (*model.AuthResponse, error) {
	if u.cfg.ServerEnv != "test" {
		return nil, errors.New("sesi peran otomatis hanya untuk pengujian")
	}
	if role == "" {
		role = model.RoleKaprodi
	}

	user, err := u.userRepo.FindByID(personaIDForRole(role))
	if err != nil {
		user, err = u.userRepo.FindByID("u1")
		if err != nil {
			return nil, errors.New("akun persona pengembangan tidak ditemukan")
		}
	}
	if !slices.Contains(user.Roles, role) {
		// Peran bisa sudah pindah ke akun lain, misalnya setelah Kaprodi diganti.
		if user = u.holderOf(role); user == nil {
			return nil, errors.New("peran tidak valid")
		}
	}

	view := *user
	view.ActiveRole = role
	tokens, err := u.start(&view)
	if err != nil {
		return nil, errors.New("gagal menerbitkan token sesi peran")
	}

	return &model.AuthResponse{
		User:   &view,
		Tokens: tokens,
	}, nil
}
