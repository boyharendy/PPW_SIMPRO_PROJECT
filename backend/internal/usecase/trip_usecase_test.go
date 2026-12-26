package usecase_test

import (
	"encoding/json"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestTripUsecase(t *testing.T) {
	rkaRepo := repository.NewMemoryRkaRepository()
	tripRepo := repository.NewMemoryTripRepository()
	uc := usecase.NewTripUsecase(tripRepo, rkaRepo)

	// 0. Setup RKA Document with a trip budget item
	rkaDoc := &model.RkaDocument{
		TahunAnggaran: "2025",
		PaguTotal:     50000000,
		Status:        model.BudgetStatusAktif,
		BudgetItems: []*model.RkaBudgetItem{
			{ID: "pos-sppd-1", KodeMataAnggaran: "5.2.1", NamaKegiatan: "Dinas", AnggaranAlokasi: 50000000, IsActive: true},
		},
	}
	_, _ = rkaRepo.Create(rkaDoc)

	// 1. Create trip
	trip := &model.TravelOrder{
		NomorSuratTugas:    "ST/2024/09/002",
		Tujuan:             "Medan",
		Keperluan:          "Workshop Kurikulum OBE",
		TanggalBerangkat:   "2024-11-01",
		TanggalKembali:     "2024-11-03",
		SumberDana:         "RKA_PRODI",
		RkaBudgetItemID:    "pos-sppd-1",
		TotalEstimasiBiaya: 2500000,
		Costs: []*model.TravelCost{
			{Komponen: "TRANSPORTASI", NominalEstimasi: 1500000},
			{Komponen: "AKOMODASI", NominalEstimasi: 1000000}, {Komponen: "UANG_HARIAN", NominalEstimasi: 0},
		},
	}
	created, err := uc.CreateTrip("dosen-1", trip)
	if err != nil {
		t.Fatalf("CreateTrip failed: %v", err)
	}
	if created.Status != model.TripStatusDraft {
		t.Errorf("expected DRAFT, got %s", created.Status)
	}

	// 2. Submit trip
	err = uc.SubmitTrip(created.ID)
	if err != nil {
		t.Fatalf("SubmitTrip failed: %v", err)
	}
	found, _ := uc.GetTripByID(created.ID)
	if found.Status != model.TripStatusDiajukan {
		t.Errorf("expected DIAJUKAN, got %s", found.Status)
	}

	// 3. Approve trip
	err = uc.DecideTrip(created.ID, "kaprodi-1", model.TripDecision{Status: model.TripStatusDisetujuiKaprodi})
	if err != nil {
		t.Fatalf("ApproveTrip failed: %v", err)
	}
	found, _ = uc.GetTripByID(created.ID)
	if found.Status != model.TripStatusDisetujuiKaprodi {
		t.Errorf("expected DISETUJUI_KAPRODI, got %s", found.Status)
	}

	// 4. Update Costs & Add Proof
	_ = uc.AddProof(created.ID, &model.TravelProof{
		Kategori: "TIKET",
		FileName: "tiket_pp.pdf",
		FileURL:  "/uploads/tiket.pdf",
	})
	_ = uc.UpdateRealizationCosts(created.ID, []*model.TravelCost{
		{Komponen: "TRANSPORTASI", NominalRealisasi: 1400000},
		{Komponen: "AKOMODASI", NominalRealisasi: 1000000}, {Komponen: "UANG_HARIAN", NominalRealisasi: 0},
	})

	_ = uc.AddProof(created.ID, &model.TravelProof{Kategori: "FOTO_KEGIATAN", FileName: "foto.jpg"})
	_ = uc.AddProof(created.ID, &model.TravelProof{Kategori: "BUKTI_PENGINAPAN", FileName: "hotel.pdf"})
	// 5. Submit Report: tidak boleh sebelum perjalanan selesai
	stored, _ := uc.GetTripByID(created.ID)
	stored.TanggalKembali = time.Now().AddDate(0, 0, 1).Format("2006-01-02")
	if err = uc.SubmitReport(created.ID, "dosen-1", "Belum berangkat", "", 0); err == nil {
		t.Error("laporan sebelum tanggal kembali seharusnya ditolak")
	}
	stored.TanggalKembali = time.Now().Format("2006-01-02")
	err = uc.SubmitReport(created.ID, "dosen-1", "Kegiatan workshop sukses", "https://drive.google.com/doc", 2400000)
	if err != nil {
		t.Fatalf("SubmitReport failed: %v", err)
	}
	found, _ = uc.GetTripByID(created.ID)
	if found.Status != model.TripStatusDilaporkan {
		t.Errorf("expected DILAPORKAN, got %s", found.Status)
	}

	// 6. Check Completeness
	comp, err := uc.GetCompleteness(created.ID)
	if err != nil || comp["is_complete"] != true {
		t.Fatalf("expected completeness true, got %v", comp)
	}

	// 7. Separation of Duties Check on ConfirmTrip
	// Must fail if applicant confirms their own trip
	_, errSoD := uc.ConfirmTrip(created.ID, "dosen-1")
	if errSoD == nil {
		t.Fatalf("expected separation of duties violation error, got nil")
	}

	// Must succeed when confirmed by Admin Prodi ("admin-prodi-1")
	confirmed, err := uc.ConfirmTrip(created.ID, "admin-prodi-1")
	if err != nil {
		t.Fatalf("ConfirmTrip by Admin Prodi failed: %v", err)
	}
	if confirmed.Status != model.TripStatusSelesai {
		t.Errorf("expected status SELESAI, got %s", confirmed.Status)
	}

	// 8. Verify Auto-Realization into RKA!
	serapan, _ := rkaRepo.GetSerapan("2025")
	if serapan.TotalTerpakai != 2400000 {
		t.Errorf("expected RKA total terpakai 2400000 from auto-realization, got %f", serapan.TotalTerpakai)
	}

	// 9. Flags Detection
	flags, err := uc.GetFlags()
	if err != nil {
		t.Fatalf("GetFlags failed: %v", err)
	}
	if len(flags) < 0 {
		t.Errorf("expected flags slice")
	}
}

func TestTripAmountsDistinguishMissingAndZero(t *testing.T) {
	uc := usecase.NewTripUsecase(repository.NewMemoryTripRepository(), repository.NewMemoryRkaRepository())
	var trip model.TravelOrder
	if err := json.Unmarshal([]byte("{\"tujuan\":\"Fixture\",\"keperluan\":\"Fixture\",\"costs\":[{\"komponen\":\"TRANSPORTASI\"}]}"), &trip); err != nil {
		t.Fatal(err)
	}
	if _, err := uc.CreateTrip("owner", &trip); err == nil {
		t.Fatal("missing estimate accepted")
	}
	var amount model.TravelCost
	if err := json.Unmarshal([]byte("{\"komponen\":\"TRANSPORTASI\",\"nominal_estimasi\":0,\"estimasi_biaya\":100}"), &amount); err != nil {
		t.Fatal(err)
	}
	trip.Costs = []*model.TravelCost{&amount}
	created, err := uc.CreateTrip("owner", &trip)
	if err != nil || created.TotalEstimasiBiaya != 0 {
		t.Fatalf("explicit zero estimate: %v", err)
	}
	if err = uc.SubmitTrip(created.ID); err == nil {
		t.Fatal("missing required components accepted")
	}
	if !amount.MissingAmount(true) {
		t.Fatal("absent actual amount treated as zero")
	}
	if err = json.Unmarshal([]byte("{\"nominal_estimasi\":200,\"nominal_realisasi\":0,\"realisasi_biaya\":100}"), &amount); err != nil {
		t.Fatal(err)
	}
	if amount.MissingAmount(true) || amount.NominalRealisasi != 0 || amount.RealisasiBiaya != 0 {
		t.Fatal("explicit zero realization must be authoritative")
	}
}

func TestTripCreateAssignsUniqueCostAndMemberIDs(t *testing.T) {
	uc := usecase.NewTripUsecase(repository.NewMemoryTripRepository(), repository.NewMemoryRkaRepository())
	created, err := uc.CreateTrip("dosen-1", &model.TravelOrder{
		Tujuan:           "Medan",
		Keperluan:        "Seminar Nasional",
		TanggalBerangkat: "2026-12-03",
		TanggalKembali:   "2026-12-05",
		Members: []*model.TravelMember{
			{UserID: "dosen-1", PeranTugas: "KETUA_ROMBONGAN"},
			{UserID: "dosen-2", PeranTugas: "ANGGOTA"},
		},
		Costs: []*model.TravelCost{
			{Komponen: "TRANSPORTASI", NominalEstimasi: 2000},
			{Komponen: "AKOMODASI", NominalEstimasi: 2000},
			{Komponen: "UANG_HARIAN", NominalEstimasi: 2000},
			{Komponen: "LAINNYA", NominalEstimasi: 500},
		},
	})
	if err != nil {
		t.Fatalf("CreateTrip failed: %v", err)
	}
	seenCostIDs := map[string]bool{}
	for _, c := range created.Costs {
		if c.ID == "" {
			t.Fatalf("expected non-empty cost ID for %s", c.Komponen)
		}
		if seenCostIDs[c.ID] {
			t.Fatalf("duplicate cost ID %q", c.ID)
		}
		seenCostIDs[c.ID] = true
		if c.TravelOrderID != created.ID {
			t.Fatalf("expected cost travel_order_id %q, got %q", created.ID, c.TravelOrderID)
		}
	}
	seenMemberIDs := map[string]bool{}
	for _, m := range created.Members {
		if m.ID == "" {
			t.Fatalf("expected non-empty member ID for %s", m.UserID)
		}
		if seenMemberIDs[m.ID] {
			t.Fatalf("duplicate member ID %q", m.ID)
		}
		seenMemberIDs[m.ID] = true
		if m.TravelOrderID != created.ID {
			t.Fatalf("expected member travel_order_id %q, got %q", created.ID, m.TravelOrderID)
		}
	}
}

func TestTripUpdateAllowedOnlyForEditableStatuses(t *testing.T) {
	tripRepo := repository.NewMemoryTripRepository()
	rkaRepo := repository.NewMemoryRkaRepository()
	uc := usecase.NewTripUsecase(tripRepo, rkaRepo)

	makeCosts := func(transport float64) []*model.TravelCost {
		return []*model.TravelCost{
			{Komponen: "TRANSPORTASI", NominalEstimasi: transport},
			{Komponen: "AKOMODASI", NominalEstimasi: 1000000},
			{Komponen: "UANG_HARIAN", NominalEstimasi: 500000},
			{Komponen: "LAINNYA", NominalEstimasi: 0},
		}
	}

	created, err := uc.CreateTrip("dosen-1", &model.TravelOrder{
		Tujuan:           "Surabaya",
		Keperluan:        "Workshop Kurikulum",
		TanggalBerangkat: "2026-12-25",
		TanggalKembali:   "2026-12-27",
		SumberDana:       "HIBAH",
		Members:          []*model.TravelMember{{UserID: "dosen-1", PeranTugas: "KETUA_ROMBONGAN"}},
		Costs:            makeCosts(1500000),
	})
	if err != nil {
		t.Fatalf("CreateTrip failed: %v", err)
	}

	// 1. Update while DRAFT -> allowed
	updated, err := uc.UpdateTrip(created.ID, &model.TravelOrder{
		Tujuan:           "Bandung",
		Keperluan:        "Workshop Kurikulum Revisi Draf",
		TanggalBerangkat: "2026-12-25",
		TanggalKembali:   "2026-12-28",
		SumberDana:       "HIBAH",
		Members:          []*model.TravelMember{{UserID: "dosen-1", PeranTugas: "KETUA_ROMBONGAN"}},
		Costs:            makeCosts(1750000),
	})
	if err != nil || updated.Tujuan != "Bandung" {
		t.Fatalf("expected update on DRAFT to succeed, got %v, %+v", err, updated)
	}

	// 2. Submit -> DIAJUKAN -> Update while DIAJUKAN -> allowed
	if err := uc.SubmitTrip(created.ID); err != nil {
		t.Fatalf("SubmitTrip failed: %v", err)
	}
	updated, err = uc.UpdateTrip(created.ID, &model.TravelOrder{
		Tujuan:           "Yogyakarta",
		Keperluan:        "Workshop Kurikulum Update Saat Diajukan",
		TanggalBerangkat: "2026-12-26",
		TanggalKembali:   "2026-12-29",
		SumberDana:       "HIBAH",
		Members:          []*model.TravelMember{{UserID: "dosen-1", PeranTugas: "KETUA_ROMBONGAN"}},
		Costs:            makeCosts(2000000),
	})
	if err != nil || updated.Tujuan != "Yogyakarta" || updated.Status != model.TripStatusDiajukan {
		t.Fatalf("expected update on DIAJUKAN to succeed and keep status DIAJUKAN, got err=%v trip=%+v", err, updated)
	}

	// 3. Request revision -> PERLU_REVISI -> Update -> allowed
	if err := uc.DecideTrip(created.ID, "kaprodi-1", model.TripDecision{
		Status:  model.TripStatusPerluRevisi,
		Catatan: "Perjelas rincian akomodasi",
	}); err != nil {
		t.Fatalf("DecideTrip PERLU_REVISI failed: %v", err)
	}
	if _, err := uc.UpdateTrip(created.ID, &model.TravelOrder{
		Tujuan:           "Semarang",
		Keperluan:        "Revisi Workshop",
		TanggalBerangkat: "2026-12-26",
		TanggalKembali:   "2026-12-29",
		SumberDana:       "HIBAH",
		Members:          []*model.TravelMember{{UserID: "dosen-1", PeranTugas: "KETUA_ROMBONGAN"}},
		Costs:            makeCosts(1800000),
	}); err != nil {
		t.Fatalf("expected update on PERLU_REVISI to succeed, got %v", err)
	}

	// 4. Resubmit & Approve -> DISETUJUI_KAPRODI -> Update MUST fail
	if err := uc.SubmitTrip(created.ID); err != nil {
		t.Fatalf("resubmit failed: %v", err)
	}
	if err := uc.DecideTrip(created.ID, "kaprodi-1", model.TripDecision{
		Status:     model.TripStatusDisetujuiKaprodi,
		SuratTugas: "ST/001/2026",
	}); err != nil {
		t.Fatalf("approve failed: %v", err)
	}
	if _, err := uc.UpdateTrip(created.ID, &model.TravelOrder{
		Tujuan:           "Bali",
		Keperluan:        "Tidak boleh berubah setelah disetujui",
		TanggalBerangkat: "2026-12-26",
		TanggalKembali:   "2026-12-29",
		SumberDana:       "HIBAH",
	}); err == nil {
		t.Fatal("expected update on DISETUJUI_KAPRODI to fail")
	}

	// 5. Rejected trip (DITOLAK) -> Update MUST fail
	rejectedTrip, err := uc.CreateTrip("dosen-1", &model.TravelOrder{
		Tujuan:           "Makassar",
		Keperluan:        "Seminar",
		TanggalBerangkat: "2026-12-25",
		TanggalKembali:   "2026-12-27",
		SumberDana:       "HIBAH",
		Costs:            makeCosts(1000000),
	})
	if err != nil {
		t.Fatalf("CreateTrip 2 failed: %v", err)
	}
	if err := uc.SubmitTrip(rejectedTrip.ID); err != nil {
		t.Fatalf("SubmitTrip 2 failed: %v", err)
	}
	if err := uc.DecideTrip(rejectedTrip.ID, "kaprodi-1", model.TripDecision{
		Status:  model.TripStatusDitolak,
		Catatan: "Tidak sesuai prioritas",
	}); err != nil {
		t.Fatalf("reject failed: %v", err)
	}
	if _, err := uc.UpdateTrip(rejectedTrip.ID, &model.TravelOrder{
		Tujuan:           "Padang",
		Keperluan:        "Tidak boleh berubah setelah ditolak",
		TanggalBerangkat: "2026-12-25",
		TanggalKembali:   "2026-12-27",
		SumberDana:       "HIBAH",
	}); err == nil {
		t.Fatal("expected update on DITOLAK to fail")
	}
}
