package usecase_test

import (
	"context"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/permit"
)

const (
	siti   = "a0000000-0000-0000-0000-000000000002"
	hendra = "a0000000-0000-0000-0000-000000000004"
	rian   = "a0000000-0000-0000-0000-000000000005"
	rina   = "a0000000-0000-0000-0000-000000000006"
)

func mustFail(t *testing.T, what string, err error) {
	t.Helper()
	if err == nil {
		t.Errorf("%s seharusnya ditolak", what)
	}
}

func mustPass(t *testing.T, what string, err error) {
	t.Helper()
	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}
}

func day(offset int) string { return time.Now().AddDate(0, 0, offset).Format("2006-01-02") }

func TestPublicationStagesFollowOrderWithEvidence(t *testing.T) {
	uc := usecase.NewPublicationUsecase(repository.NewMemoryPublicationRepository(), repository.NewMemoryReferenceRepository())
	_, err := uc.CreatePublication(hendra, &model.Publication{Judul: "Tanpa penulis", Tipe: model.PubJurnal, TahunTerbit: 2026})
	mustFail(t, "publikasi tanpa penulis", err)
	author := func() []*model.PublicationAuthor {
		return []*model.PublicationAuthor{{NamaPenulis: "Hendra", UserID: hendra, TipePenulis: "DOSEN", Peran: "PENULIS_PERTAMA", Urutan: 1}}
	}
	_, err = uc.CreatePublication(hendra, &model.Publication{Judul: "Tahun salah", Tipe: model.PubJurnal, TahunTerbit: 20, Authors: author()})
	mustFail(t, "tahun tidak valid", err)
	pub, err := uc.CreatePublication(hendra, &model.Publication{Judul: "Naskah", Tipe: model.PubJurnal, TahunTerbit: 2026, Authors: author()})
	mustPass(t, "buat publikasi", err)

	move := func(st model.PublicationStatus, bukti, tanggal string) error {
		return uc.AddStageLog(pub.ID, hendra, &model.PublicationStageLog{Tahap: st, TautanBukti: bukti, TanggalTahap: tanggal})
	}
	mustFail(t, "draf langsung terbit", move(model.PubStatusTerbit, "10.1234/x", ""))
	mustFail(t, "reviewer bukan dosen", uc.AssignReviewer(pub.ID, hendra, &model.PublicationReview{ReviewerID: rian}))
	mustFail(t, "tenggat lewat", uc.AssignReviewer(pub.ID, hendra, &model.PublicationReview{ReviewerID: rina, TenggatReview: day(-1)}))
	review := &model.PublicationReview{ReviewerID: rina, TenggatReview: day(7)}
	mustPass(t, "tetapkan reviewer", uc.AssignReviewer(pub.ID, hendra, review))
	mustFail(t, "reviewer ganda", uc.AssignReviewer(pub.ID, hendra, &model.PublicationReview{ReviewerID: rina}))
	mustFail(t, "ajukan saat review berjalan", move(model.PubStatusDiajukan, "submit.pdf", ""))
	mustFail(t, "review tanpa catatan", uc.CompleteReview(review.ID, "LAYAK_DIAJUKAN", " "))
	mustPass(t, "selesaikan review", uc.CompleteReview(review.ID, "LAYAK_DIAJUKAN", "Siap"))

	mustFail(t, "ajukan tanpa bukti", move(model.PubStatusDiajukan, "", ""))
	mustFail(t, "tanggal masa depan", move(model.PubStatusDiajukan, "submit.pdf", day(1)))
	mustPass(t, "ajukan", move(model.PubStatusDiajukan, "submit.pdf", day(-1)))
	mustFail(t, "tanggal mundur", move(model.PubStatusDalamReview, "", day(-2)))
	mustPass(t, "dalam review", move(model.PubStatusDalamReview, "", ""))
	mustFail(t, "teruskan sebelum diterima", uc.ForwardToKinerja(pub.ID))
	mustPass(t, "diterima", move(model.PubStatusDiterima, "loa.pdf", ""))
	mustPass(t, "teruskan ke kinerja", uc.ForwardToKinerja(pub.ID))
	mustFail(t, "terbit tanpa DOI/URL sah", move(model.PubStatusTerbit, "artikel.pdf", ""))
	mustPass(t, "terbit", move(model.PubStatusTerbit, "10.1234/naskah", ""))
	got, _ := uc.GetPublicationByID(pub.ID)
	if got.DOI != "10.1234/naskah" || !got.IsForwardedToKinerja {
		t.Errorf("DOI atau penanda kinerja tidak tersimpan: %+v", got)
	}
}

func TestStudentPublicationVerification(t *testing.T) {
	uc := usecase.NewPublicationUsecase(repository.NewMemoryPublicationRepository(), repository.NewMemoryReferenceRepository())
	pub, err := uc.CreatePublication(rian, &model.Publication{Judul: "Skripsi", Tipe: model.PubJurnal, TipePencatat: "MAHASISWA", TahunTerbit: 2026, VerifikatorID: hendra,
		Authors: []*model.PublicationAuthor{
			{NamaPenulis: "Rian", UserID: rian, TipePenulis: "MAHASISWA", Peran: "PENULIS_PERTAMA", Urutan: 1},
			{NamaPenulis: "Hendra", UserID: hendra, TipePenulis: "DOSEN", Peran: "PEMBIMBING", Urutan: 2},
		}})
	mustPass(t, "buat publikasi", err)
	if q, _ := uc.GetVerificationQueue(hendra); len(q) != 0 {
		t.Error("draf tidak boleh masuk antrean verifikasi")
	}
	mustFail(t, "verifikasi draf", uc.VerifyPublication(pub.ID, model.PubStatusTerverifikasi, hendra, ""))
	mustPass(t, "ajukan", uc.SubmitPublication(pub.ID, rian, "submit.pdf"))
	if q, _ := uc.GetVerificationQueue(hendra); len(q) != 1 {
		t.Error("pengajuan harus masuk antrean verifikasi")
	}
	mustPass(t, "tolak", uc.VerifyPublication(pub.ID, model.PubStatusDitolak, hendra, "Bukti kurang"))
	got, _ := uc.GetPublicationByID(pub.ID)
	if got.Status != model.PubStatusRevisi || got.StatusVerifikasi != "DITOLAK" {
		t.Errorf("penolakan harus mengembalikan ke revisi, dapat %s/%s", got.Status, got.StatusVerifikasi)
	}
	mustPass(t, "ajukan ulang", uc.SubmitPublication(pub.ID, rian, "submit-2.pdf"))
	mustPass(t, "verifikasi", uc.VerifyPublication(pub.ID, model.PubStatusTerverifikasi, hendra, ""))
	mustFail(t, "verifikasi dua kali", uc.VerifyPublication(pub.ID, model.PubStatusTerverifikasi, hendra, ""))

	// Setelah terverifikasi, tahapannya tetap dapat dilanjutkan sampai terbit tanpa verifikasi ulang.
	if got, _ = uc.GetPublicationByID(pub.ID); got.IsForwardedToKinerja {
		t.Error("karya yang baru diajukan belum boleh menjadi data kinerja dosen")
	}
	for _, st := range []model.PublicationStageLog{{Tahap: model.PubStatusDalamReview}, {Tahap: model.PubStatusDiterima, TautanBukti: "loa.pdf"}, {Tahap: model.PubStatusTerbit, TautanBukti: "10.1234/skripsi"}} {
		mustPass(t, "tahap "+string(st.Tahap), uc.AddStageLog(pub.ID, rian, &st))
	}
	if got, _ = uc.GetPublicationByID(pub.ID); got.Status != model.PubStatusTerbit || got.StatusVerifikasi != "TERVERIFIKASI" {
		t.Errorf("dapat %s/%s", got.Status, got.StatusVerifikasi)
	}
	mustPass(t, "teruskan ke kinerja", uc.ForwardToKinerja(pub.ID))
}

func TestComplaintHandlingFollowsOrder(t *testing.T) {
	uc := usecase.NewSecureComplaints(repository.NewMemoryComplaintRepository(), permit.NewPermitManager(""), []byte("uji"), repository.NewMemoryReferenceRepository())
	create := func(kategori model.ComplaintCategory) (*model.Complaint, error) {
		token, _, err := uc.IssuePermit(context.Background(), "mhs-"+string(kategori))
		mustPass(t, "permit", err)
		return uc.CreatePublicComplaint(&model.PublicComplaintRequest{PermitToken: token, Kategori: kategori, Judul: "Judul", IsiAduan: "Uraian"})
	}
	_, err := create("ASAL")
	mustFail(t, "kategori tidak dikenal", err)
	c, err := create(model.ComplaintCatFasilitas)
	mustPass(t, "buat aduan", err)

	due := func(offset int) *time.Time { d := time.Now().AddDate(0, 0, offset); return &d }
	mustFail(t, "selesai sebelum verifikasi", uc.ResolveComplaint(c.ID, siti, "beres"))
	mustFail(t, "disposisi sebelum verifikasi", uc.AddDisposition(c.ID, siti, hendra, "tangani", due(3)))
	mustFail(t, "status asal", uc.UpdateComplaintStatus(c.ID, "ASAL", siti))
	mustPass(t, "verifikasi", uc.VerifyComplaint(c.ID, siti))
	mustFail(t, "verifikasi ulang", uc.VerifyComplaint(c.ID, siti))
	mustFail(t, "disposisi tanpa tenggat", uc.AddDisposition(c.ID, siti, hendra, "tangani", nil))
	mustFail(t, "disposisi tenggat lewat", uc.AddDisposition(c.ID, siti, hendra, "tangani", due(-1)))
	mustFail(t, "disposisi ke mahasiswa", uc.AddDisposition(c.ID, siti, rian, "tangani", due(3)))
	mustPass(t, "disposisi tenggat hari ini", uc.AddDisposition(c.ID, siti, hendra, "tangani", due(0)))
	got, _ := uc.GetComplaintByID(c.ID, model.RolePengelolaAduan, false)
	if got.IsEscalatedKaprodi {
		t.Error("tenggat hari ini belum terlampaui")
	}
	mustFail(t, "teruskan aduan fasilitas ke satgas", uc.ForwardToSatgas(c.ID, "", "REF", "Petugas"))
	mustFail(t, "tutup sebelum selesai", uc.CloseComplaint(c.ID, siti, "alasan"))
	mustPass(t, "selesai", uc.ResolveComplaint(c.ID, hendra, "AC diganti"))
	pub, err := uc.GetPublicComplaint(c.KodeTiket)
	if err != nil || pub.SolusiTindakLanjut != "AC diganti" {
		t.Errorf("solusi tidak terbaca pelapor: %v", err)
	}
	_, err = uc.AddPublicMessage(c.KodeTiket, "Masih rusak", "")
	mustPass(t, "balasan pelapor", err)
	mustPass(t, "selesai kembali", uc.ResolveComplaint(c.ID, hendra, "Diperbaiki"))
	mustPass(t, "tutup", uc.CloseComplaint(c.ID, siti, "Tuntas"))
	mustFail(t, "verifikasi aduan tertutup", uc.VerifyComplaint(c.ID, siti))

	s, err := create(model.ComplaintCatPerundunganKekerasan)
	mustPass(t, "buat aduan kekerasan", err)
	mustPass(t, "verifikasi", uc.VerifyComplaint(s.ID, siti))
	mustFail(t, "disposisi aduan kekerasan", uc.AddDisposition(s.ID, siti, hendra, "tangani", due(3)))
	mustPass(t, "teruskan ke satgas", uc.ForwardToSatgas(s.ID, "", "REF-1", "Petugas Satgas"))
}

func TestEvaluationOwnershipAndPlanForwarding(t *testing.T) {
	refs := repository.NewMemoryReferenceRepository()
	evals := repository.NewMemoryEvaluationRepository()
	uc := usecase.NewEvaluationUsecase(evals, refs)
	mustPass(t, "pengampu", uc.CheckClassOwner("class-si201-a", hendra))
	mustFail(t, "bukan pengampu", uc.CheckClassOwner("class-si201-a", rina))

	draft := func(capaian float64) *model.CourseEvaluation {
		return &model.CourseEvaluation{CourseClassID: "class-si201-a", DiisiOleh: hendra, KesesuaianRPS: "SESUAI",
			CPMKList:         []*model.CpmkEvaluation{{KodeCPMK: "CPMK-1", Deskripsi: "Memodelkan", TargetKetercapaian: 75, RealisasiKetercapaian: capaian}},
			Grades:           []*model.CourseGradeDistribution{{NilaiHuruf: "A", JumlahMahasiswa: 30}},
			ImprovementPlans: []*model.CourseImprovementPlan{{Uraian: "Perbarui referensi", TargetKomponenRPS: "REFERENSI"}}}
	}
	_, err := uc.SaveEvaluation(draft(140))
	mustFail(t, "capaian di atas 100", err)
	saved, err := uc.SaveEvaluation(draft(80))
	mustPass(t, "simpan evaluasi", err)
	mustPass(t, "kirim evaluasi", uc.SubmitEvaluation("class-si201-a"))

	rps := usecase.NewCheckedRpsUsecase(repository.NewMemoryRpsRepository(), evals, refs)
	sub, err := rps.CreateSubmission(hendra, &model.RpsSubmission{CourseID: "course-si201", AcademicPeriodID: runningPeriod(t, refs), DokumenURL: "https://drive.example.test/rps"})
	mustPass(t, "ajukan RPS", err)
	got, err := rps.GetSubmissionByID(sub.ID)
	mustPass(t, "baca RPS", err)
	if len(got.ImprovementPlans) != 1 || got.ImprovementPlans[0].Uraian != saved.ImprovementPlans[0].Uraian {
		t.Errorf("rencana perbaikan tidak diteruskan ke RPS: %+v", got.ImprovementPlans)
	}

	mustPass(t, "ajukan review", rps.SubmitForReview(sub.ID))
	mustFail(t, "reviewer bukan dosen", rps.AssignReviewer(sub.ID, rian))
	mustPass(t, "tetapkan reviewer", rps.AssignReviewer(sub.ID, rina))
	mustFail(t, "setujui tanpa checklist", rps.ReviewSubmission(sub.ID, rina, "ok", "DISETUJUI"))
	mustFail(t, "setujui dengan komponen kurang", rps.ReviewSubmissionWithChecklist(sub.ID, rina, "ok", "DISETUJUI", ratedChecklist("PERLU_PERBAIKAN")))
	mustPass(t, "setujui", rps.ReviewSubmissionWithChecklist(sub.ID, rina, "ok", "DISETUJUI", ratedChecklist("SESUAI")))
	mustPass(t, "sahkan", rps.RatifySubmission(sub.ID, model.RpsRatification{OlehID: siti, Catatan: "Sah"}))
	if got, _ = rps.GetSubmissionByID(sub.ID); got.DisahkanOleh != siti {
		t.Errorf("pengesah tidak tercatat: %q", got.DisahkanOleh)
	}
}

func TestSurveyAnswersAndProgramScope(t *testing.T) {
	uc := usecase.NewSurveyUsecase(repository.NewMemorySurveyRepository())
	survey, err := uc.CreateSurvey(&model.PartnerSurvey{
		Judul: "Mitra PSI", Program: model.ProgramPSI, TahunAkademik: "2026/2027",
		Questions: []*model.SurveyQuestion{{Aspek: "Etika", IsActive: true}, {Aspek: "Teknis", IsActive: true}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := uc.CreateInvitation(&model.PartnerInvitation{SurveyID: survey.ID, PartnerID: "p1", EmailTujuan: "bukan-email"}); err == nil {
		t.Error("email tidak valid harus ditolak")
	}
	inv, err := uc.CreateInvitation(&model.PartnerInvitation{SurveyID: survey.ID, PartnerID: "p1", NamaMitra: "PT Contoh", EmailTujuan: "pic@contoh.id"})
	if err != nil {
		t.Fatal(err)
	}
	q1, q2 := survey.Questions[0].ID, survey.Questions[1].ID
	answer := func(id string, n int) *model.PartnerResponseAnswer {
		return &model.PartnerResponseAnswer{QuestionID: id, Nilai: n}
	}
	for name, answers := range map[string][]*model.PartnerResponseAnswer{
		"kosong":         nil,
		"kurang satu":    {answer(q1, 4)},
		"di luar skala":  {answer(q1, 4), answer(q2, 9)},
		"aspek asing":    {answer(q1, 4), answer("lain", 4)},
		"aspek dua kali": {answer(q1, 4), answer(q1, 5)},
		"nilai nol":      {answer(q1, 0), answer(q2, 3)},
	} {
		if err := uc.SubmitPublicResponse(&model.PartnerResponseSubmission{InvitationToken: inv.Token, NamaPengisi: "PIC", Answers: answers}); err == nil {
			t.Errorf("jawaban %s harus ditolak", name)
		}
	}
	valid := []*model.PartnerResponseAnswer{answer(q1, 4), answer(q2, 5)}
	if err := uc.SubmitPublicResponse(&model.PartnerResponseSubmission{InvitationToken: inv.Token, SurveyID: "palsu", PartnerID: "palsu", NamaPengisi: "PIC", Answers: valid}); err != nil {
		t.Fatal(err)
	}
	responses, _ := uc.GetResponses(survey.ID)
	if len(responses) != 1 || responses[0].PartnerID != "p1" || responses[0].NamaMitra != "PT Contoh" {
		t.Fatalf("respons harus terhubung ke mitra pada undangan: %+v", responses)
	}
	if _, err := uc.UpdateSurvey(survey.ID, &model.PartnerSurvey{Judul: "Diubah"}); err == nil {
		t.Error("instrumen yang sudah direspons harus terkunci")
	}
	for role, allowed := range map[model.Role]bool{
		model.RoleKoordKP: false, model.RoleKoordPSI: true, model.RoleKoordKP_PSI_PDLK: true, model.RoleKaprodi: true,
	} {
		if got := uc.CheckSurveyScope(survey.ID, role) == nil; got != allowed {
			t.Errorf("%s: akses instrumen = %v", role, got)
		}
		if got := uc.CheckResponseScope(responses[0].ID, role) == nil; got != allowed {
			t.Errorf("%s: akses respons = %v", role, got)
		}
	}
}

func TestSurveyDraftEditKeepsStatusAndQuestionIDs(t *testing.T) {
	uc := usecase.NewSurveyUsecase(repository.NewMemorySurveyRepository())
	draft, err := uc.CreateSurvey(&model.PartnerSurvey{Judul: "Draf", Status: "DRAF", Program: model.ProgramKP, Questions: []*model.SurveyQuestion{{Aspek: "Etika"}}})
	if err != nil || draft.IsActive {
		t.Fatalf("instrumen draf belum boleh aktif: %v", err)
	}
	if _, err := uc.CreateInvitation(&model.PartnerInvitation{SurveyID: draft.ID, PartnerID: "p1", EmailTujuan: "a@b.id"}); err == nil {
		t.Error("undangan dari instrumen draf harus ditolak")
	}
	kept := draft.Questions[0].ID
	if err := uc.ActivateTemplate(draft.ID); err != nil {
		t.Fatal(err)
	}
	updated, err := uc.UpdateSurvey(draft.ID, &model.PartnerSurvey{TahunAkademik: "2026/2027", Questions: []*model.SurveyQuestion{{ID: kept, Aspek: "Etika"}, {Aspek: "Komunikasi"}}})
	if err != nil {
		t.Fatal(err)
	}
	if !updated.IsActive || updated.Judul != "Draf" || updated.TahunAkademik != "2026/2027" {
		t.Errorf("pembaruan mengubah data yang tidak dikirim: %+v", updated)
	}
	if updated.Questions[0].ID != kept || updated.Questions[1].ID == "" {
		t.Error("ID aspek lama harus tetap dan aspek baru harus diberi ID")
	}
}

func TestRatifiedBudgetIsLockedAndRealizationIsChecked(t *testing.T) {
	uc := usecase.NewRkaUsecase(repository.NewMemoryRkaRepository())
	item := func(alokasi float64) *model.RkaBudgetItem {
		return &model.RkaBudgetItem{ID: "pos-1", NamaKegiatan: "ATK", AnggaranAlokasi: alokasi, IsActive: true}
	}
	if _, err := uc.CreateRka(&model.RkaDocument{TahunAnggaran: "abcd"}); err == nil {
		t.Error("tahun tidak valid harus ditolak")
	}
	if _, err := uc.CreateRka(&model.RkaDocument{TahunAnggaran: "2025", BudgetItems: []*model.RkaBudgetItem{item(1000)}}); err != nil {
		t.Fatal(err)
	}
	if _, err := uc.CreateRka(&model.RkaDocument{TahunAnggaran: "2025"}); err == nil {
		t.Error("tahun anggaran ganda harus ditolak")
	}
	approve := &model.RkaDocument{Status: model.BudgetStatusAktif, WorkflowState: []byte(`{"versi_aktif_id":"v1"}`), BudgetItems: []*model.RkaBudgetItem{item(1000)}}
	if _, err := uc.UpdateRkaAs("2025", approve, model.RoleKaprodi); err != nil {
		t.Fatal(err)
	}
	same := []byte(`{"versi_aktif_id":"v1"}`)
	if _, err := uc.UpdateRkaAs("2025", &model.RkaDocument{WorkflowState: same, BudgetItems: []*model.RkaBudgetItem{item(9000)}}, model.RoleKaprodi); err == nil {
		t.Error("pagu RKA aktif tidak boleh berubah tanpa versi baru")
	}
	if _, err := uc.UpdateRkaAs("2025", &model.RkaDocument{Status: model.BudgetStatusDraf, WorkflowState: same}, model.RoleKaprodi); err == nil {
		t.Error("RKA aktif tidak boleh kembali ke draf")
	}
	kept, err := uc.UpdateRkaAs("2025", &model.RkaDocument{WorkflowState: same}, model.RoleAdminProdi)
	if err != nil || kept.PaguTotal != 1000 {
		t.Errorf("pembaruan tanpa pos tidak boleh mengubah pagu: %v %+v", err, kept)
	}
	revision := &model.RkaDocument{WorkflowState: []byte(`{"versi_aktif_id":"v2"}`), BudgetItems: []*model.RkaBudgetItem{item(2000)}}
	if _, err := uc.UpdateRkaAs("2025", revision, model.RoleKaprodi); err != nil {
		t.Errorf("revisi yang disahkan Kaprodi harus diterima: %v", err)
	}
	real := func(pos, uraian, tanggal string) error {
		return uc.AddRealization("2025", &model.RkaRealization{BudgetItemId: pos, Uraian: uraian, Nominal: 100, TanggalRealisasi: tanggal})
	}
	for name, err := range map[string]error{
		"pos asing": real("pos-x", "ATK", "2025-03-01"), "tanpa uraian": real("pos-1", " ", "2025-03-01"),
		"tahun lain": real("pos-1", "ATK", "2024-03-01"), "tanpa tanggal": real("pos-1", "ATK", ""),
	} {
		if err == nil {
			t.Errorf("realisasi %s harus ditolak", name)
		}
	}
	if err := real("pos-1", "ATK", "2025-03-01"); err != nil {
		t.Errorf("realisasi sah ditolak: %v", err)
	}
}

func TestTripDatesAndBudgetLimit(t *testing.T) {
	rka := repository.NewMemoryRkaRepository()
	_, _ = rka.Create(&model.RkaDocument{TahunAnggaran: "2026", Status: model.BudgetStatusAktif, BudgetItems: []*model.RkaBudgetItem{{ID: "pos-1", NamaKegiatan: "Dinas", AnggaranAlokasi: 1000, IsActive: true}}})
	uc := usecase.NewTripUsecase(repository.NewMemoryTripRepository(), rka)
	trip := func(berangkat, kembali string, biaya float64) *model.TravelOrder {
		return &model.TravelOrder{
			Tujuan: "Medan", Keperluan: "Seminar", TanggalBerangkat: berangkat, TanggalKembali: kembali, SumberDana: "RKA_PRODI", RkaBudgetItemID: "pos-1",
			Costs: []*model.TravelCost{{Komponen: "TRANSPORTASI", NominalEstimasi: biaya}, {Komponen: "AKOMODASI"}, {Komponen: "UANG_HARIAN"}},
		}
	}
	if _, err := uc.CreateTrip("dosen-1", trip("2026-11-05", "2026-11-01", 10)); err == nil {
		t.Error("tanggal kembali sebelum berangkat harus ditolak")
	}
	undated, err := uc.CreateTrip("dosen-1", trip("", "", 10))
	if err != nil {
		t.Fatal(err)
	}
	if err := uc.SubmitTrip(undated.ID); err == nil {
		t.Error("usulan tanpa tanggal tidak boleh diajukan")
	}
	costly, _ := uc.CreateTrip("dosen-1", trip("2026-11-01", "2026-11-05", 5000))
	if err := uc.SubmitTrip(costly.ID); err == nil {
		t.Error("estimasi di atas sisa pagu harus ditolak")
	}
	ok, _ := uc.CreateTrip("dosen-1", trip("2026-11-01", "2026-11-05", 900))
	if len(ok.Members) != 1 || ok.Members[0].UserID != "dosen-1" {
		t.Errorf("pengaju harus tercatat sebagai pelaksana: %+v", ok.Members)
	}
	if err := uc.SubmitTrip(ok.ID); err != nil {
		t.Errorf("usulan sah ditolak: %v", err)
	}
}
