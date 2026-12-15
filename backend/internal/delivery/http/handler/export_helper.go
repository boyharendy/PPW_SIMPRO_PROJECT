package handler

import (
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/pkg/export"
	"simpro-backend/pkg/response"
)

// sendExport mengirim laporan sebagai berkas bila klien meminta ?format=csv|xlsx|pdf.
// Mengembalikan false bila tidak ada permintaan ekspor, sehingga handler lanjut mengirim JSON.
func sendExport(c *gin.Context, baseName string, csvData []byte) bool {
	format := c.Query("format")
	if !export.IsExportFormat(format) {
		return false
	}
	out, err := export.RenderReport(format, baseName, csvData)
	if err != nil {
		response.InternalServerError(c, "Gagal membuat berkas ekspor")
		return true
	}
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", out.Filename))
	c.Header("Cache-Control", "no-store")
	c.Data(http.StatusOK, out.ContentType, out.Data)
	return true
}
