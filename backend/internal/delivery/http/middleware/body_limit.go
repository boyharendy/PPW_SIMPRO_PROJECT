package middleware

import (
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/pkg/response"
)

// LimitBody membatasi ukuran isi permintaan. Permintaan yang jelas terlalu besar
// (Content-Length) langsung ditolak 413; sisanya dibatasi saat dibaca.
func LimitBody(maxBytes int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.ContentLength > maxBytes {
			response.Error(c, http.StatusRequestEntityTooLarge,
				fmt.Sprintf("Ukuran data terlalu besar (maksimal %d MB). Perkecil berkas lampiran.", maxBytes>>20), "PAYLOAD_TOO_LARGE", nil)
			c.Abort()
			return
		}
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
		}
		c.Next()
	}
}
