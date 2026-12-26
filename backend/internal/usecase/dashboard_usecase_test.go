package usecase_test

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"sync/atomic"
	"testing"
	"time"

	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestOverviewSamaBersamaanMaupunBerurutan(t *testing.T) {
	src := notifSources()
	weightedSurvey(t, src.Surveys, "beranda-kp", model.ProgramKP)
	for _, status := range []model.TravelStatus{model.TripStatusDiajukan, model.TripStatusPerluRevisi, model.TripStatusDisetujui} {
		if _, err := src.Trips.Create(&model.TravelOrder{Tujuan: "Medan", Keperluan: "Seminar", TanggalBerangkat: "2020-01-01",
			TanggalKembali: "2020-01-02", Status: status, DiajukanOleh: "dosen-1"}); err != nil {
			t.Fatal(err)
		}
	}
	for _, status := range []model.RpsStatus{model.RpsStatusPerluRevisi, model.RpsStatusDisetujui, model.RpsStatusDiajukan} {
		if _, err := src.Rps.Create(&model.RpsSubmission{CourseID: "mk", DosenPenyusunID: "dosen-1", Status: status}); err != nil {
			t.Fatal(err)
		}
	}
	together := src
	together.Concurrent = true
	tasks := 0
	for _, role := range []model.Role{model.RoleKaprodi, model.RoleGKM, model.RoleAdminProdi, model.RoleDosen, model.RoleDosenVerifikator,
		model.RolePengelolaAduan, model.RoleKoordKP, model.RoleMahasiswa, model.RoleKetuaKelas} {
		v := usecase.NotificationViewer{UserID: "dosen-1", Role: role}
		want, got := usecase.NewDashboardUsecase(src).Overview(v), usecase.NewDashboardUsecase(together).Overview(v)
		if !reflect.DeepEqual(want, got) {
			t.Errorf("%s berbeda:\nberurutan %+v\nbersamaan %+v", role, want, got)
		}
		tasks += len(want.Tugas)
	}
	if tasks == 0 {
		t.Fatal("data uji harus menghasilkan tugas")
	}
}

// Lewat REST tiap pembacaan menunggu jaringan, jadi beranda tidak boleh memintanya satu per satu.
func TestOverviewRestMembacaBersamaan(t *testing.T) {
	var running, peak atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		n := running.Add(1)
		defer running.Add(-1)
		for old := peak.Load(); n > old && !peak.CompareAndSwap(old, n); old = peak.Load() {
		}
		time.Sleep(20 * time.Millisecond)
		w.Header().Set("Content-Range", "*/0")
		_, _ = w.Write([]byte("[]"))
	}))
	defer srv.Close()
	store := database.NewRestStore(database.NewSupabaseClient(srv.URL, "kunci-uji"))
	out := usecase.NewDashboardUsecase(usecase.NotificationSources{
		Surveys: repository.NewSupabaseSurveyRepository(store), Publications: repository.NewSupabasePublicationRepository(store),
		Trips: repository.NewSupabaseTripRepository(store), Rka: repository.NewSupabaseRkaRepository(store), Rps: repository.NewSupabaseRpsRepository(store),
		Evaluations: repository.NewSupabaseEvaluationRepository(store), Complaints: repository.NewSupabaseComplaintRepository(store),
		Concurrent: database.ConcurrentReads(store),
	}).Overview(usecase.NotificationViewer{UserID: "a0000000-0000-0000-0000-000000000001", Role: model.RoleKaprodi})
	if peak.Load() < 4 {
		t.Errorf("paling banyak %d permintaan berjalan bersamaan", peak.Load())
	}
	if out.TidakLengkap || len(out.Ringkasan) != 7 {
		t.Fatalf("ringkasan tidak lengkap: %+v", out)
	}
	for _, m := range out.Ringkasan {
		if m.Kunci == "evaluasi" && (m.Nilai != nil || m.Capaian != nil || m.Keterangan != "Belum ada evaluasi") {
			t.Errorf("tanpa evaluasi tidak boleh tertulis 0%%: %+v", m)
		}
	}
	// Satu transaksi PostgreSQL tidak boleh dipakai bersamaan.
	if database.ConcurrentReads(&database.TxStore{}) {
		t.Error("TxStore harus tetap berurutan")
	}
}
