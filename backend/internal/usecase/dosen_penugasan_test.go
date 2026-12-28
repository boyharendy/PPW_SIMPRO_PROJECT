package usecase_test

import (
	"errors"
	"strings"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

const (
	dosenWaliID       = "b0000000-0000-0000-0000-000000000001"
	dosenVerifID      = "b0000000-0000-0000-0000-000000000002"
	dosenPembinaID    = "b0000000-0000-0000-0000-000000000003"
	dosenBiasaID      = "b0000000-0000-0000-0000-000000000004"
	dosenNonaktifID   = "b0000000-0000-0000-0000-000000000005"
	dosenTakTerdaftar = "b0000000-0000-0000-0000-000000000099"
)

// fakeDosenDirectory meniru tabel profiles + user_roles.
type fakeDosenDirectory map[string]*model.User

func (f fakeDosenDirectory) FindAccount(id string) (*model.User, error) {
	if u, ok := f[id]; ok {
		copy := *u
		return &copy, nil
	}
	return nil, nil
}

func (f fakeDosenDirectory) ListByRole(role model.Role) ([]*model.User, error) {
	out := []*model.User{}
	for _, u := range f {
		if u.IsActive && repository.HasRole(u.Roles, role) {
			out = append(out, u)
		}
	}
	return out, nil
}

func newFakeDosen() fakeDosenDirectory {
	return fakeDosenDirectory{
		dosenWaliID:     {ID: dosenWaliID, NamaLengkap: "Dr. Wali, M.Kom.", Roles: []model.Role{model.RoleDosen, model.RoleDosenWali}, IsActive: true},
		dosenVerifID:    {ID: dosenVerifID, NamaLengkap: "Dr. Verifikator, M.T.", Roles: []model.Role{model.RoleDosen, model.RoleDosenVerifikator}, IsActive: true},
		dosenPembinaID:  {ID: dosenPembinaID, NamaLengkap: "Dr. Pembina, M.Sc.", Roles: []model.Role{model.RoleDosen, model.RoleDosenPembina}, IsActive: true},
		dosenBiasaID:    {ID: dosenBiasaID, NamaLengkap: "Dr. Biasa, M.Kom.", Roles: []model.Role{model.RoleDosen}, IsActive: true},
		dosenNonaktifID: {ID: dosenNonaktifID, NamaLengkap: "Dr. Pensiun", Roles: []model.Role{model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator, model.RoleDosenPembina}, IsActive: false},
	}
}

func wantRoleError(t *testing.T, err error, fragment string) {
	t.Helper()
	if err == nil {
		t.Fatalf("expected error containing %q, got nil", fragment)
	}
	if !strings.Contains(err.Error(), fragment) {
		t.Fatalf("expected error containing %q, got %q", fragment, err.Error())
	}
}

func strPtr(s string) *string { return &s }

// Penunjukan Dosen Wali hanya untuk akun aktif yang memegang peran DOSEN_WALI;
// nama diambil dari profil akun, bukan isian form.
func TestPenugasan_DosenWaliPerwalianWajibBerperan(t *testing.T) {
	uc := usecase.NewPerwalianUsecase(repository.NewMemoryPerwalianRepository(), usecase.AccountSources{Dosen: newFakeDosen()})

	_, err := uc.AssignDosenWali("pw-2", dosenBiasaID, "Nama Palsu")
	wantRoleError(t, err, "Dr. Biasa, M.Kom. belum punya peran Dosen Wali")
	wantRoleError(t, err, "Pengaturan Peran")
	_, err = uc.AssignDosenWali("pw-2", dosenNonaktifID, "")
	wantRoleError(t, err, "nonaktif")
	_, err = uc.AssignDosenWali("pw-2", dosenTakTerdaftar, "")
	wantRoleError(t, err, "tidak terdaftar")

	report, err := uc.AssignDosenWali("pw-2", dosenWaliID, "Nama Palsu")
	if err != nil {
		t.Fatalf("assign dosen wali berperan: %v", err)
	}
	if report.DosenWaliID == nil || *report.DosenWaliID != dosenWaliID || report.DosenWaliNama != "Dr. Wali, M.Kom." {
		t.Fatalf("dosen wali harus tersimpan dengan nama profil, got %v / %q", report.DosenWaliID, report.DosenWaliNama)
	}

	options, err := uc.GetDosenWaliOptions()
	if err != nil || len(options) != 1 || options[0].ID != dosenWaliID {
		t.Fatalf("pilihan dosen wali hanya akun aktif berperan, got %+v (%v)", options, err)
	}
}

func TestPenugasan_VerifikatorBeasiswaWajibBerperan(t *testing.T) {
	uc := usecase.NewBeasiswaUsecase(repository.NewMemoryBeasiswaRepository(), usecase.AccountSources{Dosen: newFakeDosen()})

	_, err := uc.AssignVerifier("bea-1", dosenWaliID, "")
	wantRoleError(t, err, "belum punya peran Dosen Verifikator")
	rec, err := uc.AssignVerifier("bea-1", dosenVerifID, "Nama Palsu")
	if err != nil {
		t.Fatalf("assign verifikator berperan: %v", err)
	}
	if rec.DosenVerifikatorNama != "Dr. Verifikator, M.T." {
		t.Fatalf("nama verifikator harus dari profil, got %q", rec.DosenVerifikatorNama)
	}

	newRecipient := func(verifikator string) *model.ScholarshipRecipient {
		return &model.ScholarshipRecipient{
			MahasiswaNIM: "2211529999", MahasiswaNama: "Uji", JenisBeasiswa: "KIP Kuliah", Periode: "2026/2027 Ganjil",
			KewajibanJam: 10, DosenVerifikatorID: strPtr(verifikator), DosenVerifikatorNama: "Nama Palsu",
		}
	}
	_, err = uc.CreateRecipient(newRecipient(dosenBiasaID))
	wantRoleError(t, err, "belum punya peran Dosen Verifikator")
	created, err := uc.CreateRecipient(newRecipient(dosenVerifID))
	if err != nil {
		t.Fatalf("create recipient dengan verifikator berperan: %v", err)
	}
	if created.DosenVerifikatorNama != "Dr. Verifikator, M.T." {
		t.Fatalf("nama verifikator penerima baru harus dari profil, got %q", created.DosenVerifikatorNama)
	}
}

// Pembina UKM diperiksa saat ditunjuk atau diganti; data lama yang pembinanya
// belum berperan tetap bisa disunting selama pembinanya tidak diganti.
func TestPenugasan_PembinaUkmWajibBerperan(t *testing.T) {
	repo := repository.NewMemoryUkmRepository()
	uc := usecase.NewUkmUsecase(repo, usecase.AccountSources{Dosen: newFakeDosen()})

	_, err := uc.CreateDirectory(&model.UkmDirectory{KodeUkm: "UJI", NamaUkm: "UKM Uji", DosenPembinaID: strPtr(dosenBiasaID)})
	wantRoleError(t, err, "belum punya peran Dosen Pembina")
	created, err := uc.CreateDirectory(&model.UkmDirectory{KodeUkm: "UJI", NamaUkm: "UKM Uji", DosenPembinaID: strPtr(dosenPembinaID), DosenPembinaNama: "Nama Palsu"})
	if err != nil {
		t.Fatalf("create UKM dengan pembina berperan: %v", err)
	}
	if created.DosenPembinaNama != "Dr. Pembina, M.Sc." {
		t.Fatalf("nama pembina harus dari profil, got %q", created.DosenPembinaNama)
	}

	// Data lama: ukm-1 dibina akun yang tidak ada di direktori peran ini.
	dirs, err := uc.GetDirectories("", "")
	if err != nil {
		t.Fatal(err)
	}
	var legacy *model.UkmDirectory
	for _, d := range dirs {
		if d.ID == "ukm-1" {
			copy := *d
			legacy = &copy
		}
	}
	if legacy == nil || legacy.DosenPembinaID == nil {
		t.Fatal("data contoh ukm-1 dengan pembina tidak ditemukan")
	}
	legacy.Deskripsi = strPtr("Deskripsi diperbarui")
	if _, err := uc.UpdateDirectory("ukm-1", legacy, ""); err != nil {
		t.Fatalf("menyunting UKM lama tanpa mengganti pembina harus berhasil: %v", err)
	}
	legacy.DosenPembinaID = strPtr(dosenBiasaID)
	_, err = uc.UpdateDirectory("ukm-1", legacy, "")
	wantRoleError(t, err, "belum punya peran Dosen Pembina")
	legacy.DosenPembinaID = strPtr(dosenPembinaID)
	updated, err := uc.UpdateDirectory("ukm-1", legacy, "")
	if err != nil {
		t.Fatalf("mengganti pembina ke akun berperan: %v", err)
	}
	if updated.DosenPembinaNama != "Dr. Pembina, M.Sc." {
		t.Fatalf("nama pembina pengganti harus dari profil, got %q", updated.DosenPembinaNama)
	}
}

func TestPenugasan_DosenKasusPelanggaranWajibBerperan(t *testing.T) {
	repo := repository.NewMemoryPelanggaranRepository()
	uc := usecase.NewPelanggaranUsecase(repo, usecase.AccountSources{Dosen: newFakeDosen()})
	kasus := func(verifikator, wali string) *model.StudentViolation {
		v := &model.StudentViolation{MahasiswaNIM: "220101099", MahasiswaNama: "Uji", JudulKasus: "Uji", DasarKeputusan: "SK", TotalJamSanksi: 4}
		if verifikator != "" {
			v.DosenVerifikatorID, v.DosenVerifikatorNama = strPtr(verifikator), "Nama Palsu"
		}
		if wali != "" {
			v.DosenWaliID, v.DosenWaliNama = strPtr(wali), "Nama Palsu"
		}
		return v
	}

	_, err := uc.CreateViolation(kasus(dosenBiasaID, ""))
	wantRoleError(t, err, "belum punya peran Dosen Verifikator")
	_, err = uc.CreateViolation(kasus(dosenVerifID, dosenVerifID))
	wantRoleError(t, err, "belum punya peran Dosen Wali")
	created, err := uc.CreateViolation(kasus(dosenVerifID, dosenWaliID))
	if err != nil {
		t.Fatalf("create kasus dengan dosen berperan: %v", err)
	}
	if created.DosenVerifikatorNama != "Dr. Verifikator, M.T." || created.DosenWaliNama != "Dr. Wali, M.Kom." {
		t.Fatalf("nama dosen kasus harus dari profil, got %q / %q", created.DosenVerifikatorNama, created.DosenWaliNama)
	}

	// Kaprodi mengganti penugasan: dosen tanpa peran ditolak.
	_, err = uc.UpdateAssignment(created.ID, &model.UpdateViolationAssignmentRequest{DosenVerifikatorID: dosenWaliID})
	wantRoleError(t, err, "belum punya peran Dosen Verifikator")
	_, err = uc.UpdateAssignment(created.ID, &model.UpdateViolationAssignmentRequest{DosenVerifikatorID: dosenVerifID, DosenWaliID: strPtr(dosenBiasaID)})
	wantRoleError(t, err, "belum punya peran Dosen Wali")
	_, err = uc.UpdateAssignment(created.ID, &model.UpdateViolationAssignmentRequest{})
	wantRoleError(t, err, "dosen verifikator wajib dipilih")

	// Dosen wali boleh dikosongkan.
	updated, err := uc.UpdateAssignment(created.ID, &model.UpdateViolationAssignmentRequest{DosenVerifikatorID: dosenVerifID, DosenWaliID: strPtr("")})
	if err != nil {
		t.Fatalf("update penugasan: %v", err)
	}
	if updated.DosenWaliID != nil || updated.DosenWaliNama != "" {
		t.Fatalf("dosen wali harus dikosongkan, got %v / %q", updated.DosenWaliID, updated.DosenWaliNama)
	}
	if updated.DosenVerifikatorID == nil || *updated.DosenVerifikatorID != dosenVerifID {
		t.Fatalf("verifikator harus tersimpan, got %v", updated.DosenVerifikatorID)
	}

	// Kasus yang sanksinya sudah selesai tidak bisa diubah penugasannya.
	created.StatusSanksi = "SELESAI"
	_, err = uc.UpdateAssignment(created.ID, &model.UpdateViolationAssignmentRequest{DosenVerifikatorID: dosenVerifID})
	if !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("kasus SELESAI harus ErrInvalidState, got %v", err)
	}
	if _, err := uc.UpdateAssignment("tidak-ada", &model.UpdateViolationAssignmentRequest{DosenVerifikatorID: dosenVerifID}); !errors.Is(err, usecase.ErrNotFound) {
		t.Fatalf("kasus tidak ada harus ErrNotFound, got %v", err)
	}

	if _, err := uc.GetDosenOptions("DOSEN"); err == nil {
		t.Fatal("peran selain DOSEN_VERIFIKATOR/DOSEN_WALI harus ditolak")
	}
	options, err := uc.GetDosenOptions("dosen_verifikator")
	if err != nil || len(options) != 1 || options[0].ID != dosenVerifID {
		t.Fatalf("pilihan verifikator hanya akun aktif berperan, got %+v (%v)", options, err)
	}
}

// Direktori memori membaca akun persona dari UserRepository yang sama dengan
// Pengaturan Peran.
func TestPenugasan_DirektoriPeranMemori(t *testing.T) {
	dir := repository.NewUserRepositoryRoleDirectory(repository.NewMemoryUserRepository())
	list, err := dir.ListByRole(model.RoleDosenVerifikator)
	if err != nil {
		t.Fatal(err)
	}
	ids := map[string]bool{}
	for _, u := range list {
		ids[u.ID] = true
	}
	if !ids["a0000000-0000-0000-0000-000000000004"] || !ids["a0000000-0000-0000-0000-000000000006"] || ids["a0000000-0000-0000-0000-000000000001"] {
		t.Fatalf("verifikator memori harus Hendra & Rina saja, got %v", ids)
	}
	if ids["u1"] {
		t.Fatal("akun non-UUID tidak boleh muncul sebagai pilihan")
	}
	if acc, err := dir.FindAccount("tidak-ada"); err != nil || acc != nil {
		t.Fatalf("akun tidak terdaftar harus nil tanpa error, got %v (%v)", acc, err)
	}
}

// Dosen Wali laporan terverifikasi adalah pemverifikasinya, jadi tidak boleh diganti.
func TestPenugasan_DosenWaliLaporanTerverifikasiTerkunci(t *testing.T) {
	uc := usecase.NewPerwalianUsecase(repository.NewMemoryPerwalianRepository(), usecase.AccountSources{Dosen: newFakeDosen()})
	if _, err := uc.AssignDosenWali("pw-1", dosenWaliID, ""); !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("mengganti Dosen Wali laporan terverifikasi harus ErrInvalidState, got %v", err)
	}
}

// Laporan baru hanya mewarisi Dosen Wali yang masih memegang perannya.
func TestPenugasan_PewarisanDosenWaliMengikutiPeran(t *testing.T) {
	dosen := newFakeDosen()
	uc := usecase.NewPerwalianUsecase(repository.NewMemoryPerwalianRepository(), usecase.AccountSources{Dosen: dosen})
	if _, err := uc.AssignDosenWali("pw-2", dosenWaliID, ""); err != nil {
		t.Fatalf("assign dosen wali: %v", err)
	}
	laporanBaru := func(semester string) *model.ClassPerwalianReport {
		return &model.ClassPerwalianReport{Kelas: "SI-2023-B", KetuaKelasNIM: "230201012", Semester: semester, TahunAkademik: "2025/2026", Status: "DRAF"}
	}

	inherited, err := uc.CreateClassReport(laporanBaru("GANJIL"))
	if err != nil {
		t.Fatalf("create laporan baru: %v", err)
	}
	if inherited.DosenWaliID == nil || *inherited.DosenWaliID != dosenWaliID || inherited.DosenWaliNama != "Dr. Wali, M.Kom." {
		t.Fatalf("Dosen Wali yang masih berperan harus diwariskan, got %v / %q", inherited.DosenWaliID, inherited.DosenWaliNama)
	}

	// Peran DOSEN_WALI dicabut lewat Pengaturan Peran.
	dosen[dosenWaliID].Roles = []model.Role{model.RoleDosen}
	orphan, err := uc.CreateClassReport(laporanBaru("GENAP"))
	if err != nil {
		t.Fatalf("create laporan setelah peran dicabut: %v", err)
	}
	if orphan.DosenWaliID != nil || orphan.DosenWaliNama != "" {
		t.Fatalf("Dosen Wali tanpa peran tidak boleh diwariskan, got %v / %q", orphan.DosenWaliID, orphan.DosenWaliNama)
	}
}
