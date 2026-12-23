package repository

import (
	"math"
	"testing"
	"time"

	"simpro-backend/internal/model"
)

func near(a, b float64) bool { return math.Abs(a-b) < 1e-9 }

func TestComputeRecapPerAspekDanMitra(t *testing.T) {
	questions := []*model.SurveyQuestion{
		{ID: "q1", Aspek: "Kompetensi"},
		{ID: "q2", Aspek: "Komunikasi"},
	}
	responses := []recapResponse{
		{PartnerID: "m1", Answers: []recapAnswer{{QuestionID: "q1", Nilai: 5}, {QuestionID: "q2", Nilai: 3}}},
		{PartnerID: "m1", Answers: []recapAnswer{{QuestionID: "q1", Nilai: 3}, {QuestionID: "q2", Nilai: 3}}},
		{PartnerID: "m2", Skor: 4}, // tanpa butir jawaban → pakai skor tersimpan
	}

	got := computeRecap(questions, responses)

	if got.Responden != 3 {
		t.Fatalf("responden = %d, want 3", got.Responden)
	}
	if !near(got.SkorPerAspek["Kompetensi"], 4) || !near(got.SkorPerAspek["Komunikasi"], 3) {
		t.Errorf("skor per aspek salah: %+v", got.SkorPerAspek)
	}
	if !near(got.SkorPerMitra["m1"], 3.5) || !near(got.SkorPerMitra["m2"], 4) {
		t.Errorf("skor per mitra salah: %+v", got.SkorPerMitra)
	}
	if !near(got.SkorRataRata, (4+3+4)/3.0) {
		t.Errorf("skor rata-rata = %v", got.SkorRataRata)
	}
}

func TestTrendPointsUrutPeriode(t *testing.T) {
	buckets := map[string]*trendBucket{}
	addTrend(buckets, "2025/2026", []recapResponse{{Skor: 4}, {Skor: 5}})
	addTrend(buckets, "2024/2025", []recapResponse{{Skor: 3}})
	addTrend(buckets, "2023/2024", nil) // tanpa respons → tidak muncul

	pts := trendPoints(buckets)
	if len(pts) != 2 {
		t.Fatalf("jumlah titik tren = %d, want 2", len(pts))
	}
	if pts[0].Periode != "2024/2025" || pts[1].Periode != "2025/2026" {
		t.Errorf("urutan periode salah: %s, %s", pts[0].Periode, pts[1].Periode)
	}
	if !near(pts[1].SkorRataRata, 4.5) || pts[1].Responden != 2 {
		t.Errorf("titik 2025/2026 salah: %+v", pts[1])
	}
}

func TestMemoryRecapAbaikanVoidDanHitungTren(t *testing.T) {
	r := &memorySurveyRepository{
		surveys:     map[string]*model.PartnerSurvey{},
		invitations: map[string]*model.PartnerInvitation{},
		submissions: map[string]*model.PartnerResponseSubmission{},
	}
	qs := []*model.SurveyQuestion{{ID: "q1", Aspek: "Etika"}}
	r.surveys["lama"] = &model.PartnerSurvey{ID: "lama", Program: model.ProgramKP, TahunAkademik: "2024/2025", Questions: qs}
	r.surveys["baru"] = &model.PartnerSurvey{ID: "baru", Program: model.ProgramKP, TahunAkademik: "2025/2026", Questions: qs}
	r.surveys["lain"] = &model.PartnerSurvey{ID: "lain", Program: model.ProgramPSI, TahunAkademik: "2025/2026", Questions: qs}

	r.submissions["s1"] = &model.PartnerResponseSubmission{SurveyID: "lama", Answers: []*model.PartnerResponseAnswer{{QuestionID: "q1", Nilai: 3}}}
	r.submissions["s2"] = &model.PartnerResponseSubmission{SurveyID: "baru", PartnerID: "m1", Answers: []*model.PartnerResponseAnswer{{QuestionID: "q1", Nilai: 5}}}
	now := time.Now()
	r.submissions["s3"] = &model.PartnerResponseSubmission{SurveyID: "baru", PartnerID: "m1", IsVoid: true, DivoidAt: &now, Answers: []*model.PartnerResponseAnswer{{QuestionID: "q1", Nilai: 1}}}
	r.submissions["s4"] = &model.PartnerResponseSubmission{SurveyID: "lain", Answers: []*model.PartnerResponseAnswer{{QuestionID: "q1", Nilai: 2}}}

	recap, err := r.GetRecap("baru")
	if err != nil {
		t.Fatal(err)
	}
	if recap.TotalResponden != 1 || !near(recap.SkorRataRata, 5) {
		t.Errorf("respons VOID ikut terhitung: responden=%d skor=%v", recap.TotalResponden, recap.SkorRataRata)
	}
	if !near(recap.SkorPerAspek["Etika"], 5) {
		t.Errorf("skor per aspek = %+v", recap.SkorPerAspek)
	}
	if len(recap.TrenPeriode) != 2 || recap.TrenPeriode[0].Periode != "2024/2025" || !near(recap.TrenPeriode[0].SkorRataRata, 3) {
		t.Errorf("tren antar periode salah (program lain tidak boleh ikut): %+v", recap.TrenPeriode)
	}
	// FR-28: indeks per program mencakup semua instrumen (KP = rata-rata 3 dan 5), bukan hanya yang dipilih.
	if len(recap.SkorPerProgram) != 2 || !near(recap.SkorPerProgram["KP"], 4) || !near(recap.SkorPerProgram["PSI"], 2) {
		t.Errorf("skor per program = %+v", recap.SkorPerProgram)
	}
}

func TestMemoryRecapPerProgramSatukanAliasDanLewatiKosong(t *testing.T) {
	r := &memorySurveyRepository{
		surveys: map[string]*model.PartnerSurvey{
			"a": {ID: "a", Program: model.ProgramKP},
			"b": {ID: "b", Program: model.ProgramKerjaPraktik},
			"c": {ID: "c", Program: model.ProgramPDLK}, // tanpa respons
		},
		invitations: map[string]*model.PartnerInvitation{},
		submissions: map[string]*model.PartnerResponseSubmission{
			"s1": {SurveyID: "a", SkorRataRata: 5},
			"s2": {SurveyID: "b", SkorRataRata: 4},
		},
	}
	recap, err := r.GetRecap("c")
	if err != nil {
		t.Fatal(err)
	}
	if len(recap.SkorPerProgram) != 1 || !near(recap.SkorPerProgram["KP"], 4.5) {
		t.Errorf("skor per program = %+v", recap.SkorPerProgram)
	}
}
