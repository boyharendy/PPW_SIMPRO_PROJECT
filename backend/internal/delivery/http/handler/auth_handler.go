package handler

import (
	"context"
	"errors"
	"net/http"
	"simpro-backend/internal/identity"
	"strings"

	"github.com/gin-gonic/gin"

	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type AuthHandler struct {
	authUsecase usecase.AuthUsecase
	provider    *identity.Provider
}

func NewAuthHandler(authUsecase usecase.AuthUsecase) *AuthHandler {
	return &AuthHandler{authUsecase: authUsecase}
}

func NewCloudAuthHandler(p *identity.Provider) *AuthHandler { return &AuthHandler{provider: p} }

// cloud menyatakan sesi dikelola Supabase Auth, bukan akun lokal dalam memori.
func (h *AuthHandler) cloud() bool { return h.provider != nil }

func bearer(c *gin.Context) string {
	_, v, _ := strings.Cut(c.GetHeader("Authorization"), " ")
	return v
}
func (h *AuthHandler) Authenticate(ctx context.Context, token string) (*model.User, error) {
	if !h.cloud() {
		return h.authUsecase.Authenticate(token)
	}
	return h.provider.Authenticate(ctx, token)
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req model.LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Isi username dan kata sandi dengan benar.", nil)
		return
	}

	var res *model.AuthResponse
	var err error
	if h.provider != nil {
		res, err = h.provider.Login(c.Request.Context(), &req)
	} else {
		res, err = h.authUsecase.Login(&req)
	}
	switch {
	case errors.Is(err, identity.ErrNoAccess):
		response.Forbidden(c, "Akun Anda belum diberi akses ke SIMPRO. Hubungi Admin Prodi.")
		return
	case errors.Is(err, identity.ErrUnavailable):
		response.Error(c, http.StatusServiceUnavailable, "Layanan masuk sedang sibuk. Coba lagi beberapa saat.", "SERVICE_UNAVAILABLE", nil)
		return
	case err != nil:
		response.Unauthorized(c, "Username atau kata sandi salah.")
		return
	}

	response.Success(c, http.StatusOK, "Login berhasil", res)
}

func (h *AuthHandler) Register(c *gin.Context) {
	var req model.RegisterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Data registrasi tidak lengkap atau tidak valid", err.Error())
		return
	}

	if h.provider != nil {
		if err := h.provider.Register(c.Request.Context(), &req); err != nil {
			response.BadRequest(c, "Registrasi gagal", nil)
			return
		}
		response.Success(c, http.StatusAccepted, "Periksa email dan tunggu aktivasi profil prodi", nil)
		return
	}
	res, err := h.authUsecase.Register(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}

	response.Success(c, http.StatusCreated, "Registrasi berhasil", res)
}

func (h *AuthHandler) Me(c *gin.Context) {
	user, ok := c.Get("principal")
	if !ok {
		response.Unauthorized(c, "Sesi tidak valid")
		return
	}
	response.Success(c, http.StatusOK, "Data profil berhasil diambil", user)
}

// RoleSession membuat sesi peran untuk pengujian otomatis; rutenya hanya ada pada SERVER_ENV=test.
func (h *AuthHandler) RoleSession(c *gin.Context) {
	var req model.SwitchRoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Pilihan role tidak valid", err.Error())
		return
	}
	if h.authUsecase == nil {
		response.Forbidden(c, "Mode sesi otomatis tidak tersedia")
		return
	}
	res, err := h.authUsecase.RoleSession(req.Role)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Sesi peran aktif berhasil dibuat", res)
}

func (h *AuthHandler) SwitchRole(c *gin.Context) {

	var req model.SwitchRoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Pilihan role tidak valid", err.Error())
		return
	}

	var res *model.AuthResponse
	var err error
	if h.cloud() {
		res, err = h.provider.Switch(c.Request.Context(), bearer(c), req.Role)
	} else {
		res, err = h.authUsecase.SwitchRole(bearer(c), req.Role)
	}
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}

	response.Success(c, http.StatusOK, "Peran aktif berhasil diubah", res)
}

func (h *AuthHandler) RefreshToken(c *gin.Context) {
	var req model.RefreshTokenRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Refresh token wajib dikirim", err.Error())
		return
	}

	var tokens *model.AuthTokens
	var err error
	err = identity.ErrSession
	if h.authUsecase != nil {
		tokens, err = h.authUsecase.RefreshToken(req.RefreshToken)
	}
	if err != nil && h.provider != nil {
		tokens, err = h.provider.Refresh(c.Request.Context(), &req)
	}
	if errors.Is(err, identity.ErrUnavailable) {
		response.Error(c, http.StatusServiceUnavailable, "Layanan masuk sedang sibuk. Coba lagi beberapa saat.", "SERVICE_UNAVAILABLE", nil)
		return
	}
	if err != nil {
		response.Unauthorized(c, err.Error())
		return
	}

	response.Success(c, http.StatusOK, "Token berhasil diperbarui", tokens)
}

const ctxLoginAccount = "login_account"

// LoadLoginAccount menyertakan username dan Gmail bila akun masuk lewat Supabase Auth.
func (h *AuthHandler) LoadLoginAccount(c *gin.Context) {
	if h.cloud() {
		account, err := h.provider.Account(c.Request.Context(), bearer(c))
		if err != nil {
			response.Error(c, http.StatusServiceUnavailable, "Data login belum dapat dimuat. Coba lagi beberapa saat.", "SERVICE_UNAVAILABLE", nil)
			c.Abort()
			return
		}
		c.Set(ctxLoginAccount, account)
	}
	c.Next()
}

// ChangePassword mengganti kata sandi pemilik sesi. Kesalahan isian memakai 400, bukan 401,
// supaya frontend tidak menganggap sesinya berakhir.
func (h *AuthHandler) ChangePassword(c *gin.Context) {
	var req model.ChangePasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Kata sandi saat ini dan kata sandi baru wajib diisi.", nil)
		return
	}
	var sent *model.CodeSent
	err := req.Validate()
	if err == nil {
		if h.cloud() {
			sent, err = h.provider.ChangePassword(c.Request.Context(), bearer(c), &req)
		} else {
			err = h.authUsecase.ChangePassword(bearer(c), &req)
		}
	}
	respondAccountChange(c, sent, err, "Kata sandi berhasil diganti")
}

// LinkGmail mengaitkan Gmail ke akun yang sedang masuk. Username tidak ikut berubah.
func (h *AuthHandler) LinkGmail(c *gin.Context) {
	var req model.LinkGmailRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Isi alamat Gmail dan kata sandi Anda.", nil)
		return
	}
	if !h.cloud() {
		response.BadRequest(c, "Akun lokal dalam memori tidak bisa dikaitkan ke Gmail.", nil)
		return
	}
	sent, err := h.provider.LinkGmail(c.Request.Context(), bearer(c), &req)
	respondAccountChange(c, sent, err, "Gmail berhasil dikaitkan")
}

func respondAccountChange(c *gin.Context, sent *model.CodeSent, err error, done string) {
	switch {
	case err == nil && sent != nil:
		response.Success(c, http.StatusOK, "Kode sudah dikirim ke "+sent.Gmail, sent)
	case err == nil:
		response.Success(c, http.StatusOK, done, nil)
	case errors.Is(err, model.ErrGmailInvalid):
		response.BadRequest(c, "Alamat Gmail tidak benar.", nil)
	case errors.Is(err, model.ErrMailOff):
		response.Error(c, http.StatusConflict, "Pengiriman email belum diatur di server. Hubungi Admin Prodi.", "MAIL_OFF", nil)
	case errors.Is(err, model.ErrMailFailed):
		response.Error(c, http.StatusConflict, "Email kode gagal dikirim. Periksa alamatnya, lalu coba lagi.", "MAIL_FAILED", nil)
	case errors.Is(err, model.ErrCodeTooSoon):
		response.BadRequest(c, "Kode baru saja dikirim. Tunggu satu menit sebelum meminta lagi.", nil)
	case errors.Is(err, model.ErrCodeWrong):
		response.BadRequest(c, "Kode salah. Periksa kembali email Anda.", nil)
	case errors.Is(err, model.ErrCodeExpired):
		response.BadRequest(c, "Kode sudah tidak berlaku. Minta kode baru.", nil)
	case errors.Is(err, model.ErrNoPassword):
		response.BadRequest(c, "Akun ini belum memakai kata sandi.", nil)
	case errors.Is(err, model.ErrWrongPassword):
		response.BadRequest(c, "Kata sandi saat ini salah.", nil)
	case errors.Is(err, model.ErrPasswordLength):
		response.BadRequest(c, "Kata sandi baru harus 8 sampai 72 karakter.", nil)
	case errors.Is(err, model.ErrPasswordSame):
		response.BadRequest(c, "Kata sandi baru harus berbeda dari yang sekarang.", nil)
	case errors.Is(err, model.ErrPasswordRejected):
		response.BadRequest(c, "Kata sandi baru ditolak. Coba gunakan yang lebih kuat.", nil)
	default:
		response.InternalServerError(c, "Perubahan gagal disimpan. Coba lagi beberapa saat.")
	}
}

func (h *AuthHandler) Logout(c *gin.Context) {
	var err error
	if h.cloud() {
		err = h.provider.Logout(c.Request.Context(), bearer(c))
	} else {
		err = h.authUsecase.Logout(bearer(c))
	}
	if err != nil {
		response.Unauthorized(c, "Sesi tidak valid")
		return
	}
	response.Success(c, http.StatusOK, "Logout berhasil", nil)
}
