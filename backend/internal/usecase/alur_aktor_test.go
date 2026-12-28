package usecase_test

import (
	"errors"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// Identitas anggota UKM mengikuti akun mahasiswa, bukan isian form.
func TestUkm_IdentitasAnggotaMengikutiAkun(t *testing.T) {
	dir := repository.NewMemoryMahasiswaDirectory(
		mahasiswa("230201012", "Anisa Putri Maharani", "AKTIF", intPtr(2023)),
		mahasiswa("2399000003", "Tanpa Angkatan", "AKTIF", nil),
		mahasiswa("2011521099", "Dimas Alumni", "LULUS", intPtr(2020)),
	)
	uc := usecase.NewUkmUsecase(repository.NewMemoryUkmRepository(), usecase.AccountSources{Mahasiswa: dir})
	daftar := func(nim, nama string, angkatan int, ownerNIM string) (*model.UkmMembership, error) {
		return uc.CreateMembership(&model.UkmMembership{UkmID: "ukm-1", MahasiswaNIM: nim, MahasiswaNama: nama, Angkatan: angkatan}, ownerNIM, "")
	}

	// Pendaftaran mandiri: isian demo di form diabaikan, identitas dari akun yang login.
	got, err := daftar("220101001", "Muhammad Farel", 2022, "230201012")
	if err != nil {
		t.Fatalf("pendaftaran mandiri harus diterima, got %v", err)
	}
	if got.MahasiswaNIM != "230201012" || got.MahasiswaNama != "Anisa Putri Maharani" || got.Angkatan != 2023 {
		t.Fatalf("identitas harus mengikuti akun, got %q %q %d", got.MahasiswaNIM, got.MahasiswaNama, got.Angkatan)
	}
	// Akun tanpa angkatan: nama dari akun, angkatan dari isian mahasiswa, dan wajib tahun yang wajar.
	_, err = daftar("", "Nama Lain", 0, "2399000003")
	expectErrContains(t, err, "angkatan wajib diisi")
	got, err = daftar("", "Nama Lain", 2024, "2399000003")
	if err != nil || got.MahasiswaNama != "Tanpa Angkatan" || got.Angkatan != 2024 {
		t.Fatalf("akun tanpa angkatan: nama dari akun dan angkatan dari isian, got %v %+v", err, got)
	}
	_, err = daftar("", "Dimas Alumni", 2020, "2011521099")
	expectErrContains(t, err, "sudah tidak aktif (LULUS)")

	// Pendaftaran oleh staf: NIM harus akun mahasiswa dan namanya harus cocok.
	_, err = daftar("2399999999", "Siapa", 2023, "")
	expectErrContains(t, err, "tidak terdaftar sebagai akun mahasiswa")
	_, err = daftar("2399000003", "Nama Lain", 2023, "")
	expectErrContains(t, err, "tercatat: Tanpa Angkatan")
}

// Log pelaksanaan sanksi hanya dari mahasiswa pemilik kasus, bukan dari dosen
// yang kemudian memverifikasinya sendiri.
func TestPelanggaran_LogSanksiHanyaDariMahasiswa(t *testing.T) {
	uc := usecase.NewPelanggaranUsecase(repository.NewMemoryPelanggaranRepository())
	bukti := "data:application/pdf;base64,JVBERi0="
	log := func() *model.SanctionActivityLog {
		return &model.SanctionActivityLog{ViolationID: "vio-1", DurasiJam: 2, Lokasi: "Perpustakaan", BuktiURL: &bukti}
	}
	for name, actor := range map[string]usecase.ViolationActor{
		"verifikator kasus": {Role: model.RoleDosenVerifikator, UserID: repository.MemoryPelanggaranDosenID},
		"dosen wali kasus":  {Role: model.RoleDosenWali, UserID: repository.MemoryPelanggaranDosenID},
		"kaprodi":           {Role: model.RoleKaprodi},
	} {
		if _, err := uc.CreateSanctionLog(log(), "", actor); !errors.Is(err, usecase.ErrAccessDenied) {
			t.Fatalf("%s tidak boleh mengisi log sanksi, got %v", name, err)
		}
	}
	got, err := uc.CreateSanctionLog(log(), "220101088", usecase.ViolationActor{Role: model.RoleMahasiswa})
	if err != nil || got.Status != "MENUNGGU" {
		t.Fatalf("mahasiswa pemilik kasus harus bisa mengirim log, got %v %+v", err, got)
	}
	if _, err := uc.CreateSanctionLog(log(), "2299999999", usecase.ViolationActor{Role: model.RoleMahasiswa}); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("mahasiswa lain tidak boleh mengirim log kasus ini, got %v", err)
	}
}

// Sesi bimbingan hanya untuk kelas binaan Dosen Wali yang sedang ditugaskan.
func TestPerwalian_SesiHanyaUntukKelasBinaan(t *testing.T) {
	repo := repository.NewMemoryPerwalianRepository()
	uc := usecase.NewPerwalianUsecase(repo)
	const waliLama, waliBaru = "77777777-7777-4777-8777-777777777777", "88888888-8888-4888-8888-888888888888"
	laporan := func(semester, wali string) {
		t.Helper()
		id := wali
		if _, err := repo.CreateClassReport(&model.ClassPerwalianReport{
			Kelas: "SI-2031-C", Semester: semester, TahunAkademik: "2031/2032", KetuaKelasNIM: "2399000041",
			Status: "TERKIRIM", DosenWaliID: &id,
		}); err != nil {
			t.Fatal(err)
		}
	}
	sesi := func(kelas, wali string) error {
		var id *string
		if wali != "" {
			id = &wali
		}
		_, err := uc.CreateAdvisorSession(&model.AdvisorSessionNote{Kelas: kelas, TopikBahasan: "Uji", DosenWaliID: id})
		return err
	}

	laporan("GANJIL", waliLama)
	if err := sesi("SI-2031-C", waliLama); err != nil {
		t.Fatalf("Dosen Wali kelas harus bisa mencatat sesi, got %v", err)
	}
	if err := sesi("SI-2031-C", waliBaru); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("dosen wali lain harus ditolak, got %v", err)
	}

	// Laporan semester berikutnya memakai Dosen Wali baru: wali lama tidak lagi berhak.
	time.Sleep(2 * time.Millisecond) // urutan waktu dibuat laporan harus jelas
	laporan("GENAP", waliBaru)
	if err := sesi("SI-2031-C", waliLama); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("Dosen Wali lama harus ditolak setelah diganti, got %v", err)
	}
	if err := sesi("si-2031-c", waliBaru); err != nil {
		t.Fatalf("Dosen Wali baru harus bisa mencatat sesi, got %v", err)
	}

	// Kelas yang belum punya Dosen Wali, dan sesi tanpa identitas dosen, ditolak.
	if err := sesi("SI-2031-D", waliBaru); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("kelas tanpa Dosen Wali harus ditolak, got %v", err)
	}
	if err := sesi("SI-2031-C", ""); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("sesi tanpa identitas Dosen Wali harus ditolak, got %v", err)
	}
}
