package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
)

func auditRouter(logs *[]*model.AuditLog) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	sink := func(l *model.AuditLog) error { *logs = append(*logs, l); return nil }
	g := r.Group("/trips", func(c *gin.Context) { c.Set(CtxUserID, "u-kaprodi"); c.Next() }, AuditTrail("perjalanan_dinas", sink))
	g.POST("/:id/approve", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"success": true, "data": gin.H{"id": c.Param("id"), "status": "DISETUJUI"}})
	})
	g.POST("/:id/fail", func(c *gin.Context) { c.JSON(http.StatusBadRequest, gin.H{"success": false}) })
	g.GET("/:id", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"data": gin.H{"id": c.Param("id")}}) })
	a := r.Group("/aduan", AuditTrail("aduan", sink))
	a.POST("/permit", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"data": gin.H{"token": "x"}}) })
	return r
}

func TestAuditTrailMencatatPersetujuan(t *testing.T) {
	var logs []*model.AuditLog
	r := auditRouter(&logs)

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/trips/trip-9/approve", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d", w.Code)
	}
	if len(logs) != 1 {
		t.Fatalf("want 1 audit log, got %d", len(logs))
	}
	l := logs[0]
	if l.Aksi != "PERSETUJUAN" || l.Tabel != "perjalanan_dinas" || l.RecordID != "trip-9" || l.UserID != "u-kaprodi" {
		t.Errorf("isi log salah: %+v", l)
	}
	if l.DataBaru["status"] != "DISETUJUI" {
		t.Errorf("status baru tidak tercatat: %+v", l.DataBaru)
	}
}

func TestAuditTrailAbaikanGetGagalDanIzinAnonim(t *testing.T) {
	var logs []*model.AuditLog
	r := auditRouter(&logs)

	for _, req := range []*http.Request{
		httptest.NewRequest(http.MethodGet, "/trips/trip-9", nil),
		httptest.NewRequest(http.MethodPost, "/trips/trip-9/fail", nil),
		httptest.NewRequest(http.MethodPost, "/aduan/permit", nil),
	} {
		r.ServeHTTP(httptest.NewRecorder(), req)
	}
	if len(logs) != 0 {
		t.Fatalf("GET, permintaan gagal, dan izin aduan anonim tidak boleh dicatat; got %d log: %+v", len(logs), logs[0])
	}
}
