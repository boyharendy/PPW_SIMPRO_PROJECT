package usecase_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestEvaluationUsecase(t *testing.T) {
	repo := repository.NewMemoryEvaluationRepository()
	uc := usecase.NewEvaluationUsecase(repo)

	// 1. Save draft
	eval := &model.CourseEvaluation{
		ID:                  "eval-1",
		CourseClassID:       "cc1",
		IndeksKepuasanMhs:   4.5,
		PersentaseKelulusan: 95.0,
		CPMKList: []*model.CpmkEvaluation{
			{KodeCPMK: "CPMK-1", TargetKetercapaian: 80, RealisasiKetercapaian: 85},
		},
	}
	saved, err := uc.SaveEvaluation(eval)
	if err != nil {
		t.Fatalf("SaveEvaluation failed: %v", err)
	}
	if saved.IsSubmitted {
		t.Errorf("expected draft (not submitted)")
	}

	// 2. Submit evaluation
	err = uc.SubmitEvaluation("cc1")
	if err != nil {
		t.Fatalf("SubmitEvaluation failed: %v", err)
	}
	found, _ := uc.GetEvaluationByClass("cc1")
	if !found.IsSubmitted {
		t.Errorf("expected submitted = true")
	}

	// 3. Get Student Feedback (EDOM)
	feedback, err := uc.GetStudentFeedback("eval-1")
	if err != nil {
		t.Fatalf("GetStudentFeedback failed: %v", err)
	}
	if feedback.Tersedia && feedback.RataRataNilai <= 0 {
		t.Errorf("expected positive average feedback score when feedback is available")
	}
	if !feedback.Tersedia && (feedback.JumlahResponden != 0 || feedback.RataRataNilai != 0) {
		t.Errorf("unavailable feedback must not carry placeholder numbers, got %+v", feedback)
	}

	// 3b. Kelas tanpa kuesioner → tidak tersedia, tanpa angka pengganti
	none, err := uc.GetStudentFeedback("kelas-tanpa-kuesioner")
	if err != nil {
		t.Fatalf("GetStudentFeedback (no data) failed: %v", err)
	}
	if none.Tersedia || none.JumlahResponden != 0 || none.RataRataNilai != 0 || len(none.SkorPerAspek) != 0 {
		t.Errorf("expected empty, unavailable feedback, got %+v", none)
	}

	// 4. Review GKM & Auto-Forwarding Recommendation
	newPlans := []*model.CourseImprovementPlan{
		{
			ID:              "gkm-plan-1",
			CourseID:        "c1",
			Rekomendasi:     "Tingkatkan porsi praktikum hands-on di lab",
			StatusPenerapan: "BELUM_DITERAPKAN",
		},
	}
	err = uc.ReviewEvaluation("eval-1", "gkm-lead", "Evaluasi pembelajaran berjalan baik, perlu penguatan lab", "DISETUJUI_DENGAN_CATATAN", newPlans)
	if err != nil {
		t.Fatalf("ReviewEvaluation failed: %v", err)
	}

	// 5. Recap
	recap, err := uc.GetRecap()
	if err != nil || recap.TotalEvaluasi < 1 || recap.PersentaseSubmitted <= 0 {
		t.Fatalf("GetRecap failed: %v", err)
	}
}

func TestEvaluationUsecase_EditAllowedBeforeReviewedAndBlockedAfter(t *testing.T) {
	repo := repository.NewMemoryEvaluationRepository()
	uc := usecase.NewEvaluationUsecase(repo)

	// 1. Save DRAF
	saved, err := uc.SaveEvaluation(&model.CourseEvaluation{
		CourseClassID: "cc-edit-1",
		Status:        "DRAF",
		Kendala:       "Kendala awal",
		DiisiOleh:     "dosen-1",
	})
	if err != nil {
		t.Fatalf("initial SaveEvaluation failed: %v", err)
	}

	// 2. Submit -> SUBMITTED/TERKIRIM
	if err := uc.SubmitEvaluation("cc-edit-1"); err != nil {
		t.Fatalf("SubmitEvaluation failed: %v", err)
	}

	// 3. Edit while TERKIRIM/SUBMITTED (before DITINJAU) -> allowed
	edited, err := uc.SaveEvaluation(&model.CourseEvaluation{
		ID:            saved.ID,
		CourseClassID: "cc-edit-1",
		Status:        "TERKIRIM",
		Kendala:       "Kendala diperbarui sebelum ditinjau",
	})
	if err != nil {
		t.Fatalf("expected SaveEvaluation to succeed while TERKIRIM, got: %v", err)
	}
	if edited.Kendala != "Kendala diperbarui sebelum ditinjau" {
		t.Errorf("expected updated Kendala, got %q", edited.Kendala)
	}

	// 4. Review by GKM -> DITINJAU
	if err := uc.ReviewEvaluation(saved.ID, saved.DiisiOleh, "Tinjauan sendiri", "SESUAI", nil); err == nil {
		t.Fatal("dosen tidak boleh meninjau evaluasi kelasnya sendiri")
	}
	if err := uc.ReviewEvaluation(saved.ID, "gkm-1", "Sudah ditinjau dengan baik", "SESUAI", nil); err != nil {
		t.Fatalf("ReviewEvaluation failed: %v", err)
	}

	// 5. Edit after DITINJAU -> must be rejected
	if _, err := uc.SaveEvaluation(&model.CourseEvaluation{
		ID:            saved.ID,
		CourseClassID: "cc-edit-1",
		Status:        "TERKIRIM",
		Kendala:       "Tidak boleh tersimpan",
	}); err == nil {
		t.Errorf("expected SaveEvaluation to fail once status is DITINJAU")
	}
	if err := uc.SubmitEvaluation("cc-edit-1"); err == nil {
		t.Errorf("expected SubmitEvaluation to fail once status is DITINJAU")
	}
}
