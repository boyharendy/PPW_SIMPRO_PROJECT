package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/config"
	"simpro-backend/pkg/response"
)

type HealthHandler struct {
	storage string
}

func NewHealthHandler(cfg *config.Config) *HealthHandler {
	if cfg != nil && cfg.Local() && !cfg.LocalSupabase() {
		return &HealthHandler{storage: "memory"}
	}
	return &HealthHandler{storage: "supabase"}
}

func (h *HealthHandler) Health(c *gin.Context) {
	response.Success(c, http.StatusOK, "Backend SIMPRO aktif", gin.H{"service": "simpro-backend", "status": "healthy", "storage": h.storage})
}
