package handler

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type AdminHandler struct {
	usecase usecase.AdminUsecase
}

func NewAdminHandler(uc usecase.AdminUsecase) *AdminHandler {
	return &AdminHandler{usecase: uc}
}

func (h *AdminHandler) GetSettings(c *gin.Context) {
	settings, err := h.usecase.GetSettings()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil pengaturan sistem: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Pengaturan sistem berhasil diambil", settings)
}

func (h *AdminHandler) UpdateSetting(c *gin.Context) {
	key := c.Param("key")

	activeRole := middleware.NormalizeRole(middleware.ActiveRole(c))
	if activeRole == model.RoleAdminProdi && key != "max_upload_mb" {
		response.Forbidden(c, "Akses ditolak: Admin Prodi hanya memiliki hak akses mengubah batasan unggahan (max_upload_mb)")
		return
	}

	var req struct {
		Value string `json:"value" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Nilai konfigurasi (value) wajib diisi", err.Error())
		return
	}
	if err := h.usecase.UpdateSetting(key, req.Value); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Pengaturan sistem berhasil diperbarui", nil)
}

func (h *AdminHandler) GetUserRoles(c *gin.Context) {
	roles, err := h.usecase.GetUserRoles()
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil daftar peran pengguna: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar penugasan peran khusus berhasil diambil", roles)
}

func (h *AdminHandler) AssignUserRole(c *gin.Context) {
	var req model.UserRoleAssignment
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data penugasan peran tidak valid", err.Error())
		return
	}
	actorID := c.GetString(middleware.CtxUserID)
	actorRole := middleware.NormalizeRole(middleware.ActiveRole(c))
	if err := h.usecase.AssignUserRoleByActor(actorID, actorRole, &req); err != nil {
		if errors.Is(err, usecase.ErrForbiddenRoleAction) {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Peran pengguna berhasil ditetapkan", req)
}

func (h *AdminHandler) RevokeUserRole(c *gin.Context) {
	id := c.Param("id")
	actorID := c.GetString(middleware.CtxUserID)
	actorRole := middleware.NormalizeRole(middleware.ActiveRole(c))
	if err := h.usecase.RevokeUserRoleByActor(actorID, actorRole, id); err != nil {
		if errors.Is(err, usecase.ErrForbiddenRoleAction) {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Peran pengguna berhasil dicabut", nil)
}

// ListAccounts returns registered accounts with every role they hold.
func (h *AdminHandler) ListAccounts(c *gin.Context) {
	actorRole := middleware.NormalizeRole(middleware.ActiveRole(c))
	accounts, err := h.usecase.ListAccounts(actorRole, c.Query("search"))
	if err != nil {
		if errors.Is(err, usecase.ErrForbiddenRoleAction) {
			response.Forbidden(c, err.Error())
			return
		}
		response.InternalServerError(c, "Gagal mengambil daftar akun: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar akun berhasil diambil", accounts)
}

// SetAccountRoles replaces the full role list of one account.
func (h *AdminHandler) SetAccountRoles(c *gin.Context) {
	var req model.AccountRolesUpdate
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data peran akun tidak valid", err.Error())
		return
	}
	actorID := c.GetString(middleware.CtxUserID)
	actorRole := middleware.NormalizeRole(middleware.ActiveRole(c))
	account, err := h.usecase.SetAccountRoles(actorID, actorRole, c.Param("id"), req)
	if err != nil {
		if errors.Is(err, usecase.ErrForbiddenRoleAction) {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Peran akun berhasil diperbarui", account)
}

// ReplaceKaprodi moves the Kaprodi position to another lecturer account.
func (h *AdminHandler) ReplaceKaprodi(c *gin.Context) {
	var req struct {
		UserID string `json:"user_id" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Dosen pengganti wajib dipilih", nil)
		return
	}
	actorRole := middleware.NormalizeRole(middleware.ActiveRole(c))
	account, err := h.usecase.ReplaceKaprodi(c.GetString(middleware.CtxUserID), actorRole, req.UserID)
	if err != nil {
		if errors.Is(err, usecase.ErrForbiddenRoleAction) {
			response.Forbidden(c, err.Error())
			return
		}
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Kaprodi berhasil diganti", account)
}

func (h *AdminHandler) GetAuditLogs(c *gin.Context) {
	page, limit := paginationQuery(c, 20)

	logs, total, err := h.usecase.GetAuditLogs(page, limit)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil log audit: "+err.Error())
		return
	}

	totalPages := (total + limit - 1) / limit
	meta := &response.PaginationMeta{
		Page:         page,
		Limit:        limit,
		TotalRecords: total,
		TotalPages:   totalPages,
		HasNext:      page < totalPages,
		HasPrev:      page > 1,
	}

	response.SuccessWithMeta(c, http.StatusOK, "Log audit sistem berhasil diambil", logs, meta)
}

func (h *AdminHandler) RunScheduler(c *gin.Context) {
	results := h.usecase.RunSchedulerJobs()
	response.Success(c, http.StatusOK, "Batch scheduler 07:00 WIB berhasil dijalankan", results)
}

