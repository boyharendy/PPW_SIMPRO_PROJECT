package usecase_test

import (
	"strings"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

type fixedClassReports struct {
	repository.PerwalianRepository
	list []*model.ClassPerwalianReport
}

func (r fixedClassReports) FindAllClassReports(string, string) ([]*model.ClassPerwalianReport, error) {
	return r.list, nil
}

type fixedScholarships struct {
	repository.BeasiswaRepository
	recipients []*model.ScholarshipRecipient
	logs       []*model.WorkLog
}

func (r fixedScholarships) FindAllRecipients(string) ([]*model.ScholarshipRecipient, error) {
	return r.recipients, nil
}
func (r fixedScholarships) FindAllWorkLogs(string, string, string) ([]*model.WorkLog, error) {
	return r.logs, nil
}

type fixedUkm struct {
	repository.UkmRepository
	dirs    []*model.UkmDirectory
	members []*model.UkmMembership
}

func (r fixedUkm) FindAllDirectories(string, string) ([]*model.UkmDirectory, error) {
	return r.dirs, nil
}
func (r fixedUkm) FindAllMemberships(string, string, string) ([]*model.UkmMembership, error) {
	return r.members, nil
}

func affairsTasks(src usecase.StudentAffairsSources, v usecase.StudentAffairsViewer) string {
	src.Pelanggaran, src.Sertifikat = repository.NewMemoryPelanggaranRepository(), repository.NewMemorySertifikatRepository()
	var ids []string
	for _, t := range usecase.NewStudentAffairsDashboard(src).Overview(v).Tugas {
		if !strings.HasPrefix(t.ID, "certificate") && !strings.HasPrefix(t.ID, "sanction") {
			ids = append(ids, t.ID+"="+t.Pesan)
		}
	}
	return strings.Join(ids, "|")
}

func TestBerandaKetuaKelasMenampilkanCatatanRevisi(t *testing.T) {
	note := "Lengkapi daftar hadir"
	src := usecase.StudentAffairsSources{Perwalian: fixedClassReports{list: []*model.ClassPerwalianReport{
		{ID: "r1", KetuaKelasNIM: "1", Status: "REVISI", CatatanVerifikasiDosen: &note},
		{ID: "r2", KetuaKelasNIM: "2", Status: "REVISI", CatatanVerifikasiDosen: &note},
	}}}
	if got := affairsTasks(src, usecase.StudentAffairsViewer{Role: model.RoleKetuaKelas, NIM: "1"}); got != "class-revise:r1="+note {
		t.Fatalf("tugas ketua kelas: %q", got)
	}
}

func TestBerandaDosenWaliTidakMenghitungDraf(t *testing.T) {
	me := "dosen-1"
	src := usecase.StudentAffairsSources{
		Perwalian: fixedClassReports{list: []*model.ClassPerwalianReport{
			{ID: "r1", Status: "DRAF", DosenWaliID: &me},
			{ID: "r2", Status: "TERKIRIM", DosenWaliID: &me},
			{ID: "r3", Status: "TERKIRIM"}, // tanpa dosen wali: tidak muncul (fail-closed)
		}},
	}
	src.Pelanggaran, src.Sertifikat = repository.NewMemoryPelanggaranRepository(), repository.NewMemorySertifikatRepository()
	for _, m := range usecase.NewStudentAffairsDashboard(src).Overview(usecase.StudentAffairsViewer{Role: model.RoleDosenWali, UserID: me}).Ringkasan {
		if m.Kunci == "perwalian" && (m.Nilai == nil || *m.Nilai != 1) {
			t.Fatalf("jumlah laporan dosen wali: %+v", m)
		}
	}
}

func TestBerandaVerifikatorHanyaPenerimaYangDitetapkan(t *testing.T) {
	me, other := "dosen-1", "dosen-2"
	src := usecase.StudentAffairsSources{Beasiswa: fixedScholarships{
		recipients: []*model.ScholarshipRecipient{{ID: "p1", DosenVerifikatorID: &me}, {ID: "p2", DosenVerifikatorID: &other}, {ID: "p3"}},
		logs: []*model.WorkLog{
			{ID: "l1", PenerimaID: "p1", Status: "MENUNGGU"}, {ID: "l2", PenerimaID: "p2", Status: "MENUNGGU"}, {ID: "l3", PenerimaID: "p3", Status: "MENUNGGU"},
		},
	}}
	got := affairsTasks(src, usecase.StudentAffairsViewer{Role: model.RoleDosenVerifikator, UserID: me})
	if !strings.Contains(got, "work-log:l1") || strings.Contains(got, "work-log:l2") || strings.Contains(got, "work-log:l3") {
		t.Fatalf("tugas verifikator: %q", got)
	}
}

// Beranda memakai aturan yang sama dengan API pelanggaran: dosen hanya menghitung kasus yang ditugaskan.
func TestBerandaPelanggaranHanyaKasusYangDitugaskan(t *testing.T) {
	src := usecase.StudentAffairsSources{
		Perwalian: repository.NewMemoryPerwalianRepository(), Beasiswa: repository.NewMemoryBeasiswaRepository(),
		Pelanggaran: repository.NewMemoryPelanggaranRepository(), Ukm: repository.NewMemoryUkmRepository(),
		Himpunan: repository.NewMemoryHimpunanRepository(), Sertifikat: repository.NewMemorySertifikatRepository(),
	}
	for _, tc := range []struct {
		name string
		v    usecase.StudentAffairsViewer
		want float64
	}{
		{"pencatat", usecase.StudentAffairsViewer{Role: model.RoleDosen, UserID: repository.MemoryPelanggaranPencatatID}, 1},
		{"dosen lain", usecase.StudentAffairsViewer{Role: model.RoleDosen, UserID: "dosen-lain"}, 0},
		{"verifikator", usecase.StudentAffairsViewer{Role: model.RoleDosenVerifikator, UserID: repository.MemoryPelanggaranDosenID}, 1},
		{"verifikator lain", usecase.StudentAffairsViewer{Role: model.RoleDosenVerifikator, UserID: "dosen-lain"}, 0},
		{"dosen wali tanpa akun", usecase.StudentAffairsViewer{Role: model.RoleDosenWali}, 0},
	} {
		var got *float64
		for _, m := range usecase.NewStudentAffairsDashboard(src).Overview(tc.v).Ringkasan {
			if m.Kunci == "pelanggaran" {
				got = m.Nilai
			}
		}
		if got == nil || *got != tc.want {
			t.Fatalf("%s: sanksi berjalan expected %v, got %v", tc.name, tc.want, got)
		}
	}
}

// Pengingat laporan yang menunggu verifikasi ditujukan ke Dosen Wali; selain itu ke Ketua Kelas.
func TestBerandaPengingatPerwalianSampaiKePenerima(t *testing.T) {
	at, by, wali := time.Now(), "Dr. Kaprodi", "dw-1"
	reports := []*model.ClassPerwalianReport{
		{ID: "terkirim", KetuaKelasNIM: "111", DosenWaliID: &wali, Status: "TERKIRIM", PengingatTerakhirAt: &at, PengingatOleh: &by},
		{ID: "draf", KetuaKelasNIM: "111", DosenWaliID: &wali, Status: "DRAF", PengingatTerakhirAt: &at, PengingatOleh: &by},
		{ID: "selesai", KetuaKelasNIM: "111", DosenWaliID: &wali, Status: "TERVERIFIKASI", PengingatTerakhirAt: &at, PengingatOleh: &by},
	}
	src := usecase.StudentAffairsSources{Perwalian: fixedClassReports{list: reports}}
	reminders := func(v usecase.StudentAffairsViewer) []string {
		var ids []string
		for _, task := range usecase.NewStudentAffairsDashboard(src).Overview(v).Tugas {
			if strings.HasPrefix(task.ID, "class-reminder:") {
				ids = append(ids, strings.TrimPrefix(task.ID, "class-reminder:"))
				if !strings.Contains(task.Pesan, by) {
					t.Fatalf("pesan pengingat harus menyebut pengirim, got %q", task.Pesan)
				}
			}
		}
		return ids
	}
	if got := strings.Join(reminders(usecase.StudentAffairsViewer{Role: model.RoleDosenWali, UserID: wali}), ","); got != "terkirim" {
		t.Fatalf("dosen wali reminders expected terkirim, got %q", got)
	}
	if got := strings.Join(reminders(usecase.StudentAffairsViewer{Role: model.RoleKetuaKelas, NIM: "111"}), ","); got != "draf" {
		t.Fatalf("ketua kelas reminders expected draf, got %q", got)
	}
	if got := reminders(usecase.StudentAffairsViewer{Role: model.RoleKetuaKelas, NIM: "222"}); len(got) != 0 {
		t.Fatalf("ketua kelas lain tidak boleh menerima pengingat, got %v", got)
	}
}

func TestBerandaPembinaHanyaUkmBinaannya(t *testing.T) {
	me := "dosen-1"
	src := usecase.StudentAffairsSources{Ukm: fixedUkm{
		dirs:    []*model.UkmDirectory{{ID: "u1", DosenPembinaID: &me}, {ID: "u2"}},
		members: []*model.UkmMembership{{ID: "m1", UkmID: "u1", Status: "MENUNGGU"}, {ID: "m2", UkmID: "u2", Status: "MENUNGGU"}},
	}}
	got := affairsTasks(src, usecase.StudentAffairsViewer{Role: model.RoleDosenPembina, UserID: me})
	if !strings.Contains(got, "ukm-member:m1") || strings.Contains(got, "ukm-member:m2") {
		t.Fatalf("tugas pembina: %q", got)
	}
}
