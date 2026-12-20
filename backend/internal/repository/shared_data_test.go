package repository_test

import (
	"encoding/json"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

// Kolom tahun_anggaran bertipe smallint: REST/PG mengirim angka, bukan string.
func TestSupabaseRkaReadsNumericYearAndWorkflowState(t *testing.T) {
	store := &fakeStore{rows: map[string]string{
		"rka_documents":    `[{"id":"11111111-1111-1111-1111-111111111111","tahun_anggaran":2026,"status":"DRAFT","pagu_total":1000,"total_terpakai":0,"workflow_state":{"versi_aktif_id":"v1","judul":"RKA"}}]`,
		"rka_activities":   `[]`,
		"rka_budget_items": `[]`,
		"rka_versions":     `[]`,
	}}
	repo := repository.NewSupabaseRkaRepository(store)
	doc, err := repo.FindByYear("2026")
	if err != nil {
		t.Fatalf("FindByYear: %v", err)
	}
	if doc.TahunAnggaran != "2026" {
		t.Fatalf("tahun %q", doc.TahunAnggaran)
	}
	var wf map[string]any
	if err := json.Unmarshal(doc.WorkflowState, &wf); err != nil || wf["versi_aktif_id"] != "v1" {
		t.Fatalf("workflow_state %s", doc.WorkflowState)
	}
	list, err := repo.FindAll()
	if err != nil || len(list) != 1 {
		t.Fatalf("FindAll %v %d", err, len(list))
	}
}

func TestSupabaseRkaRealizationRequiresSavedBudgetItem(t *testing.T) {
	repo := repository.NewSupabaseRkaRepository(&fakeStore{rows: map[string]string{"rka_budget_items": `[]`}})
	err := repo.AddRealization(&model.RkaRealization{BudgetItemId: "pos-lokal-1", Nominal: 10, Uraian: "x", TanggalRealisasi: "2026-01-01"})
	if err == nil {
		t.Fatal("pos anggaran non-UUID harus ditolak, bukan disimpan diam-diam")
	}
}

func TestSupabaseSurveyFindResponsesIncludesAnswers(t *testing.T) {
	store := &fakeStore{rows: map[string]string{
		"partner_responses":      `[{"id":"r1","invitation_id":"i1","survey_id":"s1","nama_pengisi":"Budi","sumber":"INPUT_KOORDINATOR","status":"VALID","skor_rata_rata":4.5,"is_void":false,"submitted_at":"2026-12-01T00:00:00Z"}]`,
		"partner_response_items": `[{"response_id":"r1","question_id":"q1","nilai":5},{"response_id":"r1","question_id":"q2","nilai":4}]`,
	}}
	repo := repository.NewSupabaseSurveyRepository(store)
	list, err := repo.FindResponses("s1")
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].InvitationID != "i1" || len(list[0].Answers) != 2 || list[0].Sumber != "INPUT_KOORDINATOR" {
		t.Fatalf("respons %+v", list)
	}
	if store.params["partner_responses"]["survey_id"] != "eq.s1" {
		t.Fatalf("filter %v", store.params["partner_responses"])
	}
}

func TestMemorySurveyResponsesAreListed(t *testing.T) {
	repo := repository.NewMemorySurveyRepository()
	s, _ := repo.CreateSurvey(&model.PartnerSurvey{Judul: "S", Program: model.ProgramKerjaPraktik})
	inv, err := repo.CreateInvitation(&model.PartnerInvitation{SurveyID: s.ID, PartnerID: "p1", EmailTujuan: "a@b.c"})
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.SubmitResponse(&model.PartnerResponseSubmission{InvitationToken: inv.Token, NamaPengisi: "Mitra"}); err != nil {
		t.Fatal(err)
	}
	if err := repo.SubmitManualResponse(&model.PartnerResponseSubmission{SurveyID: s.ID, NamaPengisi: "Koord", AlasanInputManual: "x"}); err != nil {
		t.Fatal(err)
	}
	list, _ := repo.FindResponses(s.ID)
	if len(list) != 2 {
		t.Fatalf("got %d", len(list))
	}
	for _, r := range list {
		if r.ID == "" || r.InvitationToken != "" {
			t.Fatalf("respons harus ber-ID dan tanpa token: %+v", r)
		}
	}
}
