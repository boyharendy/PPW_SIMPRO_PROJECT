package repository_test

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type httpCall struct {
	method, path, query string
}

func newCountingRestStore(t *testing.T, handler func(r *http.Request) (int, string, map[string]string)) (*database.RestStore, func() []httpCall) {
	t.Helper()
	var mu sync.Mutex
	var calls []httpCall
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.ReadAll(r.Body)
		mu.Lock()
		calls = append(calls, httpCall{r.Method, r.URL.Path, r.URL.RawQuery})
		mu.Unlock()
		status, body, hdrs := handler(r)
		for k, v := range hdrs {
			w.Header().Set(k, v)
		}
		if w.Header().Get("Content-Type") == "" {
			w.Header().Set("Content-Type", "application/json")
		}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, body)
	}))
	t.Cleanup(srv.Close)
	base := database.NewRestStore(database.NewSupabaseClient(srv.URL, "test-key"))
	scoped := base.Scope(context.Background(), database.RestContext{UserID: "00000000-0000-0000-0000-000000000001", Role: "KAPRODI"}, true)
	return scoped, func() []httpCall {
		mu.Lock()
		defer mu.Unlock()
		out := make([]httpCall, len(calls))
		copy(out, calls)
		return out
	}
}

func countCalls(calls []httpCall, method, path string) int {
	n := 0
	for _, c := range calls {
		if c.method == method && c.path == path {
			n++
		}
	}
	return n
}

func TestSurveyCreateAndSubmitBatchInserts(t *testing.T) {
	store, getCalls := newCountingRestStore(t, func(r *http.Request) (int, string, map[string]string) {
		if r.Method == http.MethodGet && r.URL.Path == "/rest/v1/partner_invitations" {
			return 200, `[{"id":"inv-1","survey_id":"s-1","partner_id":"p-1","is_completed":false}]`, nil
		}
		return 201, `[{"id":"ok"}]`, nil
	})
	repo := repository.NewSupabaseSurveyRepository(store)

	_, err := repo.CreateSurvey(&model.PartnerSurvey{
		Judul:   "Survei KP",
		Program: model.ProgramKerjaPraktik,
		Questions: []*model.SurveyQuestion{
			{Aspek: "A1", Pertanyaan: "P1", Urutan: 1, SkalaMin: 1, SkalaMax: 5},
			{Aspek: "A2", Pertanyaan: "P2", Urutan: 2, SkalaMin: 1, SkalaMax: 5},
			{Aspek: "A3", Pertanyaan: "P3", Urutan: 3, SkalaMin: 1, SkalaMax: 5},
			{Aspek: "A4", Pertanyaan: "P4", Urutan: 4, SkalaMin: 1, SkalaMax: 5},
		},
	})
	if err != nil {
		t.Fatalf("CreateSurvey: %v", err)
	}
	if n := countCalls(getCalls(), http.MethodPost, "/rest/v1/survey_questions"); n != 1 {
		t.Fatalf("expected 1 bulk POST to survey_questions, got %d", n)
	}

	err = repo.SubmitResponse(&model.PartnerResponseSubmission{
		InvitationToken: "tok-1",
		NamaPengisi:     "Budi",
		Answers: []*model.PartnerResponseAnswer{
			{QuestionID: "q1", Nilai: 5},
			{QuestionID: "q2", Nilai: 4},
			{QuestionID: "q3", Nilai: 5},
			{QuestionID: "q4", Nilai: 4},
		},
	})
	if err != nil {
		t.Fatalf("SubmitResponse: %v", err)
	}
	if n := countCalls(getCalls(), http.MethodPost, "/rest/v1/partner_response_items"); n != 1 {
		t.Fatalf("expected 1 bulk POST to partner_response_items, got %d", n)
	}
}

func TestPublicationCreateBatchesAuthorsAndFindAllCombinesCount(t *testing.T) {
	store, getCalls := newCountingRestStore(t, func(r *http.Request) (int, string, map[string]string) {
		switch {
		case r.Method == http.MethodPost:
			return 201, `[{"id":"ok"}]`, nil
		case r.URL.Path == "/rest/v1/publications":
			return 206, `[{"id":"pub-1","judul":"Test"}]`, map[string]string{"Content-Range": "0-0/1"}
		default:
			return 200, `[]`, nil
		}
	})
	repo := repository.NewSupabasePublicationRepository(store)

	_, err := repo.Create(&model.Publication{
		Judul: "Jurnal A",
		Tipe:  model.PublicationType("JURNAL"),
		Authors: []*model.PublicationAuthor{
			{NamaPenulis: "A", Urutan: 1},
			{NamaPenulis: "B", Urutan: 2},
			{NamaPenulis: "C", Urutan: 3},
		},
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if n := countCalls(getCalls(), http.MethodPost, "/rest/v1/publication_authors"); n != 1 {
		t.Fatalf("expected 1 bulk POST to publication_authors, got %d", n)
	}

	_, total, err := repo.FindAll("", "", 0, 20, 0)
	if err != nil || total != 1 {
		t.Fatalf("FindAll: total=%d err=%v", total, err)
	}
	if n := countCalls(getCalls(), http.MethodGet, "/rest/v1/publications"); n != 1 {
		t.Fatalf("expected 1 combined GET+count to publications, got %d", n)
	}
}

func TestTripCreateBatchesMembersAndCostsAndFindAllCombinesCount(t *testing.T) {
	store, getCalls := newCountingRestStore(t, func(r *http.Request) (int, string, map[string]string) {
		switch {
		case r.Method == http.MethodPost:
			return 201, `[{"id":"ok"}]`, nil
		case r.URL.Path == "/rest/v1/travel_orders":
			return 206, `[{"id":"tr-1","diajukan_oleh":"00000000-0000-0000-0000-000000000001"}]`, map[string]string{"Content-Range": "0-0/1"}
		default:
			return 200, `[]`, nil
		}
	})
	repo := repository.NewSupabaseTripRepository(store)

	_, err := repo.Create(&model.TravelOrder{
		Tujuan:           "Jakarta",
		Keperluan:        "Seminar",
		TanggalBerangkat: "2027-02-01",
		TanggalKembali:   "2027-02-03",
		DiajukanOleh:     "00000000-0000-0000-0000-000000000001",
		Members: []*model.TravelMember{
			{UserID: "00000000-0000-0000-0000-000000000001", PeranTugas: "KETUA_ROMBONGAN"},
			{UserID: "00000000-0000-0000-0000-000000000002", PeranTugas: "ANGGOTA"},
		},
		Costs: []*model.TravelCost{
			{Komponen: "TRANSPORTASI", NominalEstimasi: 500000},
			{Komponen: "AKOMODASI", NominalEstimasi: 600000},
			{Komponen: "UANG_HARIAN", NominalEstimasi: 300000},
			{Komponen: "LAIN_LAIN", NominalEstimasi: 100000},
		},
	})
	if err != nil {
		t.Fatalf("Create trip: %v", err)
	}
	if n := countCalls(getCalls(), http.MethodPost, "/rest/v1/travel_members"); n != 1 {
		t.Fatalf("expected 1 bulk POST to travel_members, got %d", n)
	}
	if n := countCalls(getCalls(), http.MethodPost, "/rest/v1/travel_costs"); n != 1 {
		t.Fatalf("expected 1 bulk POST to travel_costs, got %d", n)
	}

	_, total, err := repo.FindAll("", "00000000-0000-0000-0000-000000000001", 20, 0)
	if err != nil || total != 1 {
		t.Fatalf("FindAll trips: total=%d err=%v", total, err)
	}
	if n := countCalls(getCalls(), http.MethodGet, "/rest/v1/travel_orders"); n != 1 {
		t.Fatalf("expected 1 combined GET+count to travel_orders, got %d", n)
	}
}

func TestRkaSyncRelationalBatchesInsertsAndSkipsUnchanged(t *testing.T) {
	act1 := "11111111-1111-1111-1111-111111111111"
	act2 := "22222222-2222-2222-2222-222222222222"
	item1 := "33333333-3333-3333-3333-333333333333"
	item2 := "44444444-4444-4444-4444-444444444444"
	docID := "55555555-5555-5555-5555-555555555555"

	store, getCalls := newCountingRestStore(t, func(r *http.Request) (int, string, map[string]string) {
		switch {
		case r.Method == http.MethodPost || r.Method == http.MethodPatch:
			return 200, `[{"id":"` + docID + `"}]`, nil
		case r.URL.Path == "/rest/v1/rka_documents":
			return 200, `[{"id":"` + docID + `","tahun_anggaran":"2026","status":"DRAF"}]`, nil
		case r.URL.Path == "/rest/v1/rka_activities":
			return 200, `[{"id":"` + act1 + `","rka_id":"` + docID + `","nama_kegiatan":"Keg 1","indikator_kinerja":"-","target_kinerja":"100%","triwulan":1,"status_pelaksanaan":"BELUM_TERLAKSANA","is_active":true}]`, nil
		case r.URL.Path == "/rest/v1/rka_budget_items":
			return 200, `[{"id":"` + item1 + `","rka_id":"` + docID + `","activity_id":"` + act1 + `","kode_mata_anggaran":"5211","nama_kegiatan":"Pos 1","kategori":"OPERASIONAL","sumber_dana":"RKAT_UNIVERSITAS","triwulan":1,"anggaran_alokasi":1000000,"is_active":true}]`, nil
		default:
			return 200, `[]`, nil
		}
	})
	repo := repository.NewSupabaseRkaRepository(store)

	_, err := repo.Update("2026", &model.RkaDocument{
		PaguTotal: 2500000,
		Status:    model.BudgetStatusDraf,
		Activities: []*model.RkaActivity{
			{ID: act1, NamaKegiatan: "Keg 1", IndikatorKinerja: "-", TargetKinerja: "100%", Triwulan: 1, StatusPelaksanaan: "BELUM_TERLAKSANA", IsActive: true},
			{ID: act2, NamaKegiatan: "Keg 2", IndikatorKinerja: "-", TargetKinerja: "50%", Triwulan: 2, StatusPelaksanaan: "BELUM_TERLAKSANA", IsActive: true},
		},
		BudgetItems: []*model.RkaBudgetItem{
			{ID: item1, ActivityID: act1, KodeMataAnggaran: "5211", NamaKegiatan: "Pos 1", Kategori: "OPERASIONAL", SumberDana: "RKAT_UNIVERSITAS", Triwulan: 1, AnggaranAlokasi: 1000000, IsActive: true},
			{ID: item2, ActivityID: act2, KodeMataAnggaran: "5212", NamaKegiatan: "Pos 2", Kategori: "OPERASIONAL", SumberDana: "RKAT_UNIVERSITAS", Triwulan: 2, AnggaranAlokasi: 1500000, IsActive: true},
		},
	})
	if err != nil {
		t.Fatalf("Update RKA: %v", err)
	}
	calls := getCalls()
	if n := countCalls(calls, http.MethodPatch, "/rest/v1/rka_activities"); n != 0 {
		t.Fatalf("expected 0 PATCHes for unchanged rka_activities, got %d", n)
	}
	if n := countCalls(calls, http.MethodPatch, "/rest/v1/rka_budget_items"); n != 0 {
		t.Fatalf("expected 0 PATCHes for unchanged rka_budget_items, got %d", n)
	}
	if n := countCalls(calls, http.MethodPost, "/rest/v1/rka_activities"); n != 1 {
		t.Fatalf("expected 1 bulk POST for new rka_activities, got %d", n)
	}
	if n := countCalls(calls, http.MethodPost, "/rest/v1/rka_budget_items"); n != 1 {
		t.Fatalf("expected 1 bulk POST for new rka_budget_items, got %d", n)
	}
}

func TestRpsAssignReviewersAndFindByIDBatch(t *testing.T) {
	store, getCalls := newCountingRestStore(t, func(r *http.Request) (int, string, map[string]string) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/rest/v1/rps_reviews":
			return 201, `[{"id":"rev-1"},{"id":"rev-2"}]`, nil
		case r.Method == http.MethodPost || r.Method == http.MethodPatch:
			return 200, `[{"id":"ok"}]`, nil
		case r.URL.Path == "/rest/v1/rps_submissions":
			return 200, `[{"id":"rps-1","dosen_penyusun_id":"dosen-owner","status":"DIAJUKAN"}]`, nil
		case r.URL.Path == "/rest/v1/rps_reviews":
			return 200, `[{"id":"rev-1","rps_submission_id":"rps-1","reviewer_id":"rev-a"},{"id":"rev-2","rps_submission_id":"rps-1","reviewer_id":"rev-b"}]`, nil
		default:
			return 200, `[]`, nil
		}
	})
	repo := repository.NewSupabaseRpsRepository(store)

	if err := repo.AssignReviewers("rps-1", []string{"rev-a", "rev-b"}, "2027-03-01"); err != nil {
		t.Fatalf("AssignReviewers: %v", err)
	}
	if n := countCalls(getCalls(), http.MethodPost, "/rest/v1/rps_review_items"); n != 1 {
		t.Fatalf("expected 1 bulk POST to rps_review_items for 2 reviewers (10 items), got %d", n)
	}

	if _, err := repo.FindByID("rps-1"); err != nil {
		t.Fatalf("FindByID: %v", err)
	}
	if n := countCalls(getCalls(), http.MethodGet, "/rest/v1/rps_review_items"); n != 2 {
		// 1 from AssignReviewers -> FindByID, 1 from explicit FindByID (not 2+2=4!)
		t.Fatalf("expected 1 batched GET to rps_review_items per FindByID (2 total), got %d", n)
	}
}

func TestEvaluationSaveBatchesCpmkAndGrades(t *testing.T) {
	store, getCalls := newCountingRestStore(t, func(r *http.Request) (int, string, map[string]string) {
		switch r.Method {
		case http.MethodPost, http.MethodPatch, http.MethodDelete:
			return 200, `[{"id":"ok"}]`, nil
		default:
			return 200, `[]`, nil
		}
	})
	repo := repository.NewSupabaseEvaluationRepository(store)

	_, err := repo.Save(&model.CourseEvaluation{
		CourseClassID: "cls-1",
		Status:        "DRAFT",
		CPMKList: []*model.CpmkEvaluation{
			{KodeCPMK: "CPMK-1", Deskripsi: "D1"},
			{KodeCPMK: "CPMK-2", Deskripsi: "D2"},
			{KodeCPMK: "CPMK-3", Deskripsi: "D3"},
		},
		Grades: []*model.CourseEvaluationGrade{
			{NilaiHuruf: "A", JumlahMahasiswa: 10},
			{NilaiHuruf: "AB", JumlahMahasiswa: 8},
			{NilaiHuruf: "B", JumlahMahasiswa: 6},
			{NilaiHuruf: "BC", JumlahMahasiswa: 4},
			{NilaiHuruf: "C", JumlahMahasiswa: 2},
		},
		ImprovementPlans: []*model.CourseImprovementPlan{
			{Uraian: "Plan 1", TargetKomponenRPS: "METODE", Status: "BELUM_DITERAPKAN"},
			{Uraian: "Plan 2", TargetKomponenRPS: "PENILAIAN", Status: "BELUM_DITERAPKAN"},
		},
	})
	if err != nil {
		t.Fatalf("Save evaluation: %v", err)
	}
	calls := getCalls()
	if n := countCalls(calls, http.MethodPost, "/rest/v1/cpmk_evaluations"); n != 1 {
		t.Fatalf("expected 1 bulk POST to cpmk_evaluations, got %d", n)
	}
	if n := countCalls(calls, http.MethodPost, "/rest/v1/course_evaluation_grades"); n != 1 {
		t.Fatalf("expected 1 bulk POST to course_evaluation_grades, got %d", n)
	}
	if n := countCalls(calls, http.MethodPost, "/rest/v1/course_improvement_plans"); n != 1 {
		t.Fatalf("expected 1 bulk POST to course_improvement_plans, got %d", n)
	}
}

func TestComplaintFindMyDispositionsAvoidsNPlusOne(t *testing.T) {
	store, getCalls := newCountingRestStore(t, func(r *http.Request) (int, string, map[string]string) {
		switch r.URL.Path {
		case "/rest/v1/complaint_dispositions":
			if strings.Contains(r.URL.RawQuery, "kepada_petugas_id") {
				return 200, `[{"id":"d1","complaint_id":"c1"},{"id":"d2","complaint_id":"c2"},{"id":"d3","complaint_id":"c3"}]`, nil
			}
			return 200, `[{"id":"d1","complaint_id":"c1"},{"id":"d2","complaint_id":"c2"},{"id":"d3","complaint_id":"c3"}]`, nil
		case "/rest/v1/simpro_visible_complaints":
			return 200, `[{"id":"c1","status":"DIDISPOSISIKAN"},{"id":"c2","status":"DIDISPOSISIKAN"},{"id":"c3","status":"DIDISPOSISIKAN"}]`, nil
		default:
			return 200, `[]`, nil
		}
	})
	repo := repository.NewSupabaseComplaintRepository(store)

	list, err := repo.FindMyDispositions("petugas-1")
	if err != nil {
		t.Fatalf("FindMyDispositions: %v", err)
	}
	if len(list) != 3 {
		t.Fatalf("expected 3 complaints, got %d", len(list))
	}
	if n := countCalls(getCalls(), http.MethodGet, "/rest/v1/simpro_visible_complaints"); n != 1 {
		t.Fatalf("expected 1 batched GET to simpro_visible_complaints (not N+1), got %d", n)
	}
}
