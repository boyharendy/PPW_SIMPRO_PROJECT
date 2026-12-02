package handler

import (
	"bytes"
	"context"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/storage"
	"simpro-backend/internal/usecase"
)

func TestTripHandlerAddProofOnDraftSupportsSupportingDocuments(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tripRepo := repository.NewMemoryTripRepository()
	rkaRepo := repository.NewMemoryRkaRepository()
	adminRepo := repository.NewMemoryAdminRepository()
	fileRepo := repository.NewMemoryAttachmentRepository()
	tripUC := usecase.NewTripUsecase(tripRepo, rkaRepo)
	fileUC := usecase.NewPrivateAttachments(context.Background(), fileRepo, adminRepo, storage.NewMemory("/api/v1"), nil)
	h := NewTripHandler(tripUC, fileUC)

	created, err := tripUC.CreateTrip("dosen-1", &model.TravelOrder{
		Tujuan:           "Medan",
		Keperluan:        "Pelatihan Kurikulum",
		TanggalBerangkat: "2026-12-10",
		TanggalKembali:   "2026-12-12",
		Costs: []*model.TravelCost{
			{Komponen: "TRANSPORTASI", NominalEstimasi: 100000},
			{Komponen: "AKOMODASI", NominalEstimasi: 100000},
			{Komponen: "UANG_HARIAN", NominalEstimasi: 100000},
		},
	})
	if err != nil {
		t.Fatalf("CreateTrip failed: %v", err)
	}

	makeUploadReq := func(actorID string, role model.Role, kategori string) *httptest.ResponseRecorder {
		var body bytes.Buffer
		w := multipart.NewWriter(&body)
		_ = w.WriteField("kategori", kategori)
		part, _ := w.CreateFormFile("file", "undangan.pdf")
		_, _ = part.Write([]byte("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"))
		_ = w.Close()

		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/trips/"+created.ID+"/proofs", &body)
		req.Header.Set("Content-Type", w.FormDataContentType())
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: created.ID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, string(role))
		h.AddProof(c)
		return rec
	}

	// Owner uploading DOKUMEN_PENDUKUNG while DRAFT must succeed
	rec := makeUploadReq("dosen-1", model.RoleDosen, "DOKUMEN_PENDUKUNG")
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 for draft supporting document, got %d: %s", rec.Code, rec.Body.String())
	}

	// Unrelated lecturer must be rejected (403 Forbidden)
	unauth := makeUploadReq("dosen-other", model.RoleDosen, "SURAT_UNDANGAN")
	if unauth.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer, got %d: %s", unauth.Code, unauth.Body.String())
	}
}
