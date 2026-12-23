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

func TestTripHandlerUpdateSubmittedTripPermissions(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tripRepo := repository.NewMemoryTripRepository()
	rkaRepo := repository.NewMemoryRkaRepository()
	tripUC := usecase.NewTripUsecase(tripRepo, rkaRepo)
	h := NewTripHandler(tripUC)

	created, err := tripUC.CreateTrip("dosen-1", &model.TravelOrder{
		Tujuan:           "Jakarta",
		Keperluan:        "Konferensi",
		TanggalBerangkat: "2026-12-22",
		TanggalKembali:   "2026-12-24",
		SumberDana:       "HIBAH",
		Members:          []*model.TravelMember{{UserID: "dosen-1", PeranTugas: "KETUA_ROMBONGAN"}},
		Costs: []*model.TravelCost{
			{Komponen: "TRANSPORTASI", NominalEstimasi: 1000000},
			{Komponen: "AKOMODASI", NominalEstimasi: 1000000},
			{Komponen: "UANG_HARIAN", NominalEstimasi: 500000},
		},
	})
	if err != nil {
		t.Fatalf("CreateTrip failed: %v", err)
	}
	if err := tripUC.SubmitTrip(created.ID); err != nil {
		t.Fatalf("SubmitTrip failed: %v", err)
	}

	sendUpdate := func(actorID string, role model.Role, tujuan string) *httptest.ResponseRecorder {
		payload := `{"tujuan":"` + tujuan + `","keperluan":"Konferensi Update","tanggal_berangkat":"2026-12-22","tanggal_kembali":"2026-12-25","sumber_dana":"HIBAH"}`
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodPut, "/api/v1/trips/"+created.ID, bytes.NewBufferString(payload))
		req.Header.Set("Content-Type", "application/json")
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: created.ID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, string(role))
		h.UpdateTrip(c)
		return rec
	}

	// Owner editing DIAJUKAN trip -> 200 OK
	if rec := sendUpdate("dosen-1", model.RoleDosen, "Bandung"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for owner editing DIAJUKAN trip, got %d: %s", rec.Code, rec.Body.String())
	}

	// Admin Prodi editing DIAJUKAN trip -> 200 OK
	if rec := sendUpdate("admin-1", model.RoleAdminProdi, "Surabaya"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Admin Prodi editing DIAJUKAN trip, got %d: %s", rec.Code, rec.Body.String())
	}

	// Kaprodi editing DIAJUKAN trip -> 200 OK
	if rec := sendUpdate("kaprodi-1", model.RoleKaprodi, "Yogyakarta"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Kaprodi editing DIAJUKAN trip, got %d: %s", rec.Code, rec.Body.String())
	}

	// Unrelated lecturer -> 403 Forbidden
	if rec := sendUpdate("dosen-other", model.RoleDosen, "Solo"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer, got %d: %s", rec.Code, rec.Body.String())
	}

	// Lead lecturer editing a DIAJUKAN trip originally created by Admin Prodi -> 200 OK
	adminTrip, err := tripUC.CreateTrip("a0000000-0000-0000-0000-000000000003", &model.TravelOrder{
		Tujuan:           "Semarang",
		Keperluan:        "Rapat Koordinasi",
		TanggalBerangkat: "2026-12-22",
		TanggalKembali:   "2026-12-24",
		SumberDana:       "HIBAH",
		Members: []*model.TravelMember{
			{UserID: "a0000000-0000-0000-0000-000000000004", NamaPeserta: "Ir. Hendra Wijaya, M.Sc.", PeranTugas: "KETUA_ROMBONGAN"},
		},
		Costs: []*model.TravelCost{
			{Komponen: "TRANSPORTASI", NominalEstimasi: 1000000},
			{Komponen: "AKOMODASI", NominalEstimasi: 1000000},
			{Komponen: "UANG_HARIAN", NominalEstimasi: 500000},
		},
	})
	if err != nil {
		t.Fatalf("CreateTrip by admin failed: %v", err)
	}
	if err := tripUC.SubmitTrip(adminTrip.ID); err != nil {
		t.Fatalf("SubmitTrip adminTrip failed: %v", err)
	}
	{
		payload := `{"tujuan":"Semarang Updated","keperluan":"Rapat Koordinasi","tanggal_berangkat":"2026-12-22","tanggal_kembali":"2026-12-24","sumber_dana":"HIBAH"}`
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodPut, "/api/v1/trips/"+adminTrip.ID, bytes.NewBufferString(payload))
		req.Header.Set("Content-Type", "application/json")
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: adminTrip.ID}}
		c.Set(middleware.CtxUserID, "a0000000-0000-0000-0000-000000000004")
		c.Set(middleware.CtxActiveRole, model.RoleDosen)
		c.Set("principal", &model.User{
			ID:          "a0000000-0000-0000-0000-000000000004",
			NamaLengkap: "Ir. Hendra Wijaya, M.Sc.",
			ActiveRole:  model.RoleDosen,
		})
		h.UpdateTrip(c)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for lead lecturer editing DIAJUKAN trip created by admin, got %d: %s", rec.Code, rec.Body.String())
		}
	}

	// After approval -> 403 Forbidden
	if err := tripUC.DecideTrip(created.ID, "kaprodi-1", model.TripDecision{
		Status:     model.TripStatusDisetujuiKaprodi,
		SuratTugas: "ST/009/2026",
	}); err != nil {
		t.Fatalf("DecideTrip failed: %v", err)
	}
	if rec := sendUpdate("dosen-1", model.RoleDosen, "Malang"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 after approval, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestTripHandlerDeletePermissionsAndStatusGuards(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tripRepo := repository.NewMemoryTripRepository()
	rkaRepo := repository.NewMemoryRkaRepository()
	tripUC := usecase.NewTripUsecase(tripRepo, rkaRepo)
	h := NewTripHandler(tripUC)

	newTrip := func(creatorID, tujuan string, submit bool) *model.TravelOrder {
		created, err := tripUC.CreateTrip(creatorID, &model.TravelOrder{
			Tujuan:           tujuan,
			Keperluan:        "Seminar Nasional",
			TanggalBerangkat: "2026-12-22",
			TanggalKembali:   "2026-12-24",
			SumberDana:       "HIBAH",
			Members:          []*model.TravelMember{{UserID: creatorID, PeranTugas: "KETUA_ROMBONGAN"}},
			Costs: []*model.TravelCost{
				{Komponen: "TRANSPORTASI", NominalEstimasi: 1000000},
				{Komponen: "AKOMODASI", NominalEstimasi: 1000000},
				{Komponen: "UANG_HARIAN", NominalEstimasi: 500000},
			},
		})
		if err != nil {
			t.Fatalf("CreateTrip failed: %v", err)
		}
		if submit {
			if err := tripUC.SubmitTrip(created.ID); err != nil {
				t.Fatalf("SubmitTrip failed: %v", err)
			}
		}
		return created
	}

	sendDelete := func(tripID, actorID string, role model.Role) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodDelete, "/api/v1/trips/"+tripID, nil)
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: tripID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, role)
		h.DeleteTrip(c)
		return rec
	}

	// 1. Unrelated lecturer cannot delete DIAJUKAN trip (403), owner can (200)
	t1 := newTrip("dosen-1", "Bandung", true)
	if rec := sendDelete(t1.ID, "dosen-other", model.RoleDosen); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer deleting DIAJUKAN trip, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(t1.ID, "dosen-1", model.RoleDosen); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for owner deleting DIAJUKAN trip, got %d: %s", rec.Code, rec.Body.String())
	}

	// 2. Kaprodi can delete PERLU_REVISI trip without surat tugas/realization (200)
	t2 := newTrip("dosen-1", "Semarang", true)
	if err := tripUC.DecideTrip(t2.ID, "kaprodi-1", model.TripDecision{
		Status:  model.TripStatusPerluRevisi,
		Catatan: "Lengkapi rincian akomodasi",
	}); err != nil {
		t.Fatalf("DecideTrip PERLU_REVISI failed: %v", err)
	}
	if rec := sendDelete(t2.ID, "kaprodi-1", model.RoleKaprodi); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Kaprodi deleting PERLU_REVISI trip, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Approved trip (DISETUJUI_KAPRODI + surat tugas) cannot be deleted (403)
	t3 := newTrip("dosen-1", "Surabaya", true)
	if err := tripUC.DecideTrip(t3.ID, "kaprodi-1", model.TripDecision{
		Status:     model.TripStatusDisetujuiKaprodi,
		SuratTugas: "ST/123/2026",
	}); err != nil {
		t.Fatalf("DecideTrip DISETUJUI failed: %v", err)
	}
	if rec := sendDelete(t3.ID, "dosen-1", model.RoleDosen); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 deleting approved trip, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(t3.ID, "kaprodi-1", model.RoleKaprodi); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for Kaprodi deleting approved trip, got %d: %s", rec.Code, rec.Body.String())
	}

	// 4. Rejected trip (DITOLAK) cannot be deleted (403)
	t4 := newTrip("dosen-1", "Malang", true)
	if err := tripUC.DecideTrip(t4.ID, "kaprodi-1", model.TripDecision{
		Status:  model.TripStatusDitolak,
		Catatan: "Anggaran belum tersedia",
	}); err != nil {
		t.Fatalf("DecideTrip DITOLAK failed: %v", err)
	}
	if rec := sendDelete(t4.ID, "admin-1", model.RoleAdminProdi); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 deleting rejected trip, got %d: %s", rec.Code, rec.Body.String())
	}
}
