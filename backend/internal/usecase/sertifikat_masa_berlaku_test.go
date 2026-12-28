package usecase_test

import (
	"errors"
	"sort"
	"strings"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// tanggalDariHariIni: tanggal (WIB) n hari dari hari ini dalam format YYYY-MM-DD.
func tanggalDariHariIni(n int) *string {
	s := time.Now().In(model.WIB).AddDate(0, 0, n).Format("2006-01-02")
	return &s
}

func simpanSertifikatUji(t *testing.T, repo repository.SertifikatRepository, id, status string, exp *string) {
	t.Helper()
	if _, err := repo.Create(&model.StudentCertificate{
		ID: id, MahasiswaNIM: "NIM-UJI", JenisSertifikasi: "Sertifikat " + id, NomorSertifikat: "NO-" + id,
		TanggalTerbit: "2024-01-01", TanggalKedaluwarsa: exp, IsSeumurHidup: exp == nil, Status: status,
	}); err != nil {
		t.Fatal(err)
	}
}

// Status masa berlaku dihitung server dari tanggal kedaluwarsa setiap kali dibaca,
// jadi sertifikat yang sudah lewat tidak lagi tampil "Masih Aktif".
func TestSertifikat_MasaBerlakuDihitungDariTanggalKedaluwarsa(t *testing.T) {
	repo := repository.NewMemorySertifikatRepository()
	for _, c := range []struct {
		id, status string
		exp        *string
	}{
		{"lewat", "TERVERIFIKASI", tanggalDariHariIni(-1)},
		{"hari-terakhir", "TERVERIFIKASI", tanggalDariHariIni(0)},
		{"sisa-30-hari", "TERVERIFIKASI", tanggalDariHariIni(30)},
		{"sisa-31-hari", "TERVERIFIKASI", tanggalDariHariIni(31)},
		{"seumur-hidup", "TERVERIFIKASI", nil},
		{"menunggu-lewat", "MENUNGGU", tanggalDariHariIni(-5)},
	} {
		simpanSertifikatUji(t, repo, c.id, c.status, c.exp)
	}
	uc := usecase.NewSertifikatUsecase(repo)
	list, err := uc.GetCertificates("", "", "NIM-UJI")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string][2]bool{ // {kedaluwarsa, segera kedaluwarsa}
		"lewat": {true, false}, "hari-terakhir": {false, true}, "sisa-30-hari": {false, true},
		"sisa-31-hari": {false, false}, "seumur-hidup": {false, false}, "menunggu-lewat": {true, false},
	}
	if len(list) != len(want) {
		t.Fatalf("expected %d sertifikat, got %d", len(want), len(list))
	}
	for _, c := range list {
		if got := [2]bool{c.IsKedaluwarsa, c.IsSegeraKedaluwarsa}; got != want[c.ID] {
			t.Errorf("%s: expected kedaluwarsa/segera %v, got %v", c.ID, want[c.ID], got)
		}
	}

	// Rekap memantau sertifikat sah saja: yang masih menunggu verifikasi tidak dihitung.
	recap, err := uc.GetRecap()
	if err != nil {
		t.Fatal(err)
	}
	if recap.SudahKedaluwarsa != 1 || recap.SegeraKedaluwarsa != 2 {
		t.Fatalf("rekap kedaluwarsa expected 1 sudah / 2 segera, got %d / %d", recap.SudahKedaluwarsa, recap.SegeraKedaluwarsa)
	}
}

// Tombol "Kirim Notifikasi" benar-benar mencatat pengingat, hanya untuk sertifikat
// terverifikasi yang segera atau sudah kedaluwarsa, dan hanya sekali.
func TestSertifikat_PengingatKedaluwarsa(t *testing.T) {
	repo := repository.NewMemorySertifikatRepository()
	simpanSertifikatUji(t, repo, "segera", "TERVERIFIKASI", tanggalDariHariIni(10))
	simpanSertifikatUji(t, repo, "masih-lama", "TERVERIFIKASI", tanggalDariHariIni(90))
	simpanSertifikatUji(t, repo, "seumur-hidup", "TERVERIFIKASI", nil)
	simpanSertifikatUji(t, repo, "menunggu", "MENUNGGU", tanggalDariHariIni(10))
	uc := usecase.NewSertifikatUsecase(repo)

	for _, id := range []string{"masih-lama", "seumur-hidup", "menunggu"} {
		if _, err := uc.KirimPengingatKedaluwarsa(id); !errors.Is(err, usecase.ErrInvalidState) {
			t.Fatalf("%s: pengingat harus ditolak (409), got %v", id, err)
		}
	}
	if _, err := uc.KirimPengingatKedaluwarsa("tidak-ada"); !errors.Is(err, usecase.ErrNotFound) {
		t.Fatalf("sertifikat yang tidak ada harus 404, got %v", err)
	}
	got, err := uc.KirimPengingatKedaluwarsa("segera")
	if err != nil {
		t.Fatalf("pengingat sertifikat yang segera kedaluwarsa harus berhasil, got %v", err)
	}
	if !got.NotifikasiKedaluwarsaTerkirim || got.TanggalNotifikasiKedaluwarsa == nil || !got.IsSegeraKedaluwarsa {
		t.Fatalf("pengingat harus tercatat beserta status masa berlakunya, got %+v", got)
	}
	if _, err := uc.KirimPengingatKedaluwarsa("segera"); !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("pengingat kedua harus ditolak, got %v", err)
	}
}

type fixedCertificates struct {
	repository.SertifikatRepository
	list []*model.StudentCertificate
}

func (r fixedCertificates) FindAll(string, string, string) ([]*model.StudentCertificate, error) {
	return r.list, nil
}

// pengingatSertifikatDiBeranda mengembalikan tugas "certificate-expiry" di beranda mahasiswa.
func pengingatSertifikatDiBeranda(certs []*model.StudentCertificate) map[string]model.DashboardTask {
	src := usecase.StudentAffairsSources{
		Beasiswa: repository.NewMemoryBeasiswaRepository(), Pelanggaran: repository.NewMemoryPelanggaranRepository(),
		Ukm: repository.NewMemoryUkmRepository(), Sertifikat: fixedCertificates{list: certs},
	}
	out := map[string]model.DashboardTask{}
	for _, task := range usecase.NewStudentAffairsDashboard(src).Overview(usecase.StudentAffairsViewer{Role: model.RoleMahasiswa, NIM: "NIM-UJI"}).Tugas {
		if id, ok := strings.CutPrefix(task.ID, "certificate-expiry:"); ok {
			out[id] = task
		}
	}
	return out
}

func TestBerandaMahasiswaMengingatkanMasaBerlakuSertifikat(t *testing.T) {
	diingatkan := time.Now().Add(-time.Hour)
	cert := func(id, status, jenis, terbit string, exp *string) *model.StudentCertificate {
		return &model.StudentCertificate{ID: id, Status: status, JenisSertifikasi: jenis, TanggalTerbit: terbit, TanggalKedaluwarsa: exp}
	}
	lamaDiingatkan := cert("lama-diingatkan", "TERVERIFIKASI", "CCNA", "2022-01-01", tanggalDariHariIni(-60))
	lamaDiingatkan.NotifikasiKedaluwarsaTerkirim, lamaDiingatkan.TanggalNotifikasiKedaluwarsa = true, &diingatkan
	got := pengingatSertifikatDiBeranda([]*model.StudentCertificate{
		cert("segera", "TERVERIFIKASI", "TOEIC", "2024-01-01", tanggalDariHariIni(10)),
		cert("lewat", "TERVERIFIKASI", "IELTS", "2023-01-01", tanggalDariHariIni(-3)),
		cert("lama", "TERVERIFIKASI", "AWS", "2022-01-01", tanggalDariHariIni(-60)), // lewat 30 hari: tidak lagi diingatkan
		lamaDiingatkan, // ... kecuali prodi baru saja mengirim pengingat
		cert("masih-lama", "TERVERIFIKASI", "Oracle", "2024-01-01", tanggalDariHariIni(90)),
		cert("menunggu", "MENUNGGU", "Cisco", "2024-01-01", tanggalDariHariIni(5)),
		// TOEFL lama sudah diganti sertifikat baru yang sedang diverifikasi.
		cert("diganti", "TERVERIFIKASI", "TOEFL", "2022-01-01", tanggalDariHariIni(5)),
		cert("pengganti", "MENUNGGU", "toefl", "2026-01-01", tanggalDariHariIni(700)),
	})
	ids := make([]string, 0, len(got))
	for id := range got {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	if strings.Join(ids, ",") != "lama-diingatkan,lewat,segera" {
		t.Fatalf("pengingat masa berlaku di beranda: %v", ids)
	}
	if got["segera"].Tipe != "TINDAKAN" || got["lewat"].Tipe != "PERINGATAN" {
		t.Fatalf("tipe pengingat: segera=%s lewat=%s", got["segera"].Tipe, got["lewat"].Tipe)
	}
	if p := got["lama-diingatkan"]; !strings.HasPrefix(p.Pesan, "Prodi mengingatkan: ") || !p.Sejak.Equal(diingatkan) {
		t.Fatalf("pengingat dari prodi harus tampil sebagai pesan baru, got %+v", p)
	}
}
