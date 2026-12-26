package repository_test

import (
	"strings"
	"testing"

	"simpro-backend/internal/repository"
)

const (
	studentID = "a0000000-0000-0000-0000-000000000005"
	ownPubID  = "b0000000-0000-0000-0000-000000000001"
)

func TestPublicationListIsLimitedToTheViewer(t *testing.T) {
	store := &fakeStore{rows: map[string]string{
		"publications":           `[]`,
		"publication_authors":    `[{"publication_id":"` + ownPubID + `","nama_penulis":"Rian","tipe_penulis":"MAHASISWA","persentase_kontribusi":100}]`,
		"publication_reviews":    `[{"publication_id":"b0000000-0000-0000-0000-000000000002","status":"DIBATALKAN"}]`,
		"publication_stage_logs": `[]`,
	}}
	repo := repository.NewSupabasePublicationRepository(store)
	if _, _, err := repo.FindAll("", "", 0, 20, 0, studentID); err != nil {
		t.Fatal(err)
	}
	if got := store.params["publications"]["id"]; got != "in.("+ownPubID+")" {
		t.Fatalf("daftar harus dibatasi pada publikasi sendiri, filter %q", got)
	}

	store.rows["publication_authors"] = `[]`
	list, total, err := repo.FindAll("", "", 0, 20, 0, studentID)
	if err != nil || total != 0 || len(list) != 0 {
		t.Fatalf("tanpa publikasi sendiri daftar harus kosong: %v %d %v", list, total, err)
	}
}

func TestPublicationListCarriesAuthorsAndRecorder(t *testing.T) {
	store := &fakeStore{rows: map[string]string{
		"publications":           `[{"id":"` + ownPubID + `","created_by":"` + studentID + `"}]`,
		"publication_authors":    `[{"publication_id":"` + ownPubID + `","user_id":"d1","tipe_penulis":"DOSEN"},{"publication_id":"` + ownPubID + `","user_id":"` + studentID + `","tipe_penulis":"MAHASISWA"}]`,
		"publication_stage_logs": `[{"publication_id":"` + ownPubID + `","tahap":"DRAFT"}]`,
	}}
	list, _, err := repository.NewSupabasePublicationRepository(store).FindAll("", "", 0, 20, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(list[0].Authors) != 2 || len(list[0].StageLogs) != 1 || list[0].TipePencatat != "MAHASISWA" {
		t.Fatalf("rincian daftar kurang: %+v", list[0])
	}
	if _, limited := store.params["publications"]["id"]; limited {
		t.Fatal("Kaprodi melihat semua publikasi")
	}
}

func TestRpsListTakesDocumentAndReviewersFromRelatedTables(t *testing.T) {
	store := &fakeStore{rows: map[string]string{
		"rps_submissions":  `[{"id":"s1"},{"id":"s2"}]`,
		"rps_versions":     `[{"rps_submission_id":"s1","nomor_versi":1,"dokumen_url":"a"},{"rps_submission_id":"s1","nomor_versi":2,"dokumen_url":"b","catatan_revisi":"perbaikan"}]`,
		"rps_reviews":      `[{"id":"r1","rps_submission_id":"s1","reviewer_id":"u1","status":"DITUGASKAN"},{"id":"r2","rps_submission_id":"s1","reviewer_id":"u2","status":"DIBATALKAN"}]`,
		"rps_review_items": `[{"rps_review_id":"r1","komponen":"BAHAN_KAJIAN","hasil":"SESUAI"}]`,
	}}
	subs, err := repository.NewSupabaseRpsRepository(store).FindAll("", "")
	if err != nil {
		t.Fatal(err)
	}
	s := subs[0]
	if s.NomorVersi != 2 || s.DokumenURL != "b" || s.CatatanPengaju != "perbaikan" || strings.Join(s.ReviewerIDs, ",") != "u1" || len(s.Reviews[0].Items) != 1 {
		t.Fatalf("pengajuan belum lengkap: %+v", s)
	}
	if subs[1].NomorVersi != 1 || subs[1].DokumenURL != "" {
		t.Fatalf("pengajuan tanpa dokumen: %+v", subs[1])
	}
}
