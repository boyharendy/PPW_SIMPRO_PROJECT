package handler

import (
	"strconv"

	"github.com/gin-gonic/gin"
)

// paginationQuery reads ?page= and ?limit= and normalizes them so the
// pagination meta never divides by zero: a missing, non-numeric or
// non-positive page becomes 1, and such a limit becomes defaultLimit.
func paginationQuery(c *gin.Context, defaultLimit int) (page, limit int) {
	page, err := strconv.Atoi(c.Query("page"))
	if err != nil || page < 1 {
		page = 1
	}
	limit, err = strconv.Atoi(c.Query("limit"))
	if err != nil || limit < 1 {
		limit = defaultLimit
	}
	return page, limit
}
