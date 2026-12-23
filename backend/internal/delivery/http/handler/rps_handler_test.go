package handler

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestRpsHandlerUpdatePermissionsAndStatusGuards(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := repository.NewMemoryRpsRepository()
	uc := usecase.NewRpsUsecase(repo)
	h := NewRpsHandler(uc)

	checklist := func(hasil string) []*model.RpsReviewItem {
		var items []*model.RpsReviewItem
		for _, k := range []string{model.RpsKomponenCplCpmk, model.RpsKomponenBahanKajian, model.RpsKomponenMetode, model.RpsKomponenPenilaian, model.RpsKomponenReferensi} {
			items = append(items, &model.RpsReviewItem{Komponen: k, Hasil: hasil, Catatan: "catatan"})
		}
		return items
	}

	created, err := uc.CreateSubmission("dosen-1", &model.RpsSubmission{
		CourseID:          "course-si301",
		CourseName:        "Rekayasa Perangkat Lunak",
		AcademicPeriodID:  "period-2025-ganjil",
		TahunAkademik:     "2025/2026",
		DosenPengampuNama: "Ir. Hendra Wijaya, M.Sc.",
		DokumenURL:        "/uploads/rps/RPS_SI301_v1.pdf",
		CatatanPengaju:    "Versi awal",
	})
	if err != nil {
		t.Fatalf("CreateSubmission failed: %v", err)
	}
	if err := uc.SubmitForReview(created.ID); err != nil {
		t.Fatalf("SubmitForReview failed: %v", err)
	}

	sendUpdate := func(method, actorID string, role model.Role, url, catatan string) *httptest.ResponseRecorder {
		body := `{"course_id":"course-si302","academic_period_id":"period-2025-genap","dokumen_url":"` + url + `","catatan_pengaju":"` + catatan + `"}`
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(method, "/api/v1/rps/"+created.ID, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: created.ID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, role)
		h.UpdateSubmission(c)
		return rec
	}

	// Author DOSEN editing on DIAJUKAN via PUT -> 200 OK
	if rec := sendUpdate(http.MethodPut, "dosen-1", model.RoleDosen, "/uploads/rps/v2.pdf", "Revisi Dosen"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for author PUT, got %d: %s", rec.Code, rec.Body.String())
	}

	// KAPRODI correcting via PATCH -> 200 OK
	if rec := sendUpdate(http.MethodPatch, "kaprodi-1", model.RoleKaprodi, "/uploads/rps/v3.pdf", "Koreksi Kaprodi"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Kaprodi PATCH, got %d: %s", rec.Code, rec.Body.String())
	}

	// ADMIN_PRODI correcting via PUT -> 200 OK
	if rec := sendUpdate(http.MethodPut, "admin-1", model.RoleAdminProdi, "/uploads/rps/v4.pdf", "Koreksi Admin Prodi"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Admin Prodi PUT, got %d: %s", rec.Code, rec.Body.String())
	}

	// Unrelated DOSEN -> 403 Forbidden
	if rec := sendUpdate(http.MethodPut, "dosen-other", model.RoleDosen, "/uploads/rps/unauth.pdf", "Tidak Berwenang"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer, got %d: %s", rec.Code, rec.Body.String())
	}

	// Move to DIREVIEW -> 403 Forbidden even for author, Kaprodi, Admin Prodi
	if err := uc.AssignReviewers(created.ID, []string{"dosen-reviewer-1"}); err != nil {
		t.Fatalf("AssignReviewers failed: %v", err)
	}
	if rec := sendUpdate(http.MethodPut, "dosen-1", model.RoleDosen, "/uploads/rps/blocked.pdf", "Blocked"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on DIREVIEW for author, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendUpdate(http.MethodPatch, "kaprodi-1", model.RoleKaprodi, "/uploads/rps/blocked.pdf", "Blocked"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on DIREVIEW for Kaprodi, got %d: %s", rec.Code, rec.Body.String())
	}

	// Move to PERLU_REVISI -> author allowed again (200 OK)
	if err := uc.ReviewSubmissionWithChecklist(created.ID, "dosen-reviewer-1", "Perlu perbaikan", "PERLU_REVISI", checklist("PERLU_PERBAIKAN")); err != nil {
		t.Fatalf("ReviewSubmission PERLU_REVISI failed: %v", err)
	}
	if rec := sendUpdate(http.MethodPut, "dosen-1", model.RoleDosen, "/uploads/rps/v5.pdf", "Perbaikan selesai"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on PERLU_REVISI for author, got %d: %s", rec.Code, rec.Body.String())
	}

	// Resubmit, re-assign reviewer, and move to DISETUJUI -> 403 Forbidden
	if err := uc.SubmitForReview(created.ID); err != nil {
		t.Fatalf("SubmitForReview after revision failed: %v", err)
	}
	if err := uc.AssignReviewers(created.ID, []string{"dosen-reviewer-1"}); err != nil {
		t.Fatalf("AssignReviewers after revision failed: %v", err)
	}
	if err := uc.ReviewSubmissionWithChecklist(created.ID, "dosen-reviewer-1", "Disetujui", "DISETUJUI", checklist("SESUAI")); err != nil {
		t.Fatalf("ReviewSubmission DISETUJUI failed: %v", err)
	}
	if rec := sendUpdate(http.MethodPut, "dosen-1", model.RoleDosen, "/uploads/rps/blocked2.pdf", "Blocked"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on DISETUJUI for author, got %d: %s", rec.Code, rec.Body.String())
	}

	// Move to DISAHKAN -> 403 Forbidden
	if err := uc.RatifySubmission(created.ID); err != nil {
		t.Fatalf("RatifySubmission failed: %v", err)
	}
	if rec := sendUpdate(http.MethodPut, "kaprodi-1", model.RoleKaprodi, "/uploads/rps/blocked3.pdf", "Blocked"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on DISAHKAN for Kaprodi, got %d: %s", rec.Code, rec.Body.String())
	}
}
