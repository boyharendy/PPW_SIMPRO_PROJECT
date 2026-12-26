package model

import (
	"errors"
	"unicode/utf8"
)

type LoginRequest struct {
	Username string `json:"username" binding:"required"`
	Password string `json:"password" binding:"required,min=6"`
}

type RegisterRequest struct {
	NamaLengkap string `json:"nama_lengkap" binding:"required"`
	Email       string `json:"email" binding:"required,email"`
	Password    string `json:"password" binding:"required,min=6"`
}

type ChangePasswordRequest struct {
	Current string `json:"password_lama" binding:"required"`
	New     string `json:"password_baru" binding:"required"`
	Code    string `json:"kode"` // Kosong = minta kode dikirim ke Gmail yang dikaitkan
}

type LinkGmailRequest struct {
	Gmail    string `json:"gmail" binding:"required"`
	Password string `json:"password_lama" binding:"required"`
	Code     string `json:"kode"` // Kosong = minta kode dikirim ke alamat itu
}

// CodeSent memberi tahu bahwa perubahan menunggu kode yang baru dikirim.
type CodeSent struct {
	CodeRequired bool   `json:"perlu_kode"`
	Gmail        string `json:"gmail"` // Disamarkan
}

// LoginAccount adalah data login pemilik sesi. Username tidak dapat diubah.
type LoginAccount struct {
	Username string
	Gmail    string
}

// Kesalahan ganti kata sandi yang aman ditampilkan ke pengguna.
var (
	ErrNoPassword       = errors.New("akun ini belum memakai kata sandi")
	ErrWrongPassword    = errors.New("kata sandi saat ini salah")
	ErrPasswordLength   = errors.New("kata sandi baru harus 8 sampai 72 karakter")
	ErrPasswordSame     = errors.New("kata sandi baru harus berbeda dari yang sekarang")
	ErrPasswordRejected = errors.New("kata sandi baru ditolak, coba gunakan yang lebih kuat")
	ErrGmailInvalid     = errors.New("alamat Gmail tidak benar")
	ErrMailOff          = errors.New("pengiriman email belum diatur di server")
	ErrMailFailed       = errors.New("email gagal dikirim")
	ErrCodeTooSoon      = errors.New("kode baru saja dikirim")
	ErrCodeWrong        = errors.New("kode salah")
	ErrCodeExpired      = errors.New("kode sudah tidak berlaku")
)

// Validate memeriksa kata sandi baru; 72 byte adalah batas bcrypt.
func (r ChangePasswordRequest) Validate() error {
	if utf8.RuneCountInString(r.New) < 8 || len(r.New) > 72 {
		return ErrPasswordLength
	}
	if r.New == r.Current {
		return ErrPasswordSame
	}
	return nil
}

type SwitchRoleRequest struct {
	Role Role `json:"role" binding:"required"`
}

type RefreshTokenRequest struct {
	RefreshToken string `json:"refresh_token" binding:"required"`
}

type AuthTokens struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token,omitempty"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int64  `json:"expires_in"` // seconds
}

type AuthResponse struct {
	User   *User       `json:"user"`
	Tokens *AuthTokens `json:"tokens"`
}
