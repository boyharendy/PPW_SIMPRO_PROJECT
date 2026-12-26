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

func moveStages(uc usecase.PublicationUsecase, id string, stages ...model.PublicationStatus) error {
	for _, st := range stages {
		if _, err := uc.UpdatePublicationStatus(id, "dosen-1", st, "", "10.1234/uji"); err != nil {
			return err
		}
	}
	return nil
}

func publishFully(uc usecase.PublicationUsecase, id string) error {
	return moveStages(uc, id, model.PubStatusDalamReview, model.PubStatusDiterima, model.PubStatusTerbit)
}

func TestPublicationHandlerUpdateMetadataAndAuthorsPermissions(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := repository.NewMemoryPublicationRepository()
	uc := usecase.NewPublicationUsecase(repo)
	h := NewPublicationHandler(uc)

	created, err := uc.CreatePublication("dosen-1", &model.Publication{
		Judul:       "Karya Ilmiah Awal",
		Tipe:        model.PubJurnal,
		TahunTerbit: 2025,
		Authors: []*model.PublicationAuthor{
			{NamaPenulis: "Ir. Hendra Wijaya, M.Sc.", UserID: "dosen-1", TipePenulis: "DOSEN", Peran: "PENULIS_PERTAMA", Urutan: 1, PersentaseKontribusi: 100},
		},
	})
	if err != nil {
		t.Fatalf("CreatePublication failed: %v", err)
	}
	if err := uc.SubmitPublication(created.ID, created.CreatedBy, "submit.pdf"); err != nil {
		t.Fatalf("SubmitPublication failed: %v", err)
	}

	sendUpdate := func(method, actorID string, role model.Role, judul string) *httptest.ResponseRecorder {
		body := `{"judul":"` + judul + `","tipe":"JURNAL","nama_jurnal_konferensi":"Jurnal SI","tahun_terbit":2026,"peringkat":"SINTA_2"}`
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(method, "/api/v1/publications/"+created.ID, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: created.ID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, role)
		h.UpdatePublication(c)
		return rec
	}

	// Author editing via PUT -> 200 OK
	if rec := sendUpdate(http.MethodPut, "dosen-1", model.RoleDosen, "Karya Ilmiah Edit Dosen"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for author PUT, got %d: %s", rec.Code, rec.Body.String())
	}

	// Kaprodi correcting via PATCH -> 200 OK
	if rec := sendUpdate(http.MethodPatch, "kaprodi-1", model.RoleKaprodi, "Karya Ilmiah Edit Kaprodi"); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Kaprodi PATCH, got %d: %s", rec.Code, rec.Body.String())
	}

	// Unrelated lecturer -> 403 Forbidden
	if rec := sendUpdate(http.MethodPut, "dosen-other", model.RoleDosen, "Tidak Berwenang"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer, got %d: %s", rec.Code, rec.Body.String())
	}

	// After status becomes TERBIT -> 403 Forbidden even for author & Kaprodi
	if err := publishFully(uc, created.ID); err != nil {
		t.Fatalf("UpdatePublicationStatus TERBIT failed: %v", err)
	}
	if rec := sendUpdate(http.MethodPut, "dosen-1", model.RoleDosen, "Edit Setelah Terbit"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 after TERBIT for author, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendUpdate(http.MethodPatch, "kaprodi-1", model.RoleKaprodi, "Edit Setelah Terbit"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 after TERBIT for Kaprodi, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestPublicationHandlerDeletePermissionsAndStatusGuards(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := repository.NewMemoryPublicationRepository()
	uc := usecase.NewPublicationUsecase(repo)
	h := NewPublicationHandler(uc)

	createPub := func(creatorID, judul string, submit bool) *model.Publication {
		created, err := uc.CreatePublication(creatorID, &model.Publication{
			Judul:       judul,
			Tipe:        model.PubJurnal,
			TahunTerbit: 2026,
			Authors: []*model.PublicationAuthor{
				{NamaPenulis: "Ir. Hendra Wijaya, M.Sc.", UserID: creatorID, TipePenulis: "DOSEN", Peran: "PENULIS_PERTAMA", Urutan: 1, PersentaseKontribusi: 100},
			},
		})
		if err != nil {
			t.Fatalf("CreatePublication failed: %v", err)
		}
		if submit {
			if err := uc.SubmitPublication(created.ID, created.CreatedBy, "submit.pdf"); err != nil {
				t.Fatalf("SubmitPublication failed: %v", err)
			}
		}
		return created
	}

	sendDelete := func(pubID, actorID string, role model.Role) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodDelete, "/api/v1/publications/"+pubID, nil)
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: pubID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, role)
		h.DeletePublication(c)
		return rec
	}

	// 1. Unrelated lecturer cannot delete DIAJUKAN publication (403), author can (200)
	p1 := createPub("dosen-1", "Publikasi Diajukan", true)
	if rec := sendDelete(p1.ID, "dosen-other", model.RoleDosen); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer deleting publication, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(p1.ID, "dosen-1", model.RoleDosen); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for author deleting DIAJUKAN publication, got %d: %s", rec.Code, rec.Body.String())
	}

	// 2. Kaprodi can delete REVISI publication (200)
	p2 := createPub("dosen-1", "Publikasi Revisi", true)
	if err := moveStages(uc, p2.ID, model.PubStatusDalamReview, model.PubStatusRevisi); err != nil {
		t.Fatalf("UpdatePublicationStatus REVISI failed: %v", err)
	}
	if rec := sendDelete(p2.ID, "kaprodi-1", model.RoleKaprodi); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Kaprodi deleting REVISI publication, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Published (TERBIT) publication cannot be deleted even by author or Kaprodi (403)
	p3 := createPub("dosen-1", "Publikasi Terbit", true)
	if err := publishFully(uc, p3.ID); err != nil {
		t.Fatalf("UpdatePublicationStatus TERBIT failed: %v", err)
	}
	if rec := sendDelete(p3.ID, "dosen-1", model.RoleDosen); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 deleting TERBIT publication by author, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(p3.ID, "kaprodi-1", model.RoleKaprodi); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 deleting TERBIT publication by Kaprodi, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestPublicationHandlerVerifierCannotChangeAssessedWork(t *testing.T) {
	gin.SetMode(gin.TestMode)
	uc := usecase.NewPublicationUsecase(repository.NewMemoryPublicationRepository())
	h := NewPublicationHandler(uc)

	created, err := uc.CreatePublication("mahasiswa-1", &model.Publication{
		Judul: "Karya Mahasiswa", Tipe: model.PubJurnal, TahunTerbit: 2026, TipePencatat: "MAHASISWA", VerifikatorID: "dosen-1",
		Authors: []*model.PublicationAuthor{
			{NamaPenulis: "Sari", UserID: "mahasiswa-1", TipePenulis: "MAHASISWA", Peran: "PENULIS_PERTAMA", Urutan: 1, PersentaseKontribusi: 100},
			{NamaPenulis: "Hendra", UserID: "dosen-1", TipePenulis: "DOSEN", Peran: "PEMBIMBING", Urutan: 2},
		},
	})
	if err != nil {
		t.Fatalf("CreatePublication failed: %v", err)
	}
	allowed := func(role model.Role, userID, action string) bool {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
		c.Params = gin.Params{{Key: "id", Value: created.ID}}
		c.Set(middleware.CtxUserID, userID)
		c.Set(middleware.CtxActiveRole, role)
		return h.permit(c, action)
	}
	for _, tc := range []struct {
		role   model.Role
		user   string
		action string
		want   bool
	}{
		{model.RoleDosenVerifikator, "dosen-1", "view", true},
		{model.RoleDosenVerifikator, "dosen-1", "verify", true},
		{model.RoleDosenVerifikator, "dosen-1", "edit", false},
		{model.RoleDosenVerifikator, "dosen-1", "editStage", false},
		{model.RoleDosenVerifikator, "dosen-1", "delete", false},
		{model.RoleDosen, "dosen-1", "edit", true},
		{model.RoleDosen, "dosen-1", "delete", false},
		{model.RoleMahasiswa, "mahasiswa-1", "delete", true},
	} {
		if got := allowed(tc.role, tc.user, tc.action); got != tc.want {
			t.Errorf("%s %s = %v, seharusnya %v", tc.role, tc.action, got, tc.want)
		}
	}
}
