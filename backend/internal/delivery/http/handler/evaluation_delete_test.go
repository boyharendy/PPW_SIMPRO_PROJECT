package handler

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestEvaluationHandlerDeletePermissionsAndStatusGuards(t *testing.T) {
	gin.SetMode(gin.TestMode)
	evalRepo := repository.NewMemoryEvaluationRepository()
	evalUC := usecase.NewEvaluationUsecase(evalRepo)
	h := NewEvaluationHandler(evalUC)

	createEval := func(classID, ownerID string, submit bool) *model.CourseEvaluation {
		saved, err := evalUC.SaveEvaluation(&model.CourseEvaluation{
			CourseClassID: classID,
			DiisiOleh:     ownerID,
			Status:        "DRAF",
			Kendala:       "Catatan awal",
		})
		if err != nil {
			t.Fatalf("SaveEvaluation failed: %v", err)
		}
		if submit {
			if err := evalUC.SubmitEvaluation(classID); err != nil {
				t.Fatalf("SubmitEvaluation failed: %v", err)
			}
		}
		return saved
	}

	sendDelete := func(evalID, actorID string, role model.Role) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodDelete, "/api/v1/evaluations/"+evalID, nil)
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: evalID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, role)
		h.DeleteEvaluation(c)
		return rec
	}

	// 1. Unrelated DOSEN -> 403; Owner DOSEN deleting DRAF -> 200
	e1 := createEval("class-del-1", "dosen-1", false)
	if rec := sendDelete(e1.ID, "dosen-other", model.RoleDosen); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer deleting evaluation, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(e1.ID, "dosen-1", model.RoleDosen); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for owner deleting DRAF evaluation, got %d: %s", rec.Code, rec.Body.String())
	}

	// 2. KAPRODI deleting TERKIRIM/SUBMITTED (before DITINJAU) -> 200
	e2 := createEval("class-del-2", "dosen-1", true)
	if rec := sendDelete(e2.ID, "kaprodi-1", model.RoleKaprodi); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Kaprodi deleting unreviewed submitted evaluation, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. After DITINJAU -> 403 for both owner and Kaprodi
	e3 := createEval("class-del-3", "dosen-1", true)
	if err := evalUC.ReviewEvaluation(e3.ID, "gkm-1", "Sudah ditinjau", "SESUAI", nil); err != nil {
		t.Fatalf("ReviewEvaluation failed: %v", err)
	}
	if rec := sendDelete(e3.ID, "dosen-1", model.RoleDosen); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for owner deleting DITINJAU evaluation, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(e3.ID, "kaprodi-1", model.RoleKaprodi); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for Kaprodi deleting DITINJAU evaluation, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestReferenceHandlerDeleteCourseClassGuards(t *testing.T) {
	gin.SetMode(gin.TestMode)
	refRepo := repository.NewMemoryReferenceRepository()
	evalRepo := repository.NewMemoryEvaluationRepository()
	evalUC := usecase.NewEvaluationUsecase(evalRepo)
	h := NewReferenceHandler(refRepo, evalRepo)

	sendDelete := func(classID, actorID string, role model.Role) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		req := httptest.NewRequest(http.MethodDelete, "/api/v1/ref/course-classes/"+classID, nil)
		c.Request = req
		c.Params = gin.Params{{Key: "id", Value: classID}}
		c.Set(middleware.CtxUserID, actorID)
		c.Set(middleware.CtxActiveRole, role)
		h.DeleteCourseClass(c)
		return rec
	}

	// 1. Empty class: unrelated DOSEN -> 403; owner DOSEN -> 200
	cls1, err := refRepo.CreateCourseClass(&model.CourseClass{
		CourseID:        "course-si201",
		KodeKelas:       "B",
		DosenPengampuID: "dosen-1",
		JumlahMahasiswa: 28,
	})
	if err != nil {
		t.Fatalf("CreateCourseClass failed: %v", err)
	}
	if rec := sendDelete(cls1.ID, "dosen-other", model.RoleDosen); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated lecturer deleting class, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := sendDelete(cls1.ID, "dosen-1", model.RoleDosen); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for owner deleting empty class, got %d: %s", rec.Code, rec.Body.String())
	}

	// 2. Empty class deleted by ADMIN_PRODI / KAPRODI / GKM -> 200
	cls2, _ := refRepo.CreateCourseClass(&model.CourseClass{
		CourseID:        "course-si301",
		KodeKelas:       "C",
		DosenPengampuID: "dosen-1",
		JumlahMahasiswa: 30,
	})
	if rec := sendDelete(cls2.ID, "gkm-1", model.RoleGKM); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for GKM deleting empty class, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Class with saved evaluation -> 400 BadRequest (cannot delete)
	cls3, _ := refRepo.CreateCourseClass(&model.CourseClass{
		CourseID:        "course-si302",
		KodeKelas:       "D",
		DosenPengampuID: "dosen-1",
		JumlahMahasiswa: 35,
	})
	if _, err := evalUC.SaveEvaluation(&model.CourseEvaluation{
		CourseClassID: cls3.ID,
		DiisiOleh:     "dosen-1",
		Status:        "DRAF",
	}); err != nil {
		t.Fatalf("SaveEvaluation failed: %v", err)
	}
	if rec := sendDelete(cls3.ID, "kaprodi-1", model.RoleKaprodi); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 deleting class with existing evaluation, got %d: %s", rec.Code, rec.Body.String())
	}
}
