package usecase_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestRkaUsecase(t *testing.T) {
	repo := repository.NewMemoryRkaRepository()
	uc := usecase.NewRkaUsecase(repo)

	// 1. Create RKA
	doc := &model.RkaDocument{
		TahunAnggaran: "2026",
		PaguTotal:     50000000,
		BudgetItems: []*model.RkaBudgetItem{
			{KodeMataAnggaran: "5.1", NamaKegiatan: "Akreditasi", Kategori: "Mutu", AnggaranAlokasi: 50000000},
		},
	}
	created, err := uc.CreateRka(doc)
	if err != nil {
		t.Fatalf("CreateRka failed: %v", err)
	}

	// 2. Add realization: draf ditolak, RKA aktif diterima
	item := created.BudgetItems[0]
	if err := uc.AddRealization("2026", &model.RkaRealization{BudgetItemId: item.ID, Uraian: "Konsumsi", Nominal: 1, TanggalRealisasi: "2026-05-01"}); err == nil {
		t.Fatal("realisasi pada RKA draf harus ditolak")
	}
	created.Status = model.BudgetStatusAktif
	err = uc.AddRealization("2026", &model.RkaRealization{
		BudgetItemId:    item.ID,
		Uraian:           "Konsumsi Asesor",
		Nominal:          10000000,
		TanggalRealisasi: "2026-05-01",
	})
	if err != nil {
		t.Fatalf("AddRealization failed: %v", err)
	}

	// 3. Get Serapan
	serapan, err := uc.GetSerapan("2026")
	if err != nil || serapan.TotalTerpakai != 10000000 || serapan.PersentaseSerapan != 20.0 {
		t.Fatalf("GetSerapan failed: %v", err)
	}

	// 4. Working Version & Optimistic Locking
	ver, err := uc.GetWorkingVersion("2026")
	if err != nil {
		t.Fatalf("GetWorkingVersion failed: %v", err)
	}
	if ver.RowVersion != 1 {
		t.Errorf("expected initial RowVersion 1, got %d", ver.RowVersion)
	}

	// Test conflict on wrong row_version
	_, errConflict := uc.UpdateWorkingVersion("2026", 999, map[string]interface{}{
		"catatan_perubahan": "Revisi sembarang",
	})
	if errConflict == nil {
		t.Fatalf("expected optimistic locking conflict, got nil")
	}

	// Update working version with correct version
	updatedVer, err := uc.UpdateWorkingVersion("2026", 1, map[string]interface{}{
		"catatan_perubahan": "Revisi anggaran bertambah",
		"budget_items": []map[string]interface{}{
			{"kode_mata_anggaran": "5.1", "nama_kegiatan": "Akreditasi", "anggaran_alokasi": 60000000},
		},
	})
	if err != nil {
		t.Fatalf("UpdateWorkingVersion failed: %v", err)
	}
	if updatedVer.RowVersion != 2 {
		t.Errorf("expected RowVersion 2, got %d", updatedVer.RowVersion)
	}

	// 5. Submit Working Version
	if err := uc.SubmitWorkingVersion("2026"); err != nil {
		t.Fatalf("SubmitWorkingVersion failed: %v", err)
	}

	// 6. Get Version Diff
	diff, err := uc.GetVersionDiff("2026", updatedVer.NomorVersi)
	if err != nil {
		t.Fatalf("GetVersionDiff failed: %v", err)
	}
	if diff["total_perubahan"].(int) != 1 {
		t.Errorf("expected 1 changed item in diff, got %v", diff["total_perubahan"])
	}

	// 7. Decide Version (Approval)
	if err := uc.DecideVersion("2026", updatedVer.NomorVersi, true, "kaprodi-1"); err != nil {
		t.Fatalf("DecideVersion failed: %v", err)
	}
	activeDoc, _ := uc.GetRkaByYear("2026")
	if activeDoc.PaguTotal != 60000000 {
		t.Errorf("expected updated PaguTotal 60000000, got %f", activeDoc.PaguTotal)
	}

	// 8. Close RKA
	if err := uc.CloseRka("2026"); err != nil {
		t.Fatalf("CloseRka failed: %v", err)
	}
	closedDoc, _ := uc.GetRkaByYear("2026")
	if closedDoc.Status != model.BudgetStatusDitutup {
		t.Errorf("expected status DITUTUP, got %s", closedDoc.Status)
	}
}

func TestRkaUsecase_EditSubmittedWorkingVersionAndMetadataGuards(t *testing.T) {
	repo := repository.NewMemoryRkaRepository()
	uc := usecase.NewRkaUsecase(repo)

	created, err := uc.CreateRka(&model.RkaDocument{
		TahunAnggaran: "2027",
		Judul:         "RKA Awal TA 2027",
		BudgetItems: []*model.RkaBudgetItem{
			{KodeMataAnggaran: "5.2", NamaKegiatan: "Workshop Kurikulum", Kategori: "OPERASIONAL", AnggaranAlokasi: 25000000},
		},
	})
	if err != nil {
		t.Fatalf("CreateRka failed: %v", err)
	}

	// 1. Edit metadata/judul on DRAF by ADMIN_PRODI -> allowed
	updatedDoc, err := uc.UpdateRkaAs("2027", &model.RkaDocument{
		Judul:       "RKA Prodi SI Tahun Anggaran 2027 (Revisi Judul)",
		BudgetItems: created.BudgetItems,
	}, model.RoleAdminProdi)
	if err != nil {
		t.Fatalf("expected UpdateRkaAs metadata edit on DRAF to succeed, got: %v", err)
	}
	if updatedDoc.Judul != "RKA Prodi SI Tahun Anggaran 2027 (Revisi Judul)" {
		t.Errorf("expected updated Judul, got %q", updatedDoc.Judul)
	}

	// 2. Working version -> Submit to DIAJUKAN -> Edit while DIAJUKAN -> allowed
	ver, err := uc.GetWorkingVersion("2027")
	if err != nil {
		t.Fatalf("GetWorkingVersion failed: %v", err)
	}
	if err := uc.SubmitWorkingVersion("2027"); err != nil {
		t.Fatalf("SubmitWorkingVersion failed: %v", err)
	}
	editedSubmitted, err := uc.UpdateWorkingVersion("2027", ver.RowVersion, map[string]interface{}{
		"judul":             "RKA Prodi SI 2027 Final Draf",
		"catatan_perubahan": "Penyesuaian nominal saat DIAJUKAN",
		"budget_items": []map[string]interface{}{
			{"kode_mata_anggaran": "5.2", "nama_kegiatan": "Workshop Kurikulum", "anggaran_alokasi": 30000000},
		},
	})
	if err != nil {
		t.Fatalf("expected UpdateWorkingVersion to succeed while DIAJUKAN, got: %v", err)
	}
	if editedSubmitted.Status != "DIAJUKAN" {
		t.Errorf("expected working version to preserve DIAJUKAN status, got %s", editedSubmitted.Status)
	}

	// 3. Approve version -> doc becomes AKTIF -> changing Judul must be rejected
	if err := uc.DecideVersion("2027", editedSubmitted.NomorVersi, true, "kaprodi-1"); err != nil {
		t.Fatalf("DecideVersion failed: %v", err)
	}
	if _, err := uc.UpdateRkaAs("2027", &model.RkaDocument{
		Judul:       "Coba Ubah Judul Saat Aktif",
		BudgetItems: created.BudgetItems,
	}, model.RoleKaprodi); err == nil {
		t.Errorf("expected UpdateRkaAs to reject Judul change when status is AKTIF")
	}

	// 4. Close RKA -> DITUTUP -> UpdateWorkingVersion must be rejected
	if err := uc.CloseRka("2027"); err != nil {
		t.Fatalf("CloseRka failed: %v", err)
	}
	if _, err := uc.UpdateWorkingVersion("2027", 0, map[string]interface{}{
		"catatan_perubahan": "Tidak boleh saat ditutup",
	}); err == nil {
		t.Errorf("expected UpdateWorkingVersion to fail when RKA is DITUTUP")
	}
}
