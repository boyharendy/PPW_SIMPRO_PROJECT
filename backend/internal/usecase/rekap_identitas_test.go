package usecase_test

import (
	"errors"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// Rekap partisipasi UKM per angkatan dihitung dari akun mahasiswa aktif dan
// keanggotaan terverifikasi, bukan dari angka contoh.
func TestRekapUkm_PerAngkatanDariDataAsli(t *testing.T) {
	dir := repository.NewMemoryMahasiswaDirectory(
		mahasiswa("12S22001", "Ayu Lestari", "AKTIF", intPtr(2022)),
		mahasiswa("12S22002", "Bima Sakti", "AKTIF", intPtr(2022)),
		mahasiswa("12S23001", "Citra Dewi", "AKTIF", intPtr(2023)),
		mahasiswa("12S22009", "Dodi Alumni", "LULUS", intPtr(2022)),
		mahasiswa("12S24001", "Eka Tanpa Angkatan", "AKTIF", nil),
	)
	uc := usecase.NewUkmUsecase(repository.NewMemoryUkmRepository(), usecase.AccountSources{Mahasiswa: dir})
	ukmLain, err := uc.CreateDirectory(&model.UkmDirectory{KodeUkm: "UKM-UJI", NamaUkm: "UKM Uji"})
	if err != nil {
		t.Fatal(err)
	}
	daftar := func(ukmID, nim string, angkatan int, setujui bool) {
		t.Helper()
		m, err := uc.CreateMembership(&model.UkmMembership{UkmID: ukmID, Angkatan: angkatan, Jabatan: "ANGGOTA"}, nim, "")
		if err != nil {
			t.Fatalf("daftar %s: %v", nim, err)
		}
		if setujui {
			if _, err := uc.VerifyMembership(m.ID, &model.VerifyUkmMembershipRequest{Status: "TERVERIFIKASI"}, ""); err != nil {
				t.Fatalf("verifikasi %s: %v", nim, err)
			}
		}
	}
	daftar("ukm-1", "12S22001", 0, true)
	daftar(ukmLain.ID, "12S22001", 0, true) // ikut dua UKM: tetap dihitung satu mahasiswa
	daftar("ukm-1", "12S23001", 0, false)   // masih menunggu verifikasi
	daftar("ukm-1", "12S24001", 2024, true) // profil tanpa angkatan: memakai angkatan isian

	stats, err := uc.GetParticipationStats()
	if err != nil {
		t.Fatal(err)
	}
	want := []model.UkmParticipationStat{
		{Angkatan: 2022, TotalMahasiswaAngkatan: 2, MahasiswaAktifUkm: 1, PersentaseAktif: 50},
		{Angkatan: 2023, TotalMahasiswaAngkatan: 1, MahasiswaAktifUkm: 0, PersentaseAktif: 0},
		{Angkatan: 2024, TotalMahasiswaAngkatan: 1, MahasiswaAktifUkm: 1, PersentaseAktif: 100},
	}
	if len(stats) != len(want) {
		t.Fatalf("rekap harus %d angkatan, got %d: %+v", len(want), len(stats), stats)
	}
	for i, w := range want {
		s := stats[i]
		if s.Angkatan != w.Angkatan || s.TotalMahasiswaAngkatan != w.TotalMahasiswaAngkatan || s.MahasiswaAktifUkm != w.MahasiswaAktifUkm || s.PersentaseAktif != w.PersentaseAktif {
			t.Fatalf("angkatan ke-%d: want %+v, got %+v", i, w, *s)
		}
	}

	// Tanpa sumber akun rekap kosong, tidak kembali ke angka contoh.
	if kosong, err := usecase.NewUkmUsecase(repository.NewMemoryUkmRepository()).GetParticipationStats(); err != nil || len(kosong) != 0 {
		t.Fatalf("tanpa sumber akun rekap harus kosong, got %v %+v", err, kosong)
	}
}

// Nama & angkatan sertifikat mengikuti akun (termasuk NIM berhuruf), dan rekap
// kepemilikan per angkatan dihitung dari sertifikat terverifikasi.
func TestSertifikat_IdentitasDanRekapDariAkun(t *testing.T) {
	dir := repository.NewMemoryMahasiswaDirectory(
		mahasiswa("12S22001", "Ayu Lestari", "AKTIF", intPtr(2022)),
		mahasiswa("12S22002", "Bima Sakti", "AKTIF", intPtr(2022)),
		mahasiswa("12S26001", "Tanpa Angkatan", "AKTIF", nil),
		mahasiswa("12S20001", "Dimas Alumni", "LULUS", intPtr(2020)),
	)
	uc := usecase.NewSertifikatUsecase(repository.NewMemorySertifikatRepository(), usecase.AccountSources{Mahasiswa: dir})
	bukti := "data:application/pdf;base64,JVBERi0="
	isian := func(nama string, angkatan int, kategori, nomor string) *model.StudentCertificate {
		return &model.StudentCertificate{
			MahasiswaNama: nama, Angkatan: angkatan, Kategori: kategori, JenisSertifikasi: "TOEFL ITP",
			NomorSertifikat: nomor, TanggalTerbit: "2026-01-10", BerkasURL: &bukti,
		}
	}

	ayu, err := uc.CreateCertificate(isian("Nama Lain", 2024, "BAHASA", "N-1"), "12S22001")
	if err != nil {
		t.Fatalf("unggah sertifikat harus diterima, got %v", err)
	}
	if ayu.MahasiswaNama != "Ayu Lestari" || ayu.Angkatan != 2022 || ayu.MahasiswaID == nil || *ayu.MahasiswaID != "akun-12S22001" {
		t.Fatalf("identitas harus mengikuti akun, got %q %d %v", ayu.MahasiswaNama, ayu.Angkatan, ayu.MahasiswaID)
	}
	_, err = uc.CreateCertificate(isian("x", 0, "BAHASA", "N-2"), "12S26001")
	expectErrContains(t, err, "angkatan wajib diisi")
	baru, err := uc.CreateCertificate(isian("x", 2026, "PROFESI_KOMPETENSI", "N-3"), "12S26001")
	if err != nil || baru.MahasiswaNama != "Tanpa Angkatan" || baru.Angkatan != 2026 {
		t.Fatalf("akun tanpa angkatan memakai angkatan isian, got %v %+v", err, baru)
	}
	_, err = uc.CreateCertificate(isian("Dimas Alumni", 2020, "BAHASA", "N-4"), "12S20001")
	expectErrContains(t, err, "sudah tidak aktif (LULUS)")

	// Sertifikat ditolak lalu diperbaiki: identitas tetap dari akun.
	if _, err := uc.VerifyCertificate(ayu.ID, &model.VerifyCertificateRequest{Status: "DITOLAK", AlasanPenolakan: "Berkas buram"}); err != nil {
		t.Fatal(err)
	}
	ayu, err = uc.UpdateCertificate(ayu.ID, isian("Orang Lain", 2021, "BAHASA", "N-1"), "12S22001")
	if err != nil || ayu.MahasiswaNama != "Ayu Lestari" || ayu.Angkatan != 2022 || ayu.Status != "MENUNGGU" {
		t.Fatalf("perbaikan harus diterima dengan identitas akun, got %v %+v", err, ayu)
	}
	for _, id := range []string{ayu.ID, baru.ID} {
		if _, err := uc.VerifyCertificate(id, &model.VerifyCertificateRequest{Status: "TERVERIFIKASI"}); err != nil {
			t.Fatal(err)
		}
	}

	recap, err := uc.GetRecap()
	if err != nil {
		t.Fatal(err)
	}
	want := []model.CertificateBatchStat{
		{Angkatan: 2022, TotalMahasiswa: 2, MahasiswaMemilikiSertifikat: 1, TotalSertifikatTerverifikasi: 1, SertifikatBahasa: 1, PersentaseKepemilikan: 50},
		{Angkatan: 2026, TotalMahasiswa: 1, MahasiswaMemilikiSertifikat: 1, TotalSertifikatTerverifikasi: 1, SertifikatProfesi: 1, PersentaseKepemilikan: 100},
	}
	if len(recap.BatchStats) != len(want) {
		t.Fatalf("rekap harus %d angkatan, got %+v", len(want), recap.BatchStats)
	}
	for i, w := range want {
		s := *recap.BatchStats[i]
		s.UpdatedAt = time.Time{}
		if s != w {
			t.Fatalf("angkatan ke-%d: want %+v, got %+v", i, w, s)
		}
	}
}

// Dosen Wali kelas mengikuti laporan terbaru kelas itu: verifikasi laporan lama
// oleh wali lama tidak memindahkan kelas kembali kepadanya.
func TestPerwalian_WaliTerkiniTidakBerubahKarenaLaporanLama(t *testing.T) {
	repo := repository.NewMemoryPerwalianRepository()
	uc := usecase.NewPerwalianUsecase(repo)
	const waliA, waliB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
	buat := func(semester, wali, nama string) *model.ClassPerwalianReport {
		t.Helper()
		id := wali
		r, err := repo.CreateClassReport(&model.ClassPerwalianReport{
			Kelas: "SI-2025-C", Angkatan: 2025, Semester: semester, TahunAkademik: "2025/2026", KetuaKelasNIM: "2399000051",
			Status: "TERKIRIM", DosenWaliID: &id, DosenWaliNama: nama,
		})
		if err != nil {
			t.Fatal(err)
		}
		time.Sleep(2 * time.Millisecond) // urutan waktu dibuat harus jelas
		return r
	}
	lama := buat("GANJIL", waliA, "Dosen A")
	buat("GENAP", waliB, "Dosen B") // Kaprodi sudah memindahkan kelas ke Dosen B

	// Dosen A memverifikasi laporan semester lalu yang masih tertunda.
	if _, err := uc.VerifyClassReport(lama.ID, "TERVERIFIKASI", "", waliA, "Dosen A"); err != nil {
		t.Fatalf("Dosen A tetap boleh memverifikasi laporan yang ditugaskan kepadanya, got %v", err)
	}

	baru, err := uc.CreateClassReport(&model.ClassPerwalianReport{
		Kelas: "SI-2025-C", KetuaKelasNIM: "2399000051", Semester: "GANJIL", TahunAkademik: "2026/2027", Status: "DRAF",
	})
	if err != nil {
		t.Fatal(err)
	}
	if baru.DosenWaliID == nil || *baru.DosenWaliID != waliB || baru.DosenWaliNama != "Dosen B" {
		t.Fatalf("laporan baru harus mewarisi Dosen B, got %v / %q", baru.DosenWaliID, baru.DosenWaliNama)
	}
	sesi := func(wali string) error {
		id := wali
		_, err := uc.CreateAdvisorSession(&model.AdvisorSessionNote{Kelas: "SI-2025-C", TopikBahasan: "Uji", DosenWaliID: &id})
		return err
	}
	if err := sesi(waliB); err != nil {
		t.Fatalf("Dosen B harus bisa mencatat sesi, got %v", err)
	}
	if err := sesi(waliA); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("Dosen A tidak lagi berhak mencatat sesi, got %v", err)
	}
}
