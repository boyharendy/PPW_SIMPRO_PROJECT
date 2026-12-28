package main

import (
	"simpro-backend/internal/config"
	"simpro-backend/internal/database"
	delivery "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// studentAffairs berisi repositori fitur kemahasiswaan: perwalian, beasiswa, pelanggaran,
// UKM, himpunan, dan sertifikat.
//
// Tabel fitur ini hanya terbuka untuk service_role (migrasi 20261226_lock_modul1_6_direct_access.sql),
// sehingga aksesnya selalu lewat REST API Supabase dan pembatasan per peran serta per NIM
// diperiksa di router dan handler, bukan di transaksi RLS per permintaan seperti fitur lain.
type studentAffairs struct {
	perwalian   repository.PerwalianRepository
	beasiswa    repository.BeasiswaRepository
	pelanggaran repository.PelanggaranRepository
	ukm         repository.UkmRepository
	himpunan    repository.HimpunanRepository
	sertifikat  repository.SertifikatRepository
	students    repository.StudentDirectory
	// dosen membaca peran akun (user_roles) untuk penunjukan Dosen Wali,
	// Dosen Verifikator, dan Dosen Pembina.
	dosen repository.DosenRoleDirectory
	// mahasiswa membaca profil pemilik NIM untuk pencatatan kasus, penerima
	// beasiswa, keanggotaan UKM, sertifikat, kelas Ketua Kelas, hapus permanen data
	// retensi, serta jumlah mahasiswa per angkatan di rekap UKM & sertifikat.
	mahasiswa repository.MahasiswaDirectory
}

// users adalah repositori akun yang sama dengan Pengaturan Peran; di mode memori
// dipakai langsung agar perubahan peran persona ikut berlaku.
func newStudentAffairs(cfg *config.Config, users repository.UserRepository) studentAffairs {
	if cfg.Local() && !cfg.LocalSupabase() {
		return studentAffairs{
			perwalian:   repository.NewMemoryPerwalianRepository(),
			beasiswa:    repository.NewMemoryBeasiswaRepository(),
			pelanggaran: repository.NewMemoryPelanggaranRepository(),
			ukm:         repository.NewMemoryUkmRepository(),
			himpunan:    repository.NewMemoryHimpunanRepository(),
			sertifikat:  repository.NewMemorySertifikatRepository(),
			// Persona mahasiswa lokal memakai NIM pemilik data contoh di repositori memori.
			students: repository.NewMemoryStudentDirectory(map[string]string{
				"a0000000-0000-0000-0000-000000000005": "2211521010",
			}),
			dosen:     repository.NewUserRepositoryRoleDirectory(users),
			mahasiswa: repository.NewMemoryMahasiswaDirectory(repository.MemoryMahasiswaSeed()...),
		}
	}
	client := database.NewSupabaseClient(cfg.SupabaseURL, cfg.SupabaseServiceKey)
	return studentAffairs{
		perwalian:   repository.NewSupabasePerwalianRepository(client),
		beasiswa:    repository.NewSupabaseBeasiswaRepository(client),
		pelanggaran: repository.NewSupabasePelanggaranRepository(client),
		ukm:         repository.NewSupabaseUkmRepository(client),
		himpunan:    repository.NewSupabaseHimpunanRepository(client),
		sertifikat:  repository.NewSupabaseSertifikatRepository(client),
		students:    repository.NewSupabaseStudentDirectory(client),
		dosen:       repository.NewSupabaseDosenRoleDirectory(client),
		mahasiswa:   repository.NewSupabaseMahasiswaDirectory(client),
	}
}

func (s studentAffairs) register(params *delivery.RouterParams) {
	akun := usecase.AccountSources{Dosen: s.dosen, Mahasiswa: s.mahasiswa}
	perwalianHandler := handler.NewPerwalianHandler(usecase.NewPerwalianUsecase(s.perwalian, akun))
	beasiswaHandler := handler.NewBeasiswaHandler(usecase.NewBeasiswaUsecase(s.beasiswa, akun))
	if names, ok := s.students.(repository.UserNameDirectory); ok {
		perwalianHandler.WithNameLookup(names.FindNamaByUserID)
		beasiswaHandler.WithNameLookup(names.FindNamaByUserID)
	}
	params.PerwalianHandler = perwalianHandler
	params.BeasiswaHandler = beasiswaHandler
	params.PelanggaranHandler = handler.NewPelanggaranHandler(usecase.NewPelanggaranUsecase(s.pelanggaran, akun))
	params.UkmHandler = handler.NewUkmHandler(usecase.NewUkmUsecase(s.ukm, akun))
	params.HimpunanHandler = handler.NewHimpunanHandler(usecase.NewHimpunanUsecase(s.himpunan))
	params.SertifikatHandler = handler.NewSertifikatHandler(usecase.NewSertifikatUsecase(s.sertifikat, akun))
	params.StudentAffairsDashboard = handler.NewStudentAffairsDashboardHandler(usecase.NewStudentAffairsDashboard(usecase.StudentAffairsSources{
		Perwalian: s.perwalian, Beasiswa: s.beasiswa, Pelanggaran: s.pelanggaran,
		Ukm: s.ukm, Himpunan: s.himpunan, Sertifikat: s.sertifikat,
	}))
	params.StudentDirectory = s.students
}
