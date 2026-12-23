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

func TestPerwalianHandlerUpdateAndDeleteGuards(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := repository.NewMemoryPerwalianRepository()
	uc := usecase.NewPerwalianUsecase(repo)
	h := NewPerwalianHandler(uc)

	createReport := func(kelas string, status model.PerwalianStatus) *model.ClassPerwalianReport {
		created, err := repo.Create(&model.ClassPerwalianReport{
			Kelas:              kelas,
			Angkatan:           2024,
			Semester:           "GANJIL",
			TahunAkademik:      "2024/2025",
			KetuaKelasNIM:      "220101001",
			KetuaKelasNama:     "Muhammad Farel",
			DosenWaliNama:      "Dr. Ahmad Fauzi, M.T.",
			KondisiUmum:        "Baik",
			KendalaAkademik:    "Tidak ada",
			KendalaNonAkademik: "Tidak ada",
			AspirasiMahasiswa:  "Tetap kondusif",
			Status:             status,
		})
		if err != nil {
			t.Fatalf("Create report failed: %v", err)
		}
		return created
	}

	sendUpdate := func(id string, role model.Role, body string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodPut, "/api/v1/perwalian/laporan/"+id, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: id}}
		c.Set(middleware.CtxUserID, "user-1")
		c.Set(middleware.CtxActiveRole, role)
		h.UpdateReport(c)
		return rec
	}

	sendDelete := func(id string, role model.Role) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodDelete, "/api/v1/perwalian/laporan/"+id, nil)
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: id}}
		c.Set(middleware.CtxUserID, "user-1")
		c.Set(middleware.CtxActiveRole, role)
		h.DeleteReport(c)
		return rec
	}

	// 1. KETUA_KELAS editing DRAF -> 200 OK
	r1 := createReport("IF-2022-A", model.PerwalianStatusDraf)
	if rec := sendUpdate(r1.ID, model.RoleKetuaKelas, `{"kelas":"IF-2022-A","angkatan":2022,"kondisi_umum":"Diperbarui","status":"TERKIRIM"}`); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for KETUA_KELAS updating DRAF, got %d: %s", rec.Code, rec.Body.String())
	}

	// 2. KETUA_KELAS editing TERKIRIM -> 200 OK
	if rec := sendUpdate(r1.ID, model.RoleKetuaKelas, `{"kelas":"IF-2022-A","angkatan":2022,"kondisi_umum":"Revisi sebelum verifikasi","status":"TERKIRIM"}`); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for KETUA_KELAS updating TERKIRIM, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Unrelated role (MAHASISWA biasa) -> 403 Forbidden
	if rec := sendDelete(r1.ID, model.RoleMahasiswa); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for MAHASISWA deleting report, got %d: %s", rec.Code, rec.Body.String())
	}

	// 4. KETUA_KELAS deleting TERKIRIM -> 200 OK
	if rec := sendDelete(r1.ID, model.RoleKetuaKelas); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for KETUA_KELAS deleting TERKIRIM, got %d: %s", rec.Code, rec.Body.String())
	}

	// 5. Verified report (TERVERIFIKASI) -> 403 Forbidden for both update & delete
	rVerified := createReport("SI-2023-B", model.PerwalianStatusTerverifikasi)
	if rec := sendUpdate(rVerified.ID, model.RoleKetuaKelas, `{"kondisi_umum":"Coba ubah"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 updating TERVERIFIKASI report, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(rVerified.ID, model.RoleKaprodi); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 deleting TERVERIFIKASI report, got %d: %s", rec.Code, rec.Body.String())
	}
}
