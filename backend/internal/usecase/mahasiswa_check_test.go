package usecase_test

import (
	"errors"
	"strings"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func intPtr(v int) *int { return &v }

func mahasiswa(nim, nama, status string, angkatan *int) repository.MahasiswaProfile {
	return repository.MahasiswaProfile{
		ID: "akun-" + nim, NIM: nim, Nama: nama,
		Angkatan: angkatan, StatusAkademik: status, IsActive: true, IsMahasiswa: true,
	}
}

// errDirectory meniru gangguan baca tabel profiles.
type errDirectory struct{}

func (errDirectory) FindByNIM(string) (*repository.MahasiswaProfile, error) {
	return nil, errors.New("koneksi terputus")
}

func (errDirectory) ListMahasiswa() ([]*repository.MahasiswaProfile, error) {
	return nil, errors.New("koneksi terputus")
}

func expectErrContains(t *testing.T, err error, want string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), want) {
		t.Fatalf("expected error containing %q, got %v", want, err)
	}
}

// Celah 1: hapus permanen tidak boleh mengenai mahasiswa yang masih aktif atau cuti.
func TestRetensi_HapusPermanenHanyaMahasiswaNonAktif(t *testing.T) {
	const nim = "220101088" // pemilik vio-1 di repositori memori
	purge := func(dir repository.MahasiswaDirectory, nim string) (repository.PelanggaranRepository, error) {
		repo := repository.NewMemoryPelanggaranRepository()
		uc := usecase.NewPelanggaranUsecase(repo, usecase.AccountSources{Mahasiswa: dir})
		_, err := uc.PurgeInactiveStudent(&model.RetentionPurgeRequest{MahasiswaNIM: nim, AlasanStatus: "LULUS", Operator: "Kaprodi"})
		return repo, err
	}
	remaining := func(repo repository.PelanggaranRepository) int {
		list, err := repo.FindAllViolations(nim, "")
		if err != nil {
			t.Fatal(err)
		}
		return len(list)
	}

	for _, status := range []string{"AKTIF", "CUTI", ""} {
		repo, err := purge(repository.NewMemoryMahasiswaDirectory(mahasiswa(nim, "Budi Darmawan", status, nil)), nim)
		if !errors.Is(err, usecase.ErrInvalidState) {
			t.Fatalf("status %q: purge mahasiswa aktif harus ditolak 409, got %v", status, err)
		}
		if remaining(repo) == 0 {
			t.Fatalf("status %q: data pelanggaran tidak boleh terhapus", status)
		}
	}

	// Gagal membaca profil: tolak (fail-closed), data tetap ada.
	repo, err := purge(errDirectory{}, nim)
	expectErrContains(t, err, "gagal memeriksa status mahasiswa")
	if remaining(repo) == 0 {
		t.Fatal("data pelanggaran tidak boleh terhapus saat profil gagal dibaca")
	}

	// NIM tanpa data pelanggaran (misalnya salah ketik): tolak 404, tanpa log palsu.
	if _, err := purge(repository.NewMemoryMahasiswaDirectory(), "2299000099"); !errors.Is(err, usecase.ErrNotFound) {
		t.Fatalf("purge NIM tanpa data harus 404, got %v", err)
	}

	lulus := mahasiswa(nim, "Budi Darmawan", "LULUS", nil)
	nonaktif := mahasiswa(nim, "Budi Darmawan", "AKTIF", nil)
	nonaktif.IsActive = false
	for name, dir := range map[string]repository.MahasiswaDirectory{
		"lulus":           repository.NewMemoryMahasiswaDirectory(lulus),
		"akun nonaktif":   repository.NewMemoryMahasiswaDirectory(nonaktif),
		"tidak terdaftar": repository.NewMemoryMahasiswaDirectory(),
		"tanpa direktori": nil,
	} {
		repo, err := purge(dir, nim)
		if err != nil {
			t.Fatalf("%s: purge harus berhasil, got %v", name, err)
		}
		if remaining(repo) != 0 {
			t.Fatalf("%s: data pelanggaran harus terhapus", name)
		}
	}
}

// Celah 2: Ketua Kelas hanya melapor untuk kelasnya sendiri.
func TestPerwalian_KetuaKelasHanyaUntukKelasSendiri(t *testing.T) {
	dir := repository.NewMemoryMahasiswaDirectory(
		mahasiswa("230201012", "Anisa Putri Maharani", "AKTIF", intPtr(2023)), // ketua pw-2 (SI-2023-B)
		mahasiswa("2399000001", "Ketua Baru", "AKTIF", intPtr(2023)),
		mahasiswa("2399000002", "Ketua Tanpa Angkatan", "AKTIF", nil),
	)
	uc := usecase.NewPerwalianUsecase(repository.NewMemoryPerwalianRepository(), usecase.AccountSources{Mahasiswa: dir})
	create := func(nim, kelas string) (*model.ClassPerwalianReport, error) {
		return uc.CreateClassReport(&model.ClassPerwalianReport{
			Kelas: kelas, Semester: "GENAP", TahunAkademik: "2024/2025", KetuaKelasNIM: nim, Status: "DRAF",
		})
	}

	// Ketua SI-2023-B tidak bisa mengisi slot kelas lain.
	_, err := create("230201012", "SI-2023-A")
	expectErrContains(t, err, "Ketua Kelas SI-2023-B")
	if _, err := create("230201012", "SI-2023-B"); err != nil {
		t.Fatalf("laporan untuk kelas sendiri harus diterima, got %v", err)
	}

	// Laporan pertama: angkatan kelas harus sesuai profil.
	_, err = create("2399000001", "SI-2024-A")
	expectErrContains(t, err, "bukan kelas angkatan Anda (2023)")
	first, err := create("2399000001", "SI-2023-C")
	if err != nil {
		t.Fatalf("laporan pertama angkatan yang sesuai harus diterima, got %v", err)
	}
	// Mengganti kelas laporan satu-satunya tetap dicek angkatannya, dan boleh ke kelas angkatan sendiri.
	move := *first
	move.Kelas = "SI-2025-C"
	_, err = uc.UpdateClassReport(first.ID, &move, "2399000001")
	expectErrContains(t, err, "bukan kelas angkatan Anda")
	move.Kelas = "SI-2023-D"
	if _, err := uc.UpdateClassReport(first.ID, &move, "2399000001"); err != nil {
		t.Fatalf("memperbaiki kelas laporan pertama ke kelas angkatan sendiri harus diterima, got %v", err)
	}

	// Angkatan profil belum diisi: hanya format kelas yang dicek.
	if _, err := create("2399000002", "SI-2025-A"); err != nil {
		t.Fatalf("profil tanpa angkatan harus diterima, got %v", err)
	}
}

// Celah 3: kasus pelanggaran hanya untuk akun mahasiswa yang benar.
func TestPelanggaran_NIMHarusAkunMahasiswaYangBenar(t *testing.T) {
	dosen := mahasiswa("198911052018021004", "Ir. Hendra Wijaya, M.Sc.", "AKTIF", nil)
	dosen.IsMahasiswa = false
	dir := repository.NewMemoryMahasiswaDirectory(
		mahasiswa("220101088", "Budi Darmawan", "AKTIF", intPtr(2022)),
		mahasiswa("2211521010", "Rian Pratama", "CUTI", intPtr(2022)),
		mahasiswa("2011521099", "Dimas Alumni", "LULUS", intPtr(2020)),
		dosen,
	)
	uc := usecase.NewPelanggaranUsecase(repository.NewMemoryPelanggaranRepository(), usecase.AccountSources{Mahasiswa: dir})
	create := func(nim, nama string) (*model.StudentViolation, error) {
		return uc.CreateViolation(&model.StudentViolation{
			MahasiswaNIM: nim, MahasiswaNama: nama, Angkatan: 2030, StatusMahasiswa: "LULUS",
			JudulKasus: "Uji", DasarKeputusan: "BA-01", TotalJamSanksi: 4,
		})
	}

	_, err := create("2201010999", "Budi Darmawan")
	expectErrContains(t, err, "tidak terdaftar sebagai akun mahasiswa")
	_, err = create("198911052018021004", "Ir. Hendra Wijaya, M.Sc.")
	expectErrContains(t, err, "tidak terdaftar sebagai akun mahasiswa")
	// NIM salah ketik yang kebetulan milik mahasiswa lain: nama tidak cocok, ditolak.
	_, err = create("220101088", "Sinta Dewi")
	expectErrContains(t, err, "tercatat: Budi Darmawan")
	_, err = create("2011521099", "Dimas Alumni")
	expectErrContains(t, err, "sudah tidak aktif (LULUS)")

	got, err := create("220101088", "  budi   DARMAWAN ")
	if err != nil {
		t.Fatalf("NIM dan nama yang cocok harus diterima, got %v", err)
	}
	if got.MahasiswaNama != "Budi Darmawan" || got.Angkatan != 2022 || got.StatusMahasiswa != "AKTIF" {
		t.Fatalf("nama, angkatan, dan status harus mengikuti akun, got %q %d %q", got.MahasiswaNama, got.Angkatan, got.StatusMahasiswa)
	}
	cuti, err := create("2211521010", "Rian Pratama")
	if err != nil || cuti.StatusMahasiswa != "CUTI" {
		t.Fatalf("mahasiswa cuti tetap bisa dicatat dengan status CUTI, got %v %+v", err, cuti)
	}
}

// Celah 3: penerima beasiswa hanya untuk akun mahasiswa yang benar, dan tertaut ke akunnya.
func TestBeasiswa_PenerimaHarusAkunMahasiswaYangBenar(t *testing.T) {
	anisa := mahasiswa("230201012", "Anisa Putri Maharani", "AKTIF", intPtr(2023))
	dir := repository.NewMemoryMahasiswaDirectory(anisa, mahasiswa("2011521099", "Dimas Alumni", "DIKELUARKAN", nil))
	uc := usecase.NewBeasiswaUsecase(repository.NewMemoryBeasiswaRepository(), usecase.AccountSources{Mahasiswa: dir})
	create := func(nim, nama string) (*model.ScholarshipRecipient, error) {
		return uc.CreateRecipient(&model.ScholarshipRecipient{
			MahasiswaNIM: nim, MahasiswaNama: nama, Angkatan: 2030,
			JenisBeasiswa: "KIP-K", Periode: "2026/2027", KewajibanJam: 20,
		})
	}

	_, err := create("2302010120", "Anisa Putri Maharani")
	expectErrContains(t, err, "tidak terdaftar sebagai akun mahasiswa")
	_, err = create("230201012", "Anisa Putri")
	expectErrContains(t, err, "tercatat: Anisa Putri Maharani")
	_, err = create("2011521099", "Dimas Alumni")
	expectErrContains(t, err, "sudah tidak aktif (DIKELUARKAN)")

	got, err := create("230201012", "anisa putri maharani")
	if err != nil {
		t.Fatalf("NIM dan nama yang cocok harus diterima, got %v", err)
	}
	if got.MahasiswaNama != anisa.Nama || got.Angkatan != 2023 || got.MahasiswaID == nil || *got.MahasiswaID != anisa.ID {
		t.Fatalf("nama, angkatan, dan akun harus mengikuti profil, got %q %d %v", got.MahasiswaNama, got.Angkatan, got.MahasiswaID)
	}
}
