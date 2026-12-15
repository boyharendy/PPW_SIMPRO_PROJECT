package handler

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/pkg/export"
	"simpro-backend/pkg/response"
)

// Batas permintaan render ekspor: cukup untuk rekap satu tahun akademik, tetapi
// mencegah endpoint dipakai sebagai pembangkit berkas besar sembarangan.
const (
	exportRenderMaxBody  = 2 << 20
	exportRenderMaxRows  = 5000
	exportRenderMaxCols  = 50
	exportRenderMaxCell  = 2000
	exportRenderMaxTitle = 200
)

var exportFilenameUnsafe = regexp.MustCompile(`[^a-z0-9-]+`)

type exportRenderRequest struct {
	Format   string     `json:"format"`
	Filename string     `json:"filename"`
	Rows     [][]string `json:"rows"`
}

// RenderExport (POST /exports/render) mengubah tabel rekap yang sedang dilihat pengguna menjadi
// berkas .xlsx atau .pdf. Dipakai untuk rekap lingkup milik sendiri (mis. Dosen) yang
// disusun di frontend dari data yang sudah dibatasi per pengguna: server hanya mengubah format
// baris yang dikirim, tidak membaca data apa pun, sehingga tidak membuka akses baru.
func RenderExport(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, exportRenderMaxBody)
	var req exportRenderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format permintaan ekspor tidak valid", nil)
		return
	}
	format := strings.ToLower(strings.TrimSpace(req.Format))
	if format != export.FormatXLSX && format != export.FormatPDF {
		response.BadRequest(c, "Format ekspor harus xlsx atau pdf", nil)
		return
	}
	if len(req.Rows) == 0 || len(req.Rows) > exportRenderMaxRows {
		response.BadRequest(c, fmt.Sprintf("Jumlah baris ekspor harus 1–%d", exportRenderMaxRows), nil)
		return
	}
	for _, row := range req.Rows {
		if len(row) > exportRenderMaxCols {
			response.BadRequest(c, fmt.Sprintf("Jumlah kolom ekspor maksimal %d", exportRenderMaxCols), nil)
			return
		}
		for _, cell := range row {
			if len(cell) > exportRenderMaxCell {
				response.BadRequest(c, "Isi sel ekspor terlalu panjang", nil)
				return
			}
		}
	}
	if len(req.Rows[0]) > 0 && len(req.Rows[0][0]) > exportRenderMaxTitle {
		req.Rows[0][0] = req.Rows[0][0][:exportRenderMaxTitle]
	}

	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	if err := w.WriteAll(req.Rows); err != nil {
		response.BadRequest(c, "Data ekspor tidak dapat diproses", nil)
		return
	}
	out, err := export.RenderReport(format, safeExportFilename(req.Filename), buf.Bytes())
	if err != nil {
		response.InternalServerError(c, "Gagal membuat berkas ekspor")
		return
	}
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", out.Filename))
	c.Header("Cache-Control", "no-store")
	c.Data(http.StatusOK, out.ContentType, out.Data)
}

func safeExportFilename(name string) string {
	name = strings.Trim(exportFilenameUnsafe.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if name == "" {
		return "rekap-simpro"
	}
	if len(name) > 80 {
		name = name[:80]
	}
	return name
}
