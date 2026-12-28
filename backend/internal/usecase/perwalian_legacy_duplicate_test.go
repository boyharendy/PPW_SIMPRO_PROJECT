package usecase_test

import (
	"errors"
	"strings"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// Data lama di Supabase berisi beberapa laporan untuk kelas & semester yang sama
// (dibuat sebelum aturan satu laporan per semester). Laporan draf di antaranya
// harus tetap bisa diperbaiki dan dikirim oleh Ketua Kelas.
func TestPerwalian_LegacyDuplicateDraftStaysEditable(t *testing.T) {
	repo := repository.NewMemoryPerwalianRepository()
	uc := usecase.NewPerwalianUsecase(repo)
	// Tiap kelas punya Ketua Kelas sendiri; ketua hanya melapor untuk kelasnya.
	const nim = "2299000001"
	mk := func(kelas, status, nim string) *model.ClassPerwalianReport {
		r, err := repo.CreateClassReport(&model.ClassPerwalianReport{
			Kelas: kelas, Angkatan: 2024, Semester: "GANJIL", TahunAkademik: "2030/2031",
			KetuaKelasNIM: nim, KetuaKelasNama: "Ketua Uji", Status: status,
		})
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	// Langsung lewat repository, meniru data lama yang lolos sebelum aturan ada.
	mk("SI-2030-A", "TERKIRIM", nim)
	draft := mk("SI-2030-A", "DRAF", nim)
	mk("SI-2030-B", "TERKIRIM", "2299000011")

	// Usecase tetap menolak laporan baru yang ganda.
	if _, err := uc.CreateClassReport(&model.ClassPerwalianReport{
		Kelas: "SI-2030-A", Semester: "GANJIL", TahunAkademik: "2030/2031", KetuaKelasNIM: nim,
	}); !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("laporan baru yang ganda harus ditolak, got %v", err)
	}

	update := *draft
	update.KondisiUmum = "Diperbarui"
	update.Status = "TERKIRIM"
	got, err := uc.UpdateClassReport(draft.ID, &update, nim)
	if err != nil {
		t.Fatalf("draf lama yang ganda harus tetap bisa dikirim, got %v", err)
	}
	if got.Status != "TERKIRIM" {
		t.Fatalf("status expected TERKIRIM, got %s", got.Status)
	}

	// Pindah ke nama kelas yang sudah punya laporan semester itu tetap ditolak.
	// Ketua SI-2030-C (belum punya laporan lain) memindahkan drafnya ke SI-2030-B.
	const nimC = "2299000021"
	other := mk("SI-2030-C", "DRAF", nimC)
	move := *other
	move.Kelas = "SI-2030-B"
	if _, err := uc.UpdateClassReport(other.ID, &move, nimC); !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("ganti kelas ke slot yang sudah terisi harus ditolak, got %v", err)
	}
}

// SIMPRO khusus Prodi Sistem Informasi: kelas di luar SI (misalnya IF) ditolak.
func TestPerwalian_KelasHanyaProdiSI(t *testing.T) {
	repo := repository.NewMemoryPerwalianRepository()
	uc := usecase.NewPerwalianUsecase(repo)
	const nim = "2299000002"
	base := model.ClassPerwalianReport{Semester: "GENAP", TahunAkademik: "2030/2031", KetuaKelasNIM: nim}

	for _, kelas := range []string{"IF-2022-A", "TI-2024-A", "SI2024A", "SI-24-A"} {
		r := base
		r.Kelas = kelas
		if _, err := uc.CreateClassReport(&r); err == nil {
			t.Fatalf("kelas %s seharusnya ditolak", kelas)
		}
		if _, err := uc.CreateAdvisorSession(&model.AdvisorSessionNote{Kelas: kelas, TopikBahasan: "Uji"}); err == nil {
			t.Fatalf("sesi kelas %s seharusnya ditolak", kelas)
		}
	}

	ok := base
	ok.Kelas = " si-2030-a "
	ok.Angkatan = 2025 // angkatan dari client yang tidak cocok harus diabaikan
	got, err := uc.CreateClassReport(&ok)
	if err != nil {
		t.Fatalf("kelas SI harus diterima, got %v", err)
	}
	if got.Kelas != "SI-2030-A" {
		t.Fatalf("kode kelas harus dirapikan ke SI-2030-A, got %q", got.Kelas)
	}
	if got.Angkatan != 2030 {
		t.Fatalf("angkatan harus mengikuti kode kelas (2030), got %d", got.Angkatan)
	}
	// Sesi hanya untuk kelas binaan: SI-2031-B ditugaskan kepada Dosen Wali uji.
	waliID := "66666666-6666-4666-8666-666666666666"
	if _, err := repo.CreateClassReport(&model.ClassPerwalianReport{
		Kelas: "SI-2031-B", Semester: "GENAP", TahunAkademik: "2030/2031", KetuaKelasNIM: "2399000031",
		Status: "TERKIRIM", DosenWaliID: &waliID,
	}); err != nil {
		t.Fatal(err)
	}
	sess, err := uc.CreateAdvisorSession(&model.AdvisorSessionNote{Kelas: " si-2031-b ", Angkatan: 2020, TopikBahasan: "Uji", DosenWaliID: &waliID})
	if err != nil || sess.Angkatan != 2031 {
		t.Fatalf("angkatan sesi harus mengikuti kode kelas (2031), got %v / %v", sess, err)
	}

	draft, err := repo.CreateClassReport(&model.ClassPerwalianReport{Kelas: "SI-2030-B", Semester: "GENAP", TahunAkademik: "2030/2031", KetuaKelasNIM: nim, Status: "DRAF"})
	if err != nil {
		t.Fatal(err)
	}
	move := *draft
	move.Kelas = "IF-2030-B"
	if _, err := uc.UpdateClassReport(draft.ID, &move, nim); err == nil {
		t.Fatal("mengganti kelas menjadi IF seharusnya ditolak")
	}
}

// raceRepo meniru indeks unik Supabase yang menolak laporan ganda yang lolos
// pengecekan karena dikirim bersamaan.
type raceRepo struct{ repository.PerwalianRepository }

func (raceRepo) CreateClassReport(*model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	return nil, errors.New(`supabase insert error (status 409): {"code":"23505","message":"duplicate key value violates unique constraint \"laporan_perwalian_kelas_satu_per_semester\""}`)
}

func TestPerwalian_IndeksUnikDatabaseJadiPesanJelas(t *testing.T) {
	uc := usecase.NewPerwalianUsecase(raceRepo{repository.NewMemoryPerwalianRepository()})
	_, err := uc.CreateClassReport(&model.ClassPerwalianReport{Kelas: "SI-2032-A", Semester: "GANJIL", TahunAkademik: "2032/2033", KetuaKelasNIM: "2299000003"})
	if !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("penolakan indeks unik harus menjadi ErrInvalidState (409), got %v", err)
	}
	if strings.Contains(err.Error(), "23505") || !strings.Contains(err.Error(), "SI-2032-A") {
		t.Fatalf("pesan harus jelas tanpa kode database, got %q", err.Error())
	}
}
