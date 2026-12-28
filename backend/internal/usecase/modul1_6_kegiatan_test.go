package usecase_test

import (
	"strings"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// Jam dan tanggal kegiatan yang tidak masuk akal ditolak dengan pesan, bukan diganti diam-diam.
func TestJamKarya_JamDanTanggalHarusMasukAkal(t *testing.T) {
	uc := usecase.NewBeasiswaUsecase(repository.NewMemoryBeasiswaRepository())
	rec, err := uc.CreateRecipient(&model.ScholarshipRecipient{MahasiswaNIM: "2300000051", MahasiswaNama: "Uji", JenisBeasiswa: "KIP", Periode: "P-Uji", KewajibanJam: 40})
	if err != nil {
		t.Fatal(err)
	}
	hariIni, besok := *tanggalDariHariIni(0), *tanggalDariHariIni(1)
	log := func(jam int, tanggal string) *model.WorkLog {
		return &model.WorkLog{PenerimaID: rec.ID, JumlahJam: jam, TanggalKegiatan: tanggal, DeskripsiKegiatan: "Uji"}
	}

	_, err = uc.CreateWorkLog(log(25, hariIni), "")
	expectErrContains(t, err, "paling banyak 24 jam")
	_, err = uc.CreateWorkLog(log(4, besok), "")
	expectErrContains(t, err, "tidak boleh melewati hari ini")
	_, err = uc.CreateWorkLog(log(4, "28/12/2026"), "")
	expectErrContains(t, err, "format YYYY-MM-DD")

	saved, err := uc.CreateWorkLog(log(24, hariIni), "")
	if err != nil {
		t.Fatalf("24 jam pada hari ini harus diterima, got %v", err)
	}
	_, err = uc.UpdateWorkLog(saved.ID, log(30, hariIni), "")
	expectErrContains(t, err, "paling banyak 24 jam")
	_, err = uc.UpdateWorkLog(saved.ID, log(4, besok), "")
	expectErrContains(t, err, "tidak boleh melewati hari ini")
	if _, err := uc.UpdateWorkLog(saved.ID, log(4, *tanggalDariHariIni(-2)), ""); err != nil {
		t.Fatalf("perbaikan log dengan isian wajar harus diterima, got %v", err)
	}
}

func TestSanksi_DurasiDanTanggalHarusMasukAkal(t *testing.T) {
	uc := usecase.NewPelanggaranUsecase(repository.NewMemoryPelanggaranRepository())
	bukti := "data:application/pdf;base64,JVBERi0="
	mhs := usecase.ViolationActor{Role: model.RoleMahasiswa}
	log := func(jam int, tanggal string) *model.SanctionActivityLog {
		return &model.SanctionActivityLog{ViolationID: "vio-1", DurasiJam: jam, Tanggal: tanggal, Lokasi: "Perpustakaan", BuktiURL: &bukti}
	}
	_, err := uc.CreateSanctionLog(log(25, *tanggalDariHariIni(0)), violatorNIMUji, mhs)
	expectErrContains(t, err, "paling banyak 24 jam")
	_, err = uc.CreateSanctionLog(log(2, *tanggalDariHariIni(1)), violatorNIMUji, mhs)
	expectErrContains(t, err, "tidak boleh melewati hari ini")
	got, err := uc.CreateSanctionLog(log(2, *tanggalDariHariIni(0)), violatorNIMUji, mhs)
	if err != nil || got.DurasiJam != 2 {
		t.Fatalf("log sanksi wajar harus diterima apa adanya, got %v %+v", err, got)
	}
}

// violatorNIMUji: pemilik kasus vio-1 di repository memory.
const violatorNIMUji = "220101088"

// Pilihan kelas di form sesi bimbingan memakai aturan yang sama dengan saat sesi disimpan.
func TestPerwalian_KelasBinaanSamaDenganAturanSimpanSesi(t *testing.T) {
	repo := repository.NewMemoryPerwalianRepository()
	uc := usecase.NewPerwalianUsecase(repo)
	const waliLama, waliBaru, waliDraf = "77777777-7777-4777-8777-777777777771", "88888888-8888-4888-8888-888888888882", "99999999-9999-4999-8999-999999999993"
	laporan := func(kelas, semester, status, wali string) {
		t.Helper()
		id := wali
		if _, err := repo.CreateClassReport(&model.ClassPerwalianReport{
			Kelas: kelas, Semester: semester, TahunAkademik: "2032/2033", KetuaKelasNIM: "2399000051", Status: status, DosenWaliID: &id,
		}); err != nil {
			t.Fatal(err)
		}
		time.Sleep(2 * time.Millisecond) // urutan waktu dibuat laporan harus jelas
	}
	binaan := func(wali string) string {
		t.Helper()
		list, err := uc.KelasBinaan(wali)
		if err != nil {
			t.Fatal(err)
		}
		for _, kelas := range list { // setiap pilihan harus benar-benar bisa disimpan
			if _, err := uc.CreateAdvisorSession(&model.AdvisorSessionNote{Kelas: kelas, TopikBahasan: "Uji", DosenWaliID: &wali}); err != nil {
				t.Fatalf("kelas %s ditawarkan ke %s tetapi sesi ditolak: %v", kelas, wali, err)
			}
		}
		return strings.Join(list, ",")
	}

	laporan("SI-2032-B", "GANJIL", "TERKIRIM", waliLama)
	laporan("SI-2032-A", "GANJIL", "TERVERIFIKASI", waliLama)
	if got := binaan(waliLama); got != "SI-2032-A,SI-2032-B" {
		t.Fatalf("kelas binaan wali lama: %q", got)
	}
	// Semester berikutnya SI-2032-A dipegang wali baru: wali lama tidak lagi ditawari kelas itu.
	laporan("SI-2032-A", "GENAP", "TERKIRIM", waliBaru)
	if got := binaan(waliLama); got != "SI-2032-B" {
		t.Fatalf("wali lama setelah diganti: %q", got)
	}
	if got := binaan(waliBaru); got != "SI-2032-A" {
		t.Fatalf("wali baru: %q", got)
	}
	// Laporan terbaru masih DRAF tetap menentukan wali kelas, sama seperti saat sesi disimpan.
	laporan("SI-2032-B", "GENAP", "DRAF", waliDraf)
	if got := binaan(waliDraf); got != "SI-2032-B" {
		t.Fatalf("wali dari laporan draf terbaru: %q", got)
	}
	if got := binaan(waliLama); got != "" {
		t.Fatalf("wali lama tidak lagi punya kelas binaan, got %q", got)
	}
	if got := binaan(""); got != "" {
		t.Fatalf("tanpa identitas dosen tidak ada kelas binaan, got %q", got)
	}
}
