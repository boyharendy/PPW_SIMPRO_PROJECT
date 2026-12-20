package repository_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

func TestMemoryTripRepository(t *testing.T) {
	repo := repository.NewMemoryTripRepository()

	// 1. Create trip
	trip := &model.TravelOrder{
		NomorSuratTugas:    "ST/2024/09/001",
		Tujuan:             "Jakarta",
		Keperluan:          "Konferensi Nasional Pendidikan Tinggi",
		TanggalBerangkat:   "2024-10-10",
		TanggalKembali:     "2024-10-12",
		TotalEstimasiBiaya: 5000000,
		DiajukanOleh:       "dosen-01",
		Members: []*model.TravelMember{
			{UserID: "dosen-01", PeranTugas: "Pemakalah Utama"},
		},
		Costs: []*model.TravelCost{
			{Komponen: "Tiket Pesawat", NominalEstimasi: 3000000},
			{Komponen: "Akomodasi Hotel", NominalEstimasi: 2000000},
		},
	}
	created, err := repo.Create(trip)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}
	if created.Status != model.TripStatusDraft {
		t.Errorf("expected DRAFT status, got %s", created.Status)
	}

	// 2. FindAll
	trips, total, err := repo.FindAll("", "", 10, 0)
	if err != nil || total < 1 || len(trips) < 1 {
		t.Fatalf("FindAll failed: %v", err)
	}

	// 3. Update Status (Kaprodi approval)
	err = repo.UpdateStatus(created.ID, model.TripStatusDisetujuiKaprodi, "kaprodi-01", nil)
	if err != nil {
		t.Fatalf("UpdateStatus failed: %v", err)
	}

	// 4. Submit Report & Realization
	err = repo.SubmitReport(&model.TravelReport{
		TravelOrderID:  created.ID,
		RingkasanHasil: "Mempresentasikan paper dan menjalin kerja sama riset",
		VerifiedBy:     "kaprodi-01",
	}, 4850000)
	if err != nil {
		t.Fatalf("SubmitReport failed: %v", err)
	}

	// 5. FindByID
	found, err := repo.FindByID(created.ID)
	if err != nil || found.Report == nil || found.TotalRealisasiBiaya != 4850000 {
		t.Fatalf("FindByID check failed: %v", err)
	}

	// 6. Recap
	recap, err := repo.GetRecap()
	if err != nil || recap.TotalPerjalanan < 1 || recap.TotalRealisasiBiaya <= 0 {
		t.Fatalf("GetRecap failed: %v", err)
	}
}

func TestSupabaseTripRepositoryEnrichesParticipantNames(t *testing.T) {
	store := &fakeStore{rows: map[string]string{
		"travel_orders": `[{"id":"11111111-1111-1111-1111-111111111111","tujuan":"Bandung","keperluan":"Seminar","tanggal_berangkat":"2026-12-22","tanggal_kembali":"2026-12-24","status":"DIAJUKAN","diajukan_oleh":"a0000000-0000-0000-0000-000000000004"}]`,
		"travel_members": `[
			{"id":"22222222-2222-2222-2222-222222222221","travel_order_id":"11111111-1111-1111-1111-111111111111","user_id":"a0000000-0000-0000-0000-000000000004","peran_tugas":"KETUA_ROMBONGAN"},
			{"id":"22222222-2222-2222-2222-222222222222","travel_order_id":"11111111-1111-1111-1111-111111111111","user_id":"a0000000-0000-0000-0000-000000000006","peran_tugas":"ANGGOTA"}
		]`,
		"travel_costs":   `[]`,
		"travel_proofs":  `[]`,
		"travel_reports": `[]`,
		"profiles": `[
			{"id":"a0000000-0000-0000-0000-000000000004","nama_lengkap":"Ir. Hendra Wijaya, M.Sc."}
		]`,
		"simpro_lecturers": `[
			{"id":"a0000000-0000-0000-0000-000000000006","nama_lengkap":"Dr. Rina Fitriani, M.Kom."}
		]`,
	}}

	repo := repository.NewSupabaseTripRepository(store)
	trip, err := repo.FindByID("11111111-1111-1111-1111-111111111111")
	if err != nil {
		t.Fatalf("FindByID failed: %v", err)
	}
	if trip.NamaPengaju != "Ir. Hendra Wijaya, M.Sc." {
		t.Fatalf("expected NamaPengaju to be resolved, got %q", trip.NamaPengaju)
	}
	if len(trip.Members) != 2 {
		t.Fatalf("expected 2 members, got %d", len(trip.Members))
	}
	if trip.Members[0].NamaPeserta != "Ir. Hendra Wijaya, M.Sc." {
		t.Fatalf("expected member 0 name from profiles, got %q", trip.Members[0].NamaPeserta)
	}
	if trip.Members[1].NamaPeserta != "Dr. Rina Fitriani, M.Kom." {
		t.Fatalf("expected member 1 name from simpro_lecturers fallback, got %q", trip.Members[1].NamaPeserta)
	}
}
