package usecase_test

import (
	"math"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestUndanganBaruBelumTerkirimDanMenyimpanNIM(t *testing.T) {
	repo := repository.NewMemorySurveyRepository()
	uc := usecase.NewSurveyUsecase(repo)
	survey, err := uc.CreateSurvey(&model.PartnerSurvey{Judul: "Survei PSI", Program: model.ProgramPSI, TahunAkademik: "2026/2027",
		Status: "DRAF", Questions: []*model.SurveyQuestion{{Aspek: "Etika", Bobot: 100}}})
	if err != nil {
		t.Fatal(err)
	}
	if err := uc.ActivateTemplate(survey.ID); err != nil {
		t.Fatal(err)
	}
	inv, err := uc.CreateInvitation(&model.PartnerInvitation{SurveyID: survey.ID, PartnerID: "p1", EmailTujuan: "pic@contoh.id",
		NamaMahasiswa: "Rian", NIM: " 1201220001 ", Status: "TERKIRIM"})
	if err != nil {
		t.Fatal(err)
	}
	if inv.Status != "DIBUAT" || inv.NIM != "1201220001" || inv.Periode != "2026/2027" {
		t.Errorf("undangan = %s/%s/%s", inv.Status, inv.NIM, inv.Periode)
	}
	if recap, _ := uc.GetRecap(survey.ID); recap.TotalUndangan != 0 {
		t.Errorf("undangan yang belum dikirim ikut dihitung: %d", recap.TotalUndangan)
	}
	// Undangan yang lama tersimpan tetap dapat dikirim, dan masa berlakunya mulai dari sekarang.
	if err := repo.ExtendInvitation(inv.ID, time.Now().Add(-time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := uc.SendInvitation(inv.ID); err != nil {
		t.Fatal(err)
	}
	sent, _ := repo.FindInvitationByID(inv.ID)
	if sent.Status != "TERKIRIM" || !sent.ExpiredAt.After(time.Now()) {
		t.Errorf("setelah dikirim = %s, berlaku sampai %v", sent.Status, sent.ExpiredAt)
	}
	if recap, _ := uc.GetRecap(survey.ID); recap.TotalUndangan != 1 {
		t.Errorf("total undangan terkirim = %d, want 1", recap.TotalUndangan)
	}
}

func TestReferensiMenolakDataKembarDanTidakWajar(t *testing.T) {
	repo := repository.NewMemoryReferenceRepository()
	mk, err := repo.CreateCourse(&model.Course{KodeMK: "SI901", NamaMK: "Audit", SKS: 3})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.CreateCourse(&model.Course{KodeMK: "si901", NamaMK: "Lain", SKS: 2}); err == nil {
		t.Error("kode mata kuliah kembar harus ditolak")
	}
	for _, sks := range []int{99, -1} {
		if _, err := repo.CreateCourse(&model.Course{KodeMK: "SI902", NamaMK: "X", SKS: sks}); err == nil {
			t.Errorf("SKS %d harus ditolak", sks)
		}
	}
	class := func(period, kode string) error {
		_, err := repo.CreateCourseClass(&model.CourseClass{CourseID: mk.ID, AcademicPeriodID: period, KodeKelas: kode, JumlahMahasiswa: 30})
		return err
	}
	if err := class("p1", "A"); err != nil {
		t.Fatal(err)
	}
	if class("p1", " a ") == nil {
		t.Error("kelas kembar harus ditolak")
	}
	if err := class("p2", "A"); err != nil {
		t.Errorf("kelas yang sama pada periode lain harus diterima: %v", err)
	}
}

func TestPublikasiJenisDanAntreanVerifikasi(t *testing.T) {
	repo := repository.NewMemoryPublicationRepository()
	uc := usecase.NewPublicationUsecase(repo)
	year := time.Now().Year()
	if _, err := uc.CreatePublication("d1", &model.Publication{Judul: "X", Tipe: "KOMIK", TahunTerbit: year}); err == nil {
		t.Error("jenis publikasi sembarang harus ditolak")
	}
	before, _ := repo.GetRecap()
	for _, status := range []model.PublicationStatus{model.PubStatusMenungguVerifikasi, model.PubStatusDraf} {
		if _, err := repo.Create(&model.Publication{Judul: "Karya", Tipe: model.PubJurnal, TahunTerbit: year, Status: status, StatusVerifikasi: "MENUNGGU"}); err != nil {
			t.Fatal(err)
		}
	}
	after, _ := repo.GetRecap()
	if got := after.MenungguVerifikasi - before.MenungguVerifikasi; got != 1 {
		t.Errorf("menunggu verifikasi bertambah %d, want 1 (draf tidak dihitung)", got)
	}
}

func TestPenolakanPerjalananWajibBeralasan(t *testing.T) {
	repo := repository.NewMemoryTripRepository()
	uc := usecase.NewTripUsecase(repo)
	trip, err := uc.CreateTrip("dosen-1", &model.TravelOrder{Tujuan: "Medan", Keperluan: "Seminar", TanggalBerangkat: "2030-03-01",
		TanggalKembali: "2030-03-03", Status: model.TripStatusDiajukan})
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.UpdateStatus(trip.ID, model.TripStatusDiajukan, "", nil); err != nil {
		t.Fatal(err)
	}
	if err := uc.DecideTrip(trip.ID, "kaprodi-1", model.TripDecision{Status: model.TripStatusDitolak, Catatan: "  "}); err == nil {
		t.Error("penolakan tanpa alasan harus gagal")
	}
	if err := uc.DecideTrip(trip.ID, "kaprodi-1", model.TripDecision{Status: model.TripStatusDitolak, Catatan: "Jadwal bentrok"}); err != nil {
		t.Errorf("penolakan beralasan gagal: %v", err)
	}
}

func TestKelulusanDihitungDariDistribusiNilai(t *testing.T) {
	repo := repository.NewMemoryEvaluationRepository()
	uc := usecase.NewEvaluationUsecase(repo)
	grades := func(a, c, d, e int) []*model.CourseGradeDistribution {
		return []*model.CourseGradeDistribution{{NilaiHuruf: "A", JumlahMahasiswa: a}, {NilaiHuruf: "C", JumlahMahasiswa: c},
			{NilaiHuruf: "D", JumlahMahasiswa: d}, {NilaiHuruf: "E", JumlahMahasiswa: e}}
	}
	saved, err := uc.SaveEvaluation(&model.CourseEvaluation{CourseClassID: "k1", Status: "SUBMITTED", Grades: grades(10, 6, 2, 2)})
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(saved.PersentaseKelulusan-80) > 0.001 {
		t.Errorf("kelulusan = %v, want 80", saved.PersentaseKelulusan)
	}
	if _, err := uc.SaveEvaluation(&model.CourseEvaluation{CourseClassID: "k2", Status: "DRAFT"}); err != nil {
		t.Fatal(err)
	}
	recap, _ := repo.GetRecap()
	if math.Abs(recap.RataRataKelulusan-80) > 0.001 {
		t.Errorf("rata-rata kelulusan = %v, want 80 (draf tidak dihitung)", recap.RataRataKelulusan)
	}
}

func TestBudgetActivityScheduleMustMatchFiscalYear(t *testing.T) {
	uc := usecase.NewRkaUsecase(repository.NewMemoryRkaRepository())
	doc := func(start, end string) *model.RkaDocument {
		return &model.RkaDocument{TahunAnggaran: "2031", Judul: "RKA", Activities: []*model.RkaActivity{{
			ID: "kg-1", NamaKegiatan: "Pelatihan", JadwalMulai: start, JadwalSelesai: end,
			BudgetItems: []*model.RkaBudgetItem{{ID: "pos-1", AnggaranAlokasi: 1000}},
		}}}
	}
	for _, d := range [][2]string{{"2030-12-01", "2031-01-31"}, {"2031-03-01", "2031-02-01"}, {"2031-13-01", ""}} {
		if _, err := uc.CreateRka(doc(d[0], d[1])); err == nil {
			t.Errorf("jadwal %v seharusnya ditolak", d)
		}
	}
	if _, err := uc.CreateRka(doc("2031-01-01", "2031-12-31")); err != nil {
		t.Errorf("jadwal sah ditolak: %v", err)
	}
}
