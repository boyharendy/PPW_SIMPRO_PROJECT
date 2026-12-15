package repository_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

func TestMemoryRkaRepository(t *testing.T) {
	repo := repository.NewMemoryRkaRepository()

	// 1. Create RKA document with budget item
	doc := &model.RkaDocument{
		TahunAnggaran: "2025",
		PaguTotal:     100000000,
		Status:        model.BudgetStatusDraft,
		BudgetItems: []*model.RkaBudgetItem{
			{KodeMataAnggaran: "5.2.1.01", NamaKegiatan: "Seminar Nasional", Kategori: "Akademik", AnggaranAlokasi: 40000000},
			{KodeMataAnggaran: "5.2.1.02", NamaKegiatan: "Pengadaan Lisensi Software", Kategori: "Fasilitas", AnggaranAlokasi: 60000000},
		},
	}
	_, err := repo.Create(doc)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// 2. FindByYear
	found, err := repo.FindByYear("2025")
	if err != nil || len(found.BudgetItems) != 2 {
		t.Fatalf("FindByYear failed: %v", err)
	}

	// 3. Add Realization
	item := found.BudgetItems[0]
	err = repo.AddRealization(&model.RkaRealization{
		BudgetItemId:    item.ID,
		Uraian:           "Pembayaran narasumber dan konsumsi",
		Nominal:          15000000,
		TanggalRealisasi: "2025-03-15",
	})
	if err != nil {
		t.Fatalf("AddRealization failed: %v", err)
	}

	// 4. Verify Serapan
	serapan, err := repo.GetSerapan("2025")
	if err != nil {
		t.Fatalf("GetSerapan failed: %v", err)
	}
	if serapan.TotalTerpakai != 15000000 || serapan.PersentaseSerapan != 15.0 {
		t.Errorf("expected 15000000 and 15%%, got %f and %f%%", serapan.TotalTerpakai, serapan.PersentaseSerapan)
	}
}

func TestMemoryRkaRepositoryUpdateSyncsTripBudgetOptions(t *testing.T) {
	repo := repository.NewMemoryRkaRepository()
	// Repo memori dimulai kosong (tanpa data dummy); siapkan RKA yang pos SPPD-nya sudah terpakai 62,5 juta.
	if _, err := repo.Create(&model.RkaDocument{
		TahunAnggaran: "2025",
		Status:        model.BudgetStatusAktif,
		PaguTotal:     100000000,
		BudgetItems: []*model.RkaBudgetItem{{
			ID:               "pos-sppd-1",
			KodeMataAnggaran: "5.2.1",
			NamaKegiatan:     "Perjalanan Dinas Dosen & Konferensi Ilmiah",
			Kategori:         "PERJALANAN_DINAS",
			AnggaranAlokasi:  100000000,
			AnggaranTerpakai: 62500000,
			IsActive:         true,
		}},
	}); err != nil {
		t.Fatalf("Create failed: %v", err)
	}
	updated, err := repo.Update("2025", &model.RkaDocument{
		TahunAnggaran: "2025",
		Status:        model.BudgetStatusAktif,
		PaguTotal:     120000000,
		BudgetItems: []*model.RkaBudgetItem{
			{
				ID:               "pos-sppd-1",
				KodeMataAnggaran: "5.2.1",
				NamaKegiatan:     "Perjalanan Dinas Dosen & Konferensi Ilmiah",
				Kategori:         "PERJALANAN_DINAS",
				AnggaranAlokasi:  120000000,
				IsActive:         true,
			},
		},
	})
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}
	// Existing AnggaranTerpakai (62_500_000) must be preserved when omitted, giving SisaAnggaran = 57_500_000
	if updated.BudgetItems[0].SisaAnggaran != 57500000 {
		t.Fatalf("expected sisa_anggaran 57500000, got %f", updated.BudgetItems[0].SisaAnggaran)
	}
	opts, err := repo.TripBudgetOptions()
	if err != nil || len(opts) != 1 {
		t.Fatalf("TripBudgetOptions failed: len=%d err=%v", len(opts), err)
	}
	if opts[0].SisaAnggaran != 57500000 {
		t.Fatalf("expected trip budget option sisa 57500000, got %f", opts[0].SisaAnggaran)
	}
}
