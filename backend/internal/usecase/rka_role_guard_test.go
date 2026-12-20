package usecase_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestRkaUpdateAsOnlyKaprodiChangesStatus(t *testing.T) {
	uc := usecase.NewRkaUsecase(repository.NewMemoryRkaRepository())
	if _, err := uc.CreateRka(&model.RkaDocument{TahunAnggaran: "2027", Judul: "RKA"}); err != nil {
		t.Fatal(err)
	}
	// Admin boleh menyimpan draf (status tetap).
	if _, err := uc.UpdateRkaAs("2027", &model.RkaDocument{Status: model.BudgetStatusDraft, WorkflowState: []byte(`{"judul":"draf"}`)}, model.RoleAdminProdi); err != nil {
		t.Fatalf("admin simpan draf: %v", err)
	}
	// Admin tidak boleh mengesahkan.
	if _, err := uc.UpdateRkaAs("2027", &model.RkaDocument{Status: model.BudgetStatusAktif, WorkflowState: []byte(`{"versi_aktif_id":"v1"}`)}, model.RoleAdminProdi); err == nil {
		t.Fatal("admin tidak boleh mengesahkan RKA")
	}
	// Kaprodi boleh mengesahkan, lalu menutup.
	if _, err := uc.UpdateRkaAs("2027", &model.RkaDocument{Status: model.BudgetStatusAktif, WorkflowState: []byte(`{"versi_aktif_id":"v1"}`)}, model.RoleKaprodi); err != nil {
		t.Fatalf("kaprodi sahkan: %v", err)
	}
	doc, _ := uc.GetRkaByYear("2027")
	if string(doc.WorkflowState) != `{"versi_aktif_id":"v1"}` {
		t.Fatalf("workflow_state tidak tersimpan: %s", doc.WorkflowState)
	}
	if _, err := uc.UpdateRkaAs("2027", &model.RkaDocument{Status: model.BudgetStatusDitutup, WorkflowState: []byte(`{"versi_aktif_id":"v1"}`)}, model.RoleKaprodi); err != nil {
		t.Fatalf("kaprodi tutup: %v", err)
	}
	if _, err := uc.UpdateRkaAs("2027", &model.RkaDocument{Status: model.BudgetStatusDitutup}, model.RoleKaprodi); err == nil {
		t.Fatal("dokumen yang ditutup tidak boleh diubah")
	}
}
