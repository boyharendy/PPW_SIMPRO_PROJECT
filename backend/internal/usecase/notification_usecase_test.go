package usecase_test

import (
	"encoding/json"
	"errors"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// Pengajuan Admin Prodi dari layar hanya mengubah status versi, bukan status dokumennya.
func TestNotifikasiRkaMengikutiStatusVersi(t *testing.T) {
	src := notifSources()
	uc := usecase.NewNotificationUsecase(src)
	list := func(role model.Role) []*model.Notification {
		return uc.List(usecase.NotificationViewer{UserID: "a", Role: role}).Notifikasi
	}
	flow := func(status string, extra map[string]any) json.RawMessage {
		version := map[string]any{"id": "v1", "nomor_versi": 1, "status": status}
		for k, v := range extra {
			version[k] = v
		}
		raw, _ := json.Marshal(map[string]any{"versions": []any{version}})
		return raw
	}
	doc, err := src.Rka.Create(&model.RkaDocument{TahunAnggaran: "2099", Status: model.BudgetStatusDraf, WorkflowState: flow("DRAF", nil)})
	if err != nil {
		t.Fatal(err)
	}
	if notifOf(list(model.RoleKaprodi), "rka-approve", doc.ID) != nil {
		t.Error("draf belum boleh diberitahukan ke Kaprodi")
	}
	sent := time.Now().UTC().Truncate(time.Second)
	submitted := map[string]any{"diajukan_oleh": "a", "diajukan_at": sent}
	if _, err := src.Rka.Update("2099", &model.RkaDocument{Status: model.BudgetStatusDraf, WorkflowState: flow("DIAJUKAN", submitted)}); err != nil {
		t.Fatal(err)
	}
	n := notifOf(list(model.RoleKaprodi), "rka-approve", doc.ID)
	if n == nil || !n.CreatedAt.Equal(sent) || n.LinkTerkait != "/dashboard/rka/2099" {
		t.Fatalf("Kaprodi harus diberi tahu versi yang diajukan: %+v", n)
	}
	submitted["ditinjau_at"] = time.Now().UTC()
	if _, err := src.Rka.Update("2099", &model.RkaDocument{Status: model.BudgetStatusAktif, WorkflowState: flow("DISETUJUI", submitted)}); err != nil {
		t.Fatal(err)
	}
	if notifOf(list(model.RoleKaprodi), "rka-approve", doc.ID) != nil {
		t.Error("notifikasi harus hilang setelah RKA disahkan")
	}
	if notifOf(list(model.RoleAdminProdi), "rka-approved", "v1") == nil {
		t.Error("Admin Prodi harus tahu RKA yang diajukannya disahkan")
	}
}

func TestNotifikasiHasilUntukDosen(t *testing.T) {
	src := notifSources()
	uc := usecase.NewNotificationUsecase(src)
	now, old := time.Now(), time.Now().AddDate(0, 0, -30)
	add := func(at *time.Time) string {
		s, err := src.Rps.Create(&model.RpsSubmission{CourseID: "mk", DosenPenyusunID: "dosen-1", Status: model.RpsStatusDisahkan})
		if err != nil {
			t.Fatal(err)
		}
		s.DisahkanAt = at
		return s.ID
	}
	fresh, stale := add(&now), add(&old)
	mine := uc.List(usecase.NotificationViewer{UserID: "dosen-1", Role: model.RoleDosen}).Notifikasi
	if notifOf(mine, "rps-ratified", fresh) == nil || notifOf(mine, "rps-ratified", stale) != nil {
		t.Error("hanya pengesahan dua minggu terakhir yang menjadi berita")
	}
	other := uc.List(usecase.NotificationViewer{UserID: "dosen-2", Role: model.RoleDosen}).Notifikasi
	if notifOf(other, "rps-ratified", fresh) != nil {
		t.Error("dosen lain tidak boleh menerima hasil ini")
	}
	for _, task := range usecase.NewDashboardUsecase(src).Overview(usecase.NotificationViewer{UserID: "dosen-1", Role: model.RoleDosen}).Tugas {
		if task.Tipe == "INFO" {
			t.Errorf("hasil keputusan bukan tugas di beranda: %+v", task)
		}
	}
}

type brokenTrips struct{ repository.TripRepository }

func (brokenTrips) FindAll(string, string, int, int) ([]*model.TravelOrder, int, error) {
	return nil, 0, errors.New("tidak terhubung")
}

func TestNotifikasiMenandaiSumberYangGagal(t *testing.T) {
	src := notifSources()
	viewer := usecase.NotificationViewer{UserID: "a", Role: model.RoleKaprodi}
	if usecase.NewNotificationUsecase(src).List(viewer).TidakLengkap {
		t.Error("semua sumber terbaca, daftar harus lengkap")
	}
	src.Trips = brokenTrips{src.Trips}
	if !usecase.NewNotificationUsecase(src).List(viewer).TidakLengkap {
		t.Error("kegagalan membaca harus diberitahukan, bukan tampil sebagai lonceng kosong")
	}
}
