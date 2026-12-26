package usecase_test

import (
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// ratedChecklist mengisi kelima komponen; komponen referensi memakai hasil yang diberikan.
func ratedChecklist(referensi string) []*model.RpsReviewItem {
	return []*model.RpsReviewItem{
		{Komponen: model.RpsKomponenCplCpmk, Hasil: "SESUAI"},
		{Komponen: model.RpsKomponenBahanKajian, Hasil: "SESUAI"},
		{Komponen: model.RpsKomponenMetode, Hasil: "SESUAI"},
		{Komponen: model.RpsKomponenPenilaian, Hasil: "SESUAI"},
		{Komponen: model.RpsKomponenReferensi, Hasil: referensi, Catatan: "Referensi 5 tahun terakhir"},
	}
}

func TestRpsUsecase(t *testing.T) {
	repo := repository.NewMemoryRpsRepository()
	uc := usecase.NewRpsUsecase(repo)

	// 1. Create submission
	sub := &model.RpsSubmission{
		CourseID:         "c1",
		AcademicPeriodID: "p1",
		DokumenURL:       "https://rps.url",
	}
	created, err := uc.CreateSubmission("dosen-1", sub)
	if err != nil {
		t.Fatalf("CreateSubmission failed: %v", err)
	}
	if created.Status != model.RpsStatusDraft {
		t.Errorf("expected DRAFT, got %s", created.Status)
	}

	// 2. Submit for review
	err = uc.SubmitForReview(created.ID)
	if err != nil {
		t.Fatalf("SubmitForReview failed: %v", err)
	}
	found, _ := uc.GetSubmissionByID(created.ID)
	if found.Status != model.RpsStatusDiajukan {
		t.Errorf("expected DIAJUKAN, got %s", found.Status)
	}

	// 3. Assign Reviewer (bukan pengampu dosen-1)
	err = uc.AssignReviewers(created.ID, []string{"dosen-peer-1", "dosen-peer-2"})
	if err != nil {
		t.Fatalf("AssignReviewers failed: %v", err)
	}
	// Coba assign pengampu (harus error)
	err = uc.AssignReviewers(created.ID, []string{"dosen-1"})
	if err == nil {
		t.Errorf("expected error when assigning course instructor as reviewer")
	}

	// 4. Review 5 Komponen SPMI
	items := []*model.RpsReviewItem{
		{Komponen: model.RpsKomponenCplCpmk, Skor: 4.8, Sesuai: true, Catatan: "Kesesuaian CPL dan CPMK sangat presisi"},
		{Komponen: model.RpsKomponenBahanKajian, Skor: 4.5, Sesuai: true, Catatan: "Bahan kajian terstruktur"},
		{Komponen: model.RpsKomponenMetodePembelajaran, Skor: 4.7, Sesuai: true, Catatan: "Metode SCL PBL"},
		{Komponen: model.RpsKomponenSistemPenilaian, Skor: 4.6, Sesuai: true, Catatan: "Rubrik holistik"},
		{Komponen: model.RpsKomponenKemutakhiranPustaka, Skor: 4.9, Sesuai: true, Catatan: "Pustaka 5 tahun terakhir"},
	}
	err = uc.ReviewSubmissionWithChecklist(created.ID, "dosen-peer-1", "RPS komprehensif", "DISETUJUI", items)
	if err != nil {
		t.Fatalf("ReviewSubmissionWithChecklist failed: %v", err)
	}
	found, _ = uc.GetSubmissionByID(created.ID)
	if found.Status != model.RpsStatusDireview {
		t.Errorf("RPS harus menunggu reviewer kedua, got %s", found.Status)
	}
	if err = uc.RatifySubmission(created.ID); err == nil {
		t.Errorf("RPS tidak boleh disahkan sebelum semua reviewer selesai")
	}
	if err = uc.ReviewSubmissionWithChecklist(created.ID, "dosen-peer-2", "Setuju", "DISETUJUI", ratedChecklist("SESUAI")); err != nil {
		t.Fatalf("review reviewer kedua: %v", err)
	}
	found, _ = uc.GetSubmissionByID(created.ID)
	if found.Status != model.RpsStatusDisetujuiGKM {
		t.Errorf("expected DISETUJUI_GKM, got %s", found.Status)
	}

	// 5. Update Tindak Lanjut Rencana Perbaikan (Improvement Plans)
	plans := []*model.CourseImprovementPlan{
		{
			ID:              "plan-1",
			CourseID:        "c1",
			Rekomendasi:     "Perbanyak studi kasus industri terkini",
			TindakLanjut:    "Menambahkan 2 studi kasus implementasi microservices",
			Status:          "SUDAH_DITERAPKAN",
			StatusPenerapan: "DITERAPKAN",
		},
	}
	err = uc.UpdateImprovementPlans(created.ID, plans)
	if err != nil {
		t.Fatalf("UpdateImprovementPlans failed: %v", err)
	}
	found, _ = uc.GetSubmissionByID(created.ID)
	if len(found.ImprovementPlans) != 1 {
		t.Errorf("expected 1 improvement plan, got %d", len(found.ImprovementPlans))
	}

	// 6. Kaprodi Ratify
	err = uc.RatifySubmission(created.ID)
	if err != nil {
		t.Fatalf("RatifySubmission failed: %v", err)
	}
	found, _ = uc.GetSubmissionByID(created.ID)
	if found.Status != model.RpsStatusDisahkanKaprodi {
		t.Errorf("expected DISAHKAN_KAPRODI, got %s", found.Status)
	}
}

func TestRpsUsecase_UpdateGuardsStatuses(t *testing.T) {
	repo := repository.NewMemoryRpsRepository()
	uc := usecase.NewRpsUsecase(repo)

	created, err := uc.CreateSubmission("dosen-1", &model.RpsSubmission{
		CourseID:         "c1",
		AcademicPeriodID: "p1",
		DokumenURL:       "/uploads/rps/awal.pdf",
		CatatanPengaju:   "Versi awal",
	})
	if err != nil {
		t.Fatalf("CreateSubmission failed: %v", err)
	}

	// 1. DRAF/DRAFT -> allowed
	updated, err := uc.UpdateSubmission(created.ID, &model.RpsSubmission{
		CourseID:       "c2",
		DokumenURL:     "/uploads/rps/revisi-draf.pdf",
		CatatanPengaju: "Edit saat draf",
	})
	if err != nil {
		t.Fatalf("expected UpdateSubmission to succeed on DRAFT, got: %v", err)
	}
	if updated.CourseID != "c2" || updated.CatatanPengaju != "Edit saat draf" {
		t.Errorf("expected updated course_id=c2 & catatan_pengaju, got %+v", updated)
	}

	// 2. DIAJUKAN -> allowed
	if err := uc.SubmitForReview(created.ID); err != nil {
		t.Fatalf("SubmitForReview failed: %v", err)
	}
	if _, err := uc.UpdateSubmission(created.ID, &model.RpsSubmission{
		DokumenURL:     "/uploads/rps/revisi-diajukan.pdf",
		CatatanPengaju: "Edit saat diajukan",
	}); err != nil {
		t.Fatalf("expected UpdateSubmission to succeed on DIAJUKAN, got: %v", err)
	}

	// 3. Assign reviewer -> DIREVIEW/SEDANG_DIREVIEW -> rejected
	if err := uc.AssignReviewers(created.ID, []string{"dosen-peer-1"}); err != nil {
		t.Fatalf("AssignReviewers failed: %v", err)
	}
	if _, err := uc.UpdateSubmission(created.ID, &model.RpsSubmission{
		DokumenURL: "/uploads/rps/blocked-review.pdf",
	}); err == nil {
		t.Errorf("expected UpdateSubmission to fail on SEDANG_DIREVIEW")
	}

	// 4. Reviewer requests revision -> PERLU_REVISI -> allowed
	if err := uc.ReviewSubmissionWithChecklist(created.ID, "dosen-peer-1", "Perlu perbaikan referensi", "PERLU_REVISI", ratedChecklist("PERLU_PERBAIKAN")); err != nil {
		t.Fatalf("ReviewSubmission PERLU_REVISI failed: %v", err)
	}
	if _, err := uc.UpdateSubmission(created.ID, &model.RpsSubmission{
		DokumenURL:     "/uploads/rps/revisi-pasca-review.pdf",
		CatatanPengaju: "Referensi telah diperbarui",
	}); err != nil {
		t.Fatalf("expected UpdateSubmission to succeed on PERLU_REVISI, got: %v", err)
	}

	// 5. Resubmit, re-assign reviewer, and approve by GKM -> DISETUJUI_GKM -> rejected
	if err := uc.SubmitForReview(created.ID); err != nil {
		t.Fatalf("SubmitForReview after revision failed: %v", err)
	}
	if err := uc.AssignReviewers(created.ID, []string{"dosen-peer-1"}); err != nil {
		t.Fatalf("AssignReviewers after revision failed: %v", err)
	}
	if err := uc.ReviewSubmissionWithChecklist(created.ID, "dosen-peer-1", "Sudah sesuai", "DISETUJUI", ratedChecklist("SESUAI")); err != nil {
		t.Fatalf("ReviewSubmission DISETUJUI failed: %v", err)
	}
	if _, err := uc.UpdateSubmission(created.ID, &model.RpsSubmission{
		DokumenURL: "/uploads/rps/blocked-disetujui.pdf",
	}); err == nil {
		t.Errorf("expected UpdateSubmission to fail on DISETUJUI_GKM")
	}

	// 6. Ratified by Kaprodi -> DISAHKAN_KAPRODI -> rejected
	if err := uc.RatifySubmission(created.ID); err != nil {
		t.Fatalf("RatifySubmission failed: %v", err)
	}
	if _, err := uc.UpdateSubmission(created.ID, &model.RpsSubmission{
		DokumenURL: "/uploads/rps/blocked-disahkan.pdf",
	}); err == nil {
		t.Errorf("expected UpdateSubmission to fail on DISAHKAN_KAPRODI")
	}
}

func TestRpsFirstUploadedDocumentIsVersionOne(t *testing.T) {
	uc := usecase.NewRpsUsecase(repository.NewMemoryRpsRepository())
	created, err := uc.CreateSubmission("dosen-1", &model.RpsSubmission{CourseID: "c1", AcademicPeriodID: "p1"})
	if err != nil {
		t.Fatal(err)
	}
	if uc.SubmitForReview(created.ID) == nil {
		t.Fatal("RPS tanpa dokumen seharusnya tidak bisa diajukan")
	}
	updated, err := uc.UpdateSubmission(created.ID, &model.RpsSubmission{DokumenURL: "attachment:abc"})
	if err != nil {
		t.Fatal(err)
	}
	if updated.NomorVersi != 1 || len(updated.Versions) != 1 || updated.Versions[0].NomorVersi != 1 {
		t.Fatalf("dokumen pertama seharusnya versi 1, dapat versi %d (%d entri)", updated.NomorVersi, len(updated.Versions))
	}
	updated, err = uc.UpdateSubmission(created.ID, &model.RpsSubmission{DokumenURL: "attachment:def"})
	if err != nil {
		t.Fatal(err)
	}
	if updated.NomorVersi != 2 || len(updated.Versions) != 2 {
		t.Fatalf("dokumen pengganti seharusnya versi 2, dapat %d", updated.NomorVersi)
	}
	if err := uc.SubmitForReview(created.ID); err != nil {
		t.Fatalf("RPS berdokumen seharusnya bisa diajukan: %v", err)
	}
}

func TestRpsImprovementPlanStatusValidated(t *testing.T) {
	uc := usecase.NewRpsUsecase(repository.NewMemoryRpsRepository())
	created, err := uc.CreateSubmission("dosen-1", &model.RpsSubmission{CourseID: "c1", AcademicPeriodID: "p1"})
	if err != nil {
		t.Fatal(err)
	}
	plan := &model.CourseImprovementPlan{ID: "plan-1", StatusPenerapan: "SUDAH_DITERAPKAN"}
	if err := uc.UpdateImprovementPlans(created.ID, []*model.CourseImprovementPlan{plan}); err != nil {
		t.Fatalf("status_penerapan yang valid ditolak: %v", err)
	}
	if plan.Status != "SUDAH_DITERAPKAN" {
		t.Fatalf("status seharusnya disalin dari status_penerapan, dapat %q", plan.Status)
	}
	empty := &model.CourseImprovementPlan{ID: "plan-2"}
	if err := uc.UpdateImprovementPlans(created.ID, []*model.CourseImprovementPlan{empty}); err == nil {
		t.Fatal("status kosong seharusnya ditolak")
	}
	if err := uc.UpdateImprovementPlans("tidak-ada", []*model.CourseImprovementPlan{plan}); err == nil {
		t.Fatal("RPS yang tidak ada seharusnya ditolak")
	}
}

func TestRpsResubmissionNeedsRevisedFile(t *testing.T) {
	uc := usecase.NewRpsUsecase(repository.NewMemoryRpsRepository())
	sub, err := uc.CreateSubmission("dosen-1", &model.RpsSubmission{
		CourseID: "c1", AcademicPeriodID: "p1", DosenPenyusunID: "dosen-1", DokumenURL: "attachment:berkas-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := uc.SubmitForReview(sub.ID); err != nil {
		t.Fatal(err)
	}
	if err := uc.AssignReviewers(sub.ID, []string{"dosen-2"}); err != nil {
		t.Fatal(err)
	}
	items := []*model.RpsReviewItem{}
	for _, k := range []string{model.RpsKomponenCplCpmk, model.RpsKomponenBahanKajian, model.RpsKomponenMetode, model.RpsKomponenPenilaian, model.RpsKomponenReferensi} {
		items = append(items, &model.RpsReviewItem{Komponen: k, Hasil: "PERLU_PERBAIKAN", Catatan: "Perbaiki"})
	}
	if err := uc.ReviewSubmissionWithChecklist(sub.ID, "dosen-2", "Belum sesuai", "PERLU_REVISI", items); err != nil {
		t.Fatal(err)
	}
	if err := uc.SubmitForReview(sub.ID); err == nil {
		t.Fatal("RPS dengan berkas yang sama tidak boleh diajukan kembali")
	}
	time.Sleep(20 * time.Millisecond) // jam Windows tidak selalu bergerak di antara dua perintah berurutan
	if _, err := uc.UpdateSubmission(sub.ID, &model.RpsSubmission{DokumenURL: "attachment:berkas-2"}); err != nil {
		t.Fatal(err)
	}
	if err := uc.SubmitForReview(sub.ID); err != nil {
		t.Fatalf("versi baru seharusnya dapat diajukan: %v", err)
	}
}

func TestRpsRevisionEndsReviewRound(t *testing.T) {
	uc := usecase.NewRpsUsecase(repository.NewMemoryRpsRepository())
	sub, err := uc.CreateSubmission("penyusun", &model.RpsSubmission{CourseID: "c1", AcademicPeriodID: "p1", DokumenURL: "https://rps.example.test/1"})
	mustPass(t, "buat", err)
	statusIs := func(want model.RpsStatus) {
		t.Helper()
		if got, _ := uc.GetSubmissionByID(sub.ID); got.Status != want {
			t.Fatalf("status = %s, seharusnya %s", got.Status, want)
		}
	}
	mustPass(t, "ajukan", uc.SubmitForReview(sub.ID))
	mustPass(t, "tugaskan tiga reviewer", uc.AssignReviewers(sub.ID, []string{"rev-a", "rev-b", "rev-c"}))
	mustPass(t, "A setuju", uc.ReviewSubmissionWithChecklist(sub.ID, "rev-a", "ok", "DISETUJUI", ratedChecklist("SESUAI")))
	mustFail(t, "A menilai dua kali", uc.ReviewSubmissionWithChecklist(sub.ID, "rev-a", "ok", "DISETUJUI", ratedChecklist("SESUAI")))
	mustPass(t, "B minta revisi", uc.ReviewSubmissionWithChecklist(sub.ID, "rev-b", "perbaiki", "PERLU_REVISI", ratedChecklist("PERLU_PERBAIKAN")))
	statusIs(model.RpsStatusPerluRevisi)
	mustFail(t, "C menilai putaran yang sudah berakhir", uc.ReviewSubmissionWithChecklist(sub.ID, "rev-c", "ok", "DISETUJUI", ratedChecklist("SESUAI")))
	got, _ := uc.GetSubmissionByID(sub.ID)
	if got.AwaitsReviewFrom("rev-c") {
		t.Error("penugasan C seharusnya dibatalkan")
	}

	// Putaran berikutnya hanya menunggu reviewer yang baru ditugaskan.
	_, err = uc.UpdateSubmission(sub.ID, &model.RpsSubmission{DokumenURL: "https://rps.example.test/2"})
	mustPass(t, "versi baru", err)
	mustPass(t, "ajukan ulang", uc.SubmitForReview(sub.ID))
	mustPass(t, "tugaskan B", uc.AssignReviewers(sub.ID, []string{"rev-b"}))
	mustPass(t, "B setuju", uc.ReviewSubmissionWithChecklist(sub.ID, "rev-b", "ok", "DISETUJUI", ratedChecklist("SESUAI")))
	statusIs(model.RpsStatusDisetujuiGKM)
}

func TestRpsCancelReviewer(t *testing.T) {
	uc := usecase.NewRpsUsecase(repository.NewMemoryRpsRepository())
	sub, err := uc.CreateSubmission("penyusun", &model.RpsSubmission{CourseID: "c1", AcademicPeriodID: "p1", DokumenURL: "https://rps.example.test/1"})
	mustPass(t, "buat", err)
	assignment := func(reviewer string) string {
		t.Helper()
		got, _ := uc.GetSubmissionByID(sub.ID)
		for _, r := range got.Reviews {
			if r.ReviewerID == reviewer && r.Status == model.RpsReviewDitugaskan {
				return r.ID
			}
		}
		t.Fatalf("penugasan aktif %s tidak ada", reviewer)
		return ""
	}
	cancel := func(reviewID string, want model.RpsStatus) {
		t.Helper()
		status, err := uc.CancelReviewer(reviewID, "kaprodi")
		got, _ := uc.GetSubmissionByID(sub.ID)
		if err != nil || status != want || got.Status != want {
			t.Fatalf("status = %s/%s, seharusnya %s (err %v)", status, got.Status, want, err)
		}
	}
	approve := func(reviewer string) error {
		return uc.ReviewSubmissionWithChecklist(sub.ID, reviewer, "ok", "DISETUJUI", ratedChecklist("SESUAI"))
	}

	// Satu-satunya reviewer dibatalkan: RPS kembali menunggu penugasan.
	mustPass(t, "ajukan", uc.SubmitForReview(sub.ID))
	mustPass(t, "tugaskan A", uc.AssignReviewers(sub.ID, []string{"rev-a"}))
	a := assignment("rev-a")
	_, err = uc.CancelReviewer(a, "penyusun")
	mustFail(t, "penyusun membatalkan reviewer sendiri", err)
	cancel(a, model.RpsStatusDiajukan)
	mustFail(t, "reviewer yang dibatalkan menilai", approve("rev-a"))

	// Putaran yang berakhir dengan revisi: persetujuan lama tidak berlaku untuk versi baru.
	mustPass(t, "tugaskan A dan B", uc.AssignReviewers(sub.ID, []string{"rev-a", "rev-b"}))
	mustPass(t, "A setuju", approve("rev-a"))
	mustPass(t, "B minta revisi", uc.ReviewSubmissionWithChecklist(sub.ID, "rev-b", "perbaiki", "PERLU_REVISI", ratedChecklist("PERLU_PERBAIKAN")))
	time.Sleep(20 * time.Millisecond) // jam Windows kasar; putaran dibedakan dari waktu versinya
	_, err = uc.UpdateSubmission(sub.ID, &model.RpsSubmission{DokumenURL: "https://rps.example.test/2"})
	mustPass(t, "versi baru", err)
	mustPass(t, "ajukan ulang", uc.SubmitForReview(sub.ID))
	mustPass(t, "tugaskan C", uc.AssignReviewers(sub.ID, []string{"rev-c"}))
	cancel(assignment("rev-c"), model.RpsStatusDiajukan)

	// Pembatalan terakhir meloloskan RPS hanya bila reviewer lain sudah menyetujui versi ini.
	mustPass(t, "tugaskan tiga", uc.AssignReviewers(sub.ID, []string{"rev-a", "rev-b", "rev-c"}))
	cancel(assignment("rev-c"), model.RpsStatusDireview)
	b := assignment("rev-b")
	mustPass(t, "A setuju lagi", approve("rev-a"))
	cancel(b, model.RpsStatusDisetujuiGKM)
	_, err = uc.CancelReviewer(b, "kaprodi")
	mustFail(t, "membatalkan dua kali", err)
}
