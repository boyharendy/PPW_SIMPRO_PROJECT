package repository

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"simpro-backend/internal/database"
)

// Memakai RestStore asli agar filter yang tidak didukung lapisan database ikut ketahuan:
// GetRecap mengabaikan galat baca, sehingga kesalahan filter hanya tampak sebagai data hilang.
func TestSupabaseRecapPerProgramDanTren(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		body := "[]"
		switch r.URL.Path {
		case "/rest/v1/partner_surveys":
			if q.Get("id") == "eq.kp-baru" {
				body = `[{"id":"kp-baru","program":"KP","tahun_akademik":"2025/2026"}]`
			} else {
				body = `[{"id":"kp-baru","program":"KP","tahun_akademik":"2025/2026"},
					{"id":"kp-lama","program":"KP","tahun_akademik":"2024/2025"},
					{"id":"psi","program":"PSI","tahun_akademik":"2025/2026"},
					{"id":"pdlk","program":"PDLK","tahun_akademik":"2025/2026"}]`
			}
		case "/rest/v1/partner_responses":
			switch q.Get("survey_id") {
			case "eq.kp-baru":
				body = `[{"id":"r1","skor_rata_rata":5}]`
			case "eq.kp-lama":
				body = `[{"id":"r2","skor_rata_rata":3},{"id":"r3","skor_rata_rata":1,"is_void":true}]`
			case "eq.psi":
				body = `[{"id":"r4","skor_rata_rata":2}]`
			}
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Content-Range", "*/0")
		_, _ = w.Write([]byte(body))
	}))
	defer srv.Close()

	repo := NewSupabaseSurveyRepository(database.NewRestStore(database.NewSupabaseClient(srv.URL, "kunci-uji")))
	recap, err := repo.GetRecap("kp-baru")
	if err != nil {
		t.Fatal(err)
	}
	if len(recap.SkorPerProgram) != 2 || !near(recap.SkorPerProgram["KP"], 4) || !near(recap.SkorPerProgram["PSI"], 2) {
		t.Errorf("skor per program = %+v", recap.SkorPerProgram)
	}
	if len(recap.TrenPeriode) != 2 || !near(recap.TrenPeriode[0].SkorRataRata, 3) || !near(recap.TrenPeriode[1].SkorRataRata, 5) {
		t.Errorf("tren antar periode = %+v", recap.TrenPeriode)
	}
}
