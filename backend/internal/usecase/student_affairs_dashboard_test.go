package usecase_test

import (
	"strings"
	"testing"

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
