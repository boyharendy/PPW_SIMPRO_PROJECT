package usecase_test

import (
	"math"
	"strings"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func setSetting(t *testing.T, admin repository.AdminRepository, key, value string) {
	t.Helper()
	if err := usecase.NewAdminUsecase(admin, nil).UpdateSetting(key, value); err != nil {
		t.Fatalf("ubah %s: %v", key, err)
	}
}

func TestSettingHanyaMenerimaNilaiYangDipakai(t *testing.T) {
	admin := repository.NewMemoryAdminRepository()
	uc := usecase.NewAdminUsecase(admin, nil)
	for key, value := range map[string]string{
		"aduan_mode": "PUBLIK_CAPTCHA", model.SettingCpmkTarget: "101", model.SettingTripReportDays: "0",
		model.SettingSurveyExpiryDays: "abc", model.SettingComplaintVerify: `{"sensitif":0,"non_sensitif":3}`,
	} {
		if err := uc.UpdateSetting(key, value); err == nil {
			t.Errorf("%s=%s seharusnya ditolak", key, value)
		}
	}
	setSetting(t, admin, model.SettingCpmkTarget, "80")
	if got := repository.SettingDays(admin, model.SettingCpmkTarget); got != 80 {
		t.Errorf("cpmk = %d, want 80", got)
	}
}

func TestBatasLaporanMengikutiPengaturan(t *testing.T) {
	admin := repository.NewMemoryAdminRepository()
	setSetting(t, admin, model.SettingTripReportDays, "10")
	uc := usecase.NewConfiguredTripUsecase(repository.NewMemoryTripRepository(), nil, admin)
	trip, err := uc.CreateTrip("dosen-1", &model.TravelOrder{Tujuan: "Medan", Keperluan: "Seminar",
		TanggalBerangkat: "2030-03-01", TanggalKembali: "2030-03-03", BatasLaporan: "2099-01-01"})
	if err != nil {
		t.Fatal(err)
	}
	if trip.BatasLaporan != "2030-03-13" {
		t.Errorf("batas laporan = %s, want 2030-03-13", trip.BatasLaporan)
	}
	setSetting(t, admin, model.SettingTripReportDays, "5")
	updated, err := uc.UpdateTrip(trip.ID, &model.TravelOrder{Tujuan: "Medan", Keperluan: "Seminar",
		TanggalBerangkat: "2030-03-01", TanggalKembali: "2030-03-04"})
	if err != nil {
		t.Fatal(err)
	}
	if updated.BatasLaporan != "2030-03-09" {
		t.Errorf("batas laporan setelah edit = %s, want 2030-03-09", updated.BatasLaporan)
	}
}

func TestEskalasiDanPenutupanAduanMengikutiPengaturan(t *testing.T) {
	admin := repository.NewMemoryAdminRepository()
	repo := repository.NewMemoryComplaintRepository(admin)
	ago := func(days int) string { return time.Now().AddDate(0, 0, -days).Format("2006-01-02") }
	selesai := ago(6)
	for _, c := range []*model.Complaint{
		{ID: "baru", Status: model.ComplaintStatusDiterima, TanggalDiterima: ago(4), TanggalPengaduan: ago(4)},
		{ID: "selesai", Status: model.ComplaintStatusSelesai, TanggalSelesai: selesai, TanggalPenyelesaian: &selesai},
	} {
		if _, err := repo.Create(c); err != nil {
			t.Fatal(err)
		}
	}
	setSetting(t, admin, model.SettingComplaintVerify, `{"sensitif":1,"non_sensitif":7}`)
	setSetting(t, admin, model.SettingComplaintAutoClose, "10")
	_, _ = repo.RunDeadlines(false)
	_, _ = repo.RunDeadlines(true)
	if c, _ := repo.FindByID("baru"); c.IsEscalatedKaprodi {
		t.Error("aduan 4 hari tidak boleh dieskalasi bila batasnya 7 hari")
	}
	if c, _ := repo.FindByID("selesai"); c.Status != model.ComplaintStatusSelesai {
		t.Error("aduan selesai 6 hari tidak boleh ditutup bila batasnya 10 hari")
	}
	setSetting(t, admin, model.SettingComplaintVerify, `{"sensitif":1,"non_sensitif":3}`)
	setSetting(t, admin, model.SettingComplaintAutoClose, "5")
	_, _ = repo.RunDeadlines(false)
	_, _ = repo.RunDeadlines(true)
	if c, _ := repo.FindByID("baru"); !c.IsEscalatedKaprodi {
		t.Error("aduan 4 hari harus dieskalasi bila batasnya 3 hari")
	}
	if c, _ := repo.FindByID("selesai"); c.Status != model.ComplaintStatusDitutup {
		t.Error("aduan selesai 6 hari harus ditutup bila batasnya 5 hari")
	}
}

// weightedSurvey membuat instrumen aktif dengan aspek A bobot 40 dan B bobot 60.
func weightedSurvey(t *testing.T, repo repository.SurveyRepository, id string, program model.PartnerProgramType) {
	t.Helper()
	_, err := repo.CreateSurvey(&model.PartnerSurvey{ID: id, Judul: id, Program: program, TahunAkademik: "2026/2027", Status: "AKTIF", IsActive: true,
		Questions: []*model.SurveyQuestion{
			{ID: id + "-a", SurveyID: id, Aspek: "A", Pertanyaan: "A?", Bobot: 40, SkalaMin: 1, SkalaMax: 5, IsActive: true},
			{ID: id + "-b", SurveyID: id, Aspek: "B", Pertanyaan: "B?", Bobot: 60, SkalaMin: 1, SkalaMax: 5, IsActive: true},
		}})
	if err != nil {
		t.Fatal(err)
	}
}

func fillSurvey(t *testing.T, uc usecase.SurveyUsecase, id string, a, b int) {
	t.Helper()
	inv, err := uc.CreateInvitation(&model.PartnerInvitation{SurveyID: id, PartnerID: "mitra-1", EmailTujuan: "mitra@contoh.id", NamaPembimbing: "Laras"})
	if err != nil {
		t.Fatal(err)
	}
	if err := uc.SubmitPublicResponse(&model.PartnerResponseSubmission{InvitationToken: inv.Token, NamaPengisi: "Laras",
		Answers: []*model.PartnerResponseAnswer{{QuestionID: id + "-a", Nilai: a}, {QuestionID: id + "-b", Nilai: b}}}); err != nil {
		t.Fatal(err)
	}
}

func TestIndeksKepuasanMemakaiBobotAspek(t *testing.T) {
	repo := repository.NewMemorySurveyRepository()
	uc := usecase.NewSurveyUsecase(repo)
	weightedSurvey(t, repo, "bobot-kp", model.ProgramKP)
	weightedSurvey(t, repo, "bobot-psi", model.ProgramPSI)
	before, err := uc.GetSatisfaction(model.RoleKaprodi)
	if err != nil {
		t.Fatal(err)
	}
	fillSurvey(t, uc, "bobot-kp", 5, 3)  // 0,4×5 + 0,6×3 = 3,8
	fillSurvey(t, uc, "bobot-kp", 4, 3)  // 3,4 → aspek A 4,5, B 3, indeks 3,6
	fillSurvey(t, uc, "bobot-psi", 1, 1) // 1,0

	recap, err := uc.GetRecap("bobot-kp")
	if err != nil {
		t.Fatal(err)
	}
	near := func(a, b float64) bool { return math.Abs(a-b) < 1e-9 }
	if !near(recap.SkorRataRata, 3.6) || !near(recap.SkorPerMitra["mitra-1"], 3.6) {
		t.Errorf("indeks = %v, per mitra = %v, want 3.6", recap.SkorRataRata, recap.SkorPerMitra)
	}

	// Dashboard: gabungan semua instrumen, koordinator hanya programnya.
	all, _ := uc.GetSatisfaction(model.RoleKaprodi)
	if all.Responden != before.Responden+3 {
		t.Errorf("responden kaprodi = %d, want %d", all.Responden, before.Responden+3)
	}
	want := (before.Skor*float64(before.Responden) + 3.8 + 3.4 + 1) / float64(before.Responden+3)
	if !near(all.Skor, want) {
		t.Errorf("skor gabungan = %v, want %v", all.Skor, want)
	}
	kp, _ := uc.GetSatisfaction(model.RoleKoordKP)
	psi, _ := uc.GetSatisfaction(model.RoleKoordPSI)
	if kp.Responden+psi.Responden > all.Responden || psi.Skor >= kp.Skor {
		t.Errorf("lingkup koordinator salah: kp=%+v psi=%+v", kp, psi)
	}
}

func TestMasaTautanSurveiMengikutiPengaturan(t *testing.T) {
	admin := repository.NewMemoryAdminRepository()
	setSetting(t, admin, model.SettingSurveyExpiryDays, "3")
	repo := repository.NewMemorySurveyRepository()
	weightedSurvey(t, repo, "tautan", model.ProgramKP)
	inv, err := usecase.NewSurveyUsecase(repo, admin).CreateInvitation(&model.PartnerInvitation{SurveyID: "tautan", PartnerID: "m", EmailTujuan: "m@contoh.id"})
	if err != nil {
		t.Fatal(err)
	}
	if inv.ExpiredAt == nil || math.Abs(time.Until(*inv.ExpiredAt).Hours()-72) > 2 {
		t.Errorf("kedaluwarsa = %v, want 3 hari lagi", inv.ExpiredAt)
	}
}

func TestHanyaSatuPeriodeAktif(t *testing.T) {
	refs := repository.NewMemoryReferenceRepository()
	active := func() (names []string) {
		periods, _ := refs.GetAcademicPeriods()
		for _, p := range periods {
			if p.IsActive {
				names = append(names, p.TahunAkademik+" "+p.Semester)
			}
		}
		return
	}
	add := func(year string, on bool) {
		if _, err := refs.CreateAcademicPeriod(&model.AcademicPeriod{TahunAkademik: year, Semester: "GANJIL", IsActive: on}); err != nil {
			t.Fatal(err)
		}
	}
	add("2030/2031", true)
	add("2031/2032", false)
	if got := active(); len(got) != 1 || got[0] != "2030/2031 GANJIL" {
		t.Fatalf("periode aktif = %v", got)
	}
	add("2031/2032", true) // periode yang sudah ada ditandai berjalan
	if got := active(); len(got) != 1 || got[0] != "2031/2032 GANJIL" {
		t.Fatalf("periode aktif = %v", got)
	}
}

func TestRpsMenampilkanPeriodePengajuan(t *testing.T) {
	refs := repository.NewMemoryReferenceRepository()
	period, err := refs.CreateAcademicPeriod(&model.AcademicPeriod{TahunAkademik: "2026/2027", Semester: "GENAP"})
	if err != nil {
		t.Fatal(err)
	}
	courses, _ := refs.GetCourses()
	uc := usecase.NewCheckedRpsUsecase(repository.NewMemoryRpsRepository(), nil, refs)
	created, err := uc.CreateSubmission("dosen-1", &model.RpsSubmission{CourseID: courses[0].ID, AcademicPeriodID: period.ID})
	if err != nil {
		t.Fatal(err)
	}
	detail, _ := uc.GetSubmissionByID(created.ID)
	list, _ := uc.GetSubmissions(courses[0].ID, "")
	if detail.TahunAkademik != "2026/2027" || detail.Semester != "GENAP" || len(list) == 0 || list[0].TahunAkademik != "2026/2027" {
		t.Errorf("periode RPS salah: %q %q", detail.TahunAkademik, detail.Semester)
	}
}

func notifSources() usecase.NotificationSources {
	return usecase.NotificationSources{
		Surveys: repository.NewMemorySurveyRepository(), Publications: repository.NewMemoryPublicationRepository(),
		Trips: repository.NewMemoryTripRepository(), Rka: repository.NewMemoryRkaRepository(), Rps: repository.NewMemoryRpsRepository(),
		Evaluations: repository.NewMemoryEvaluationRepository(), Complaints: repository.NewMemoryComplaintRepository(),
	}
}

func notifOf(list []*model.Notification, kind, id string) *model.Notification {
	for _, n := range list {
		if strings.HasPrefix(n.ID, kind+":"+id+":") {
			return n
		}
	}
	return nil
}

func TestNotifikasiMengikutiPekerjaanTiapPeran(t *testing.T) {
	src := notifSources()
	uc := usecase.NewNotificationUsecase(src)
	list := func(role model.Role, user string) []*model.Notification {
		return uc.List(usecase.NotificationViewer{UserID: user, Role: role}).Notifikasi
	}
	trip, err := src.Trips.Create(&model.TravelOrder{Tujuan: "Medan", Keperluan: "Seminar", TanggalBerangkat: "2020-01-01", TanggalKembali: "2020-01-02",
		Status: model.TripStatusDiajukan, DiajukanOleh: "dosen-1"})
	if err != nil {
		t.Fatal(err)
	}
	first := notifOf(list(model.RoleKaprodi, "kaprodi"), "trip-approve", trip.ID)
	if first == nil || first.LinkTerkait != "/dashboard/perjalanan-dinas/"+trip.ID {
		t.Fatalf("Kaprodi tidak menerima pengajuan perjalanan: %+v", first)
	}
	if again := notifOf(list(model.RoleKaprodi, "kaprodi"), "trip-approve", trip.ID); again == nil || again.ID != first.ID {
		t.Error("ID notifikasi harus tetap selama keadaannya sama")
	}
	if notifOf(list(model.RoleDosen, "dosen-1"), "trip-approve", trip.ID) != nil {
		t.Error("dosen tidak boleh menerima notifikasi persetujuan")
	}
	if err := src.Trips.UpdateStatus(trip.ID, model.TripStatusDisetujui, "kaprodi", nil); err != nil {
		t.Fatal(err)
	}
	if notifOf(list(model.RoleKaprodi, "kaprodi"), "trip-approve", trip.ID) != nil {
		t.Error("notifikasi harus hilang setelah pengajuan diputuskan")
	}
	if notifOf(list(model.RoleDosen, "dosen-1"), "trip-late", trip.ID) == nil {
		t.Error("pelaksana harus diingatkan laporan yang terlambat")
	}
	if notifOf(list(model.RoleDosen, "dosen-lain"), "trip-late", trip.ID) != nil {
		t.Error("dosen lain tidak boleh melihat pengingat ini")
	}
}

func TestNotifikasiAduanSensitif(t *testing.T) {
	src := notifSources()
	c, err := src.Complaints.Create(&model.Complaint{NomorAduan: "ADU-9", Judul: "RAHASIA", IsiAduan: "RAHASIA", IsSensitif: true,
		Kategori: model.ComplaintCatPerundunganKekerasan, Status: model.ComplaintStatusDiterima})
	if err != nil {
		t.Fatal(err)
	}
	uc := usecase.NewNotificationUsecase(src)
	if feed := uc.List(usecase.NotificationViewer{Role: model.RolePengelolaAduan}).Notifikasi; notifOf(feed, "complaint-new", c.ID) != nil || notifOf(feed, "complaint-sensitive", c.ID) != nil {
		t.Error("pengelola tanpa mandat kekerasan tidak boleh menerima aduan sensitif")
	}
	n := notifOf(uc.List(usecase.NotificationViewer{Role: model.RolePetugasKekerasan, ViolenceHandler: true}).Notifikasi, "complaint-sensitive", c.ID)
	if n == nil {
		t.Fatal("petugas kekerasan harus menerima aduan sensitif")
	}
	if strings.Contains(n.Judul+n.Pesan, "RAHASIA") {
		t.Error("isi aduan sensitif bocor ke notifikasi")
	}
}

func TestNotifikasiKoordinatorSesuaiProgram(t *testing.T) {
	src := notifSources()
	weightedSurvey(t, src.Surveys, "notif-kp", model.ProgramKP)
	inv, err := src.Surveys.CreateInvitation(&model.PartnerInvitation{SurveyID: "notif-kp", PartnerID: "m", EmailTujuan: "m@contoh.id", NamaPembimbing: "Laras"})
	if err != nil {
		t.Fatal(err)
	}
	uc := usecase.NewNotificationUsecase(src)
	list := func(role model.Role) []*model.Notification { return uc.List(usecase.NotificationViewer{Role: role}).Notifikasi }
	if notifOf(list(model.RoleKoordKP), "invite-send", inv.ID) == nil {
		t.Error("koordinator KP harus melihat undangan yang belum dikirim")
	}
	if notifOf(list(model.RoleKoordPSI), "invite-send", inv.ID) != nil {
		t.Error("koordinator PSI tidak boleh melihat undangan KP")
	}
	_ = src.Surveys.UpdateInvitationStatus(inv.ID, "TERKIRIM")
	inv.CreatedAt = time.Now().AddDate(0, 0, -8)
	if notifOf(list(model.RoleKoordKP), "invite-remind", inv.ID) == nil {
		t.Error("undangan 8 hari belum diisi harus memicu pengingat")
	}
}
