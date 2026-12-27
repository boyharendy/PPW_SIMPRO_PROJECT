package middleware

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
)

// AuditSink menyimpan satu baris log audit.
type AuditSink func(*model.AuditLog) error

// actionLabels memetakan segmen akhir rute ke nama aksi yang mudah dibaca di log audit.
var actionLabels = map[string]string{
	"approve":           "PERSETUJUAN",
	"verify":            "VERIFIKASI",
	"ratify":            "PENGESAHAN",
	"decision":          "KEPUTUSAN_VERSI",
	"close":             "PENUTUPAN",
	"submit":            "PENGAJUAN",
	"review":            "TINJAUAN",
	"complete":          "PENYELESAIAN_REVIEW",
	"resolve":           "PENYELESAIAN",
	"dispositions":      "DISPOSISI",
	"forward-satgas":    "PENERUSAN_SATGAS",
	"void":              "PEMBATALAN_RESPONS",
	"status":            "PERUBAHAN_STATUS",
	"confirm":           "KONFIRMASI",
	"cancel":            "PEMBATALAN",
	"activate":          "AKTIVASI",
	"archive":           "PENGARSIPAN",
	"report":            "PELAPORAN",
	"assign-reviewer":   "PENETAPAN_REVIEWER",
	"assign-reviewers":  "PENETAPAN_REVIEWER",
	"verifier":          "PENETAPAN_VERIFIKATOR",
	"verifikator":       "PENETAPAN_VERIFIKATOR",
	"dosen-wali":        "PENETAPAN_DOSEN_WALI",
	"realizations":      "PENCATATAN_REALISASI",
	"manual-responses":  "INPUT_MANUAL",
	"improvement-plans": "RENCANA_PERBAIKAN",
	"send":              "PENGIRIMAN",
	"remind":            "PENGINGAT",
	"resend":            "KIRIM_ULANG",
}

// skipAudit: rute yang sengaja tidak dicatat. "permit" = izin aduan anonim: mencatat siapa
// yang meminta izin dan kapan dapat dipakai untuk mengaitkan mahasiswa dengan aduannya.
var skipAudit = map[string]bool{"permit": true}

type captureWriter struct {
	gin.ResponseWriter
	buf bytes.Buffer
}

func (w *captureWriter) Write(b []byte) (int, error) {
	if w.buf.Len() < 64*1024 {
		w.buf.Write(b)
	}
	return w.ResponseWriter.Write(b)
}

// AuditTrail mencatat setiap permintaan yang mengubah data (POST/PUT/PATCH/DELETE) dan berhasil
// pada satu modul ke log audit: pelaku, peran, aksi, entitas, dan status baru.
// Dipakai pada mode lokal/in-memory; pada PostgreSQL pencatatan dilakukan trigger database
// (migrasi 20261215_audit_status_modul_7_13.sql) yang juga menyimpan status lama.
func AuditTrail(modul string, sink AuditSink) gin.HandlerFunc {
	return func(c *gin.Context) {
		if sink == nil || c.Request.Method == http.MethodGet || c.Request.Method == http.MethodHead || c.Request.Method == http.MethodOptions {
			c.Next()
			return
		}
		segment := lastStaticSegment(c.FullPath())
		if skipAudit[segment] {
			c.Next()
			return
		}

		w := &captureWriter{ResponseWriter: c.Writer}
		c.Writer = w
		c.Next()

		if c.Writer.Status() >= 400 {
			return
		}
		aksi := actionLabels[segment]
		if aksi == "" {
			switch c.Request.Method {
			case http.MethodPost:
				aksi = "PEMBUATAN"
			case http.MethodDelete:
				aksi = "PENGHAPUSAN"
			default:
				aksi = "PEMBARUAN"
			}
		}

		entityID, statusBaru := responseEntity(w.buf.Bytes())
		for _, key := range []string{"id", "reviewId", "stageId", "planId", "classId", "nomor"} {
			if v := c.Param(key); v != "" {
				entityID = v
				break
			}
		}

		data := map[string]interface{}{"peran": string(ActiveRole(c)), "rute": c.Request.Method + " " + c.FullPath()}
		if statusBaru != "" {
			data["status"] = statusBaru
		}
		_ = sink(&model.AuditLog{
			UserID:    c.GetString(CtxUserID),
			NamaUser:  c.GetString(CtxUserEmail),
			Aksi:      aksi,
			Tabel:     modul,
			RecordID:  entityID,
			DataBaru:  data,
			CreatedAt: time.Now(),
		})
	}
}

// lastStaticSegment mengambil segmen rute terakhir yang bukan parameter (":id").
func lastStaticSegment(fullPath string) string {
	parts := strings.Split(strings.Trim(fullPath, "/"), "/")
	for i := len(parts) - 1; i >= 0; i-- {
		if parts[i] != "" && !strings.HasPrefix(parts[i], ":") {
			return parts[i]
		}
	}
	return ""
}

// responseEntity membaca id dan status dari respons standar {"data": {...}} bila ada.
func responseEntity(body []byte) (id, status string) {
	var env struct {
		Data json.RawMessage `json:"data"`
	}
	if json.Unmarshal(body, &env) != nil || len(env.Data) == 0 {
		return "", ""
	}
	var obj map[string]interface{}
	if json.Unmarshal(env.Data, &obj) != nil {
		return "", ""
	}
	if v, ok := obj["id"].(string); ok {
		id = v
	}
	if v, ok := obj["status"].(string); ok {
		status = v
	}
	return id, status
}
