package repository_test

import (
	"encoding/json"
	"fmt"
	"slices"
	"testing"

	"github.com/jackc/pgx/v5"
	"simpro-backend/internal/repository"
)

// reviewStore mencatat perubahan yang dikirim ke database saat review diselesaikan.
type reviewStore struct {
	fakeStore
	reviews []string // satu nilai JSON per pembacaan rps_reviews
	closed  bool     // status RPS sudah diubah reviewer lain
	updates []string
}

func (s *reviewStore) Select(table string, _ map[string]string, dest any) error {
	if len(s.reviews) == 0 {
		return fmt.Errorf("koneksi terputus")
	}
	raw := s.reviews[0]
	s.reviews = s.reviews[1:]
	return json.Unmarshal([]byte(raw), dest)
}

func (s *reviewStore) Update(table string, filters map[string]string, body any, _ any) error {
	if filters["status"] != "" && s.closed {
		return pgx.ErrNoRows
	}
	s.updates = append(s.updates, fmt.Sprintf("%s %s %v", table, filters["id"], body.(map[string]interface{})["status"]))
	return nil
}

func TestSupabaseCompleteReviewWaitsForEveryReviewer(t *testing.T) {
	const mine = `[{"id":"a","rps_submission_id":"rps","status":"DITUGASKAN"}]`
	waiting := `[{"id":"a","status":"SELESAI_REVIEW"},{"id":"b","status":"DITUGASKAN"},{"id":"c","status":"DIBATALKAN"}]`
	done := `[{"id":"a","status":"SELESAI_REVIEW"},{"id":"b","status":"SELESAI_REVIEW"},{"id":"c","status":"DIBATALKAN"}]`
	finish := "rps_reviews eq.a SELESAI_REVIEW"
	cases := []struct {
		name, rekomendasi string
		reviews           []string
		closed, fails     bool
		want              []string
	}{
		{name: "masih ada reviewer lain", rekomendasi: "DISETUJUI", reviews: []string{mine, waiting}, want: []string{finish}},
		{name: "reviewer terakhir setuju", rekomendasi: "DISETUJUI", reviews: []string{mine, done}, want: []string{finish, "rps_submissions eq.rps DISETUJUI_GKM"}},
		{name: "minta revisi", rekomendasi: "PERLU_REVISI", reviews: []string{mine, waiting}, want: []string{finish, "rps_submissions eq.rps PERLU_REVISI", "rps_reviews eq.b DIBATALKAN"}},
		{name: "revisi masuk bersamaan", rekomendasi: "DISETUJUI", reviews: []string{mine, done}, closed: true, want: []string{finish}},
		{name: "review lain gagal dibaca", rekomendasi: "DISETUJUI", reviews: []string{mine}, fails: true, want: []string{finish}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			store := &reviewStore{reviews: c.reviews, closed: c.closed}
			err := repository.NewSupabaseRpsRepository(store).CompleteReview("a", c.rekomendasi, "catatan")
			if (err != nil) != c.fails {
				t.Fatalf("err = %v", err)
			}
			if !slices.Equal(store.updates, c.want) {
				t.Errorf("perubahan = %q, seharusnya %q", store.updates, c.want)
			}
		})
	}
}
