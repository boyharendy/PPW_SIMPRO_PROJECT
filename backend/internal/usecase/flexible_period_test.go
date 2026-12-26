package usecase_test

import (
	"context"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/permit"
)

// runningPeriod memberi ID periode akademik yang sedang berjalan.
func runningPeriod(t *testing.T, refs repository.ReferenceRepository) string {
	t.Helper()
	periods, err := refs.GetAcademicPeriods()
	mustPass(t, "baca periode", err)
	for _, p := range periods {
		if p.IsActive {
			return p.ID
		}
	}
	t.Fatal("tidak ada periode berjalan")
	return ""
}

const adminProdi = "a0000000-0000-0000-0000-000000000003"

func TestAcademicPeriodFollowsDate(t *testing.T) {
	for date, want := range map[string]string{
		"2026-12-25": "2026/2027 GANJIL", "2027-01-31": "2026/2027 GANJIL", "2027-02-01": "2026/2027 GENAP",
		"2027-07-31": "2026/2027 GENAP", "2027-08-01": "2027/2028 GANJIL",
	} {
		day, _ := time.Parse("2006-01-02", date)
		tahun, semester := model.AcademicPeriodAt(day)
		if got := tahun + " " + semester; got != want {
			t.Errorf("%s: dapat %s, seharusnya %s", date, got, want)
		}
	}
}

func TestReferencePeriodsCoverThisAndNextYear(t *testing.T) {
	refs := repository.NewMemoryReferenceRepository()
	periods, err := refs.GetAcademicPeriods()
	mustPass(t, "baca periode", err)
	tahun, semester := model.AcademicPeriodAt(time.Now())
	years, active := map[string]bool{}, 0
	for _, p := range periods {
		years[p.TahunAkademik] = true
		if p.IsActive {
			active++
			if p.TahunAkademik != tahun || p.Semester != semester {
				t.Errorf("periode aktif %s %s bukan periode berjalan", p.TahunAkademik, p.Semester)
			}
		}
	}
	if !years[tahun] || len(years) != 2 || active != 1 {
		t.Errorf("tahun = %v, aktif = %d", years, active)
	}

	created, err := refs.CreateAcademicPeriod(&model.AcademicPeriod{TahunAkademik: "2030/2031", Semester: "genap"})
	mustPass(t, "tambah periode", err)
	if created.TanggalMulai != "2031-02-01" || created.TanggalSelesai != "2031-07-31" {
		t.Errorf("tanggal bawaan salah: %+v", created)
	}
	again, err := refs.CreateAcademicPeriod(&model.AcademicPeriod{TahunAkademik: "2030/2031", Semester: "GENAP"})
	mustPass(t, "periode yang sama dipakai lagi", err)
	if again.ID != created.ID {
		t.Error("periode kembar terbentuk")
	}
	for name, p := range map[string]model.AcademicPeriod{
		"tahun tidak berurutan": {TahunAkademik: "2026/2028"},
		"semester asing":        {TahunAkademik: "2026/2027", Semester: "PENDEK"},
		"tanggal terbalik":      {TahunAkademik: "2026/2027", TanggalMulai: "2027-01-01", TanggalSelesai: "2026-09-01"},
	} {
		_, err := refs.CreateAcademicPeriod(&p)
		mustFail(t, name, err)
	}
}

func TestDispositionToStaffAndCloseInvalidComplaint(t *testing.T) {
	refs := repository.NewMemoryReferenceRepository()
	uc := usecase.NewSecureComplaints(repository.NewMemoryComplaintRepository(), permit.NewPermitManager(""), []byte("uji"), refs)
	create := func(pelapor string) string {
		token, _, err := uc.IssuePermit(context.Background(), pelapor)
		mustPass(t, "permit", err)
		c, err := uc.CreatePublicComplaint(&model.PublicComplaintRequest{PermitToken: token, Kategori: model.ComplaintCatFasilitas, Judul: "Judul", IsiAduan: "Uraian"})
		mustPass(t, "buat aduan", err)
		return c.ID
	}
	invalid := create("mhs-1")
	mustPass(t, "tutup aduan tidak valid", uc.CloseComplaint(invalid, rina, "Duplikat"))
	mustFail(t, "tutup dua kali", uc.CloseComplaint(invalid, rina, "Duplikat"))
	id := create("mhs-2")
	mustFail(t, "tutup tanpa alasan", uc.CloseComplaint(id, rina, " "))
	mustPass(t, "verifikasi", uc.VerifyComplaint(id, rina))
	deadline := time.Now().AddDate(0, 0, 3)
	mustFail(t, "disposisi ke orang asing", uc.AddDisposition(id, rina, rian, "Tindak lanjuti", &deadline))
	mustPass(t, "disposisi ke Admin Prodi", uc.AddDisposition(id, rina, adminProdi, "Tindak lanjuti", &deadline))
	mustFail(t, "tutup saat ditindaklanjuti", uc.CloseComplaint(id, rina, "Duplikat"))
}

func TestRpsReviewersAndDeadline(t *testing.T) {
	refs := repository.NewMemoryReferenceRepository()
	rps := usecase.NewCheckedRpsUsecase(repository.NewMemoryRpsRepository(), repository.NewMemoryEvaluationRepository(), refs)
	sub, err := rps.CreateSubmission(hendra, &model.RpsSubmission{CourseID: "course-si201", AcademicPeriodID: runningPeriod(t, refs), DokumenURL: "https://drive.example.test/rps"})
	mustPass(t, "buat RPS", err)
	mustPass(t, "ajukan", rps.SubmitForReview(sub.ID))
	mustFail(t, "tenggat lewat", rps.AssignReviewers(sub.ID, []string{rina}, "2020-01-01"))
	mustFail(t, "tenggat rusak", rps.AssignReviewers(sub.ID, []string{rina}, "besok"))
	due := time.Now().AddDate(0, 0, 14).Format("2006-01-02")
	mustPass(t, "dua reviewer", rps.AssignReviewers(sub.ID, []string{rina, siti}, due))
	got, err := rps.GetSubmissionByID(sub.ID)
	mustPass(t, "baca RPS", err)
	if len(got.Reviews) != 2 || got.Reviews[0].TenggatReview != due || got.Reviews[1].TenggatReview != due {
		t.Errorf("review = %+v", got.Reviews)
	}
}

func TestInvitationEmailOptionalForWhatsApp(t *testing.T) {
	uc := usecase.NewSurveyUsecase(repository.NewMemorySurveyRepository())
	s, err := uc.CreateSurvey(&model.PartnerSurvey{Judul: "Survei", Program: model.ProgramKerjaPraktik, TahunAkademik: "2026/2027",
		Questions: []*model.SurveyQuestion{{Aspek: "Teknis", Pertanyaan: "Kemampuan", Urutan: 1, SkalaMin: 1, SkalaMax: 5}}})
	mustPass(t, "buat instrumen", err)
	mustPass(t, "aktifkan", uc.ActivateTemplate(s.ID))
	inv := model.PartnerInvitation{SurveyID: s.ID, PartnerID: "p-1", NamaPembimbing: "Pembimbing"}
	_, err = uc.CreateInvitation(&inv)
	mustFail(t, "undangan email tanpa alamat", err)
	inv.DikirimVia, inv.Periode = "WHATSAPP", "2027/2028"
	got, err := uc.CreateInvitation(&inv)
	mustPass(t, "undangan WhatsApp tanpa email", err)
	if got.Periode != "2027/2028" {
		t.Errorf("periode = %q", got.Periode)
	}
}
