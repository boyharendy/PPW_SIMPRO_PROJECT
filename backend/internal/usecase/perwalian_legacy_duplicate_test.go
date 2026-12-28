package usecase_test

import (
	"errors"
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
	const nim = "2299000001"
	mk := func(kelas, status string) *model.ClassPerwalianReport {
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
	mk("SI-2030-A", "TERKIRIM")
	draft := mk("SI-2030-A", "DRAF")
	mk("SI-2030-B", "TERKIRIM")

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
	other := mk("SI-2030-C", "DRAF")
	move := *other
	move.Kelas = "SI-2030-B"
	if _, err := uc.UpdateClassReport(other.ID, &move, nim); !errors.Is(err, usecase.ErrInvalidState) {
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
	got, err := uc.CreateClassReport(&ok)
	if err != nil {
		t.Fatalf("kelas SI harus diterima, got %v", err)
	}
	if got.Kelas != "SI-2030-A" {
		t.Fatalf("kode kelas harus dirapikan ke SI-2030-A, got %q", got.Kelas)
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
