package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	deliveryHttp "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

const (
	overviewURL  = "/api/v1/dashboard/overview"
	affairsURL   = "/api/v1/dashboard/overview/student-affairs"
	studentID    = "a0000000-0000-0000-0000-000000000005"
	ownNIM       = "2211521010"
	otherStudent = "9999999999"
)

func overviewRouter(t *testing.T) (http.Handler, usecase.StudentAffairsSources) {
	t.Helper()
	src := usecase.StudentAffairsSources{
		Perwalian: repository.NewMemoryPerwalianRepository(), Beasiswa: repository.NewMemoryBeasiswaRepository(),
		Pelanggaran: repository.NewMemoryPelanggaranRepository(), Ukm: repository.NewMemoryUkmRepository(),
		Himpunan: repository.NewMemoryHimpunanRepository(), Sertifikat: repository.NewMemorySertifikatRepository(),
	}
	params := setupTestRouter()
	params.StudentAffairsDashboard = handler.NewStudentAffairsDashboardHandler(usecase.NewStudentAffairsDashboard(src))
	params.StudentDirectory = repository.NewMemoryStudentDirectory(map[string]string{studentID: ownNIM})
	return deliveryHttp.SetupRouter(*params), src
}

func tokenAs(t *testing.T, r http.Handler, role string) string {
	t.Helper()
	resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": role}, http.StatusOK)
	token, _ := resp["data"].(map[string]any)["tokens"].(map[string]any)["access_token"].(string)
	return token
}

func getOverview(t *testing.T, r http.Handler, url, token string, want int) model.DashboardOverview {
	t.Helper()
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	req.Header.Set("Authorization", "Bearer "+token)
	var body struct {
		Data model.DashboardOverview `json:"data"`
	}
	serveJSON(t, r, req, want, &body)
	return body.Data
}

func metricKeys(o model.DashboardOverview) []string {
	keys := make([]string, 0, len(o.Ringkasan))
	for _, m := range o.Ringkasan {
		keys = append(keys, m.Kunci)
	}
	return keys
}

func TestOverviewOnlyServesHeldRoles(t *testing.T) {
	r, _ := overviewRouter(t)
	kaprodi := tokenAs(t, r, "KAPRODI")
	own := getOverview(t, r, overviewURL, kaprodi, http.StatusOK)
	if own.Peran != model.RoleKaprodi || !slices.Contains(own.PeranDimiliki, model.RoleKaprodi) {
		t.Fatalf("peran aktif dan daftar peran akun harus terkirim: %+v", own)
	}
	student := tokenAs(t, r, "MAHASISWA")
	for _, url := range []string{overviewURL, affairsURL} {
		getOverview(t, r, url+"?peran=KAPRODI", student, http.StatusForbidden)
		getOverview(t, r, url+"?peran=PETUGAS_KEKERASAN", student, http.StatusForbidden)
	}
}

func TestOverviewAsOtherHeldRoleKeepsSessionRole(t *testing.T) {
	r, _ := overviewRouter(t)
	token := tokenAs(t, r, "DOSEN")
	as := getOverview(t, r, overviewURL+"?peran=DOSEN_VERIFIKATOR", token, http.StatusOK)
	if as.Peran != model.RoleDosenVerifikator || !slices.Equal(metricKeys(as), []string{"verifikasi-publikasi"}) {
		t.Fatalf("beranda verifikator tidak sesuai: %+v", as)
	}
	if again := getOverview(t, r, overviewURL, token, http.StatusOK); again.Peran != model.RoleDosen {
		t.Fatalf("peran aktif sesi berubah menjadi %s", again.Peran)
	}
}

func TestAdminProdiOverviewHasNoViolationData(t *testing.T) {
	r, _ := overviewRouter(t)
	o := getOverview(t, r, affairsURL, tokenAs(t, r, "ADMIN_PRODI"), http.StatusOK)
	if len(o.Ringkasan) == 0 {
		t.Fatal("Admin Prodi harus melihat ringkasan kemahasiswaan")
	}
	for _, m := range o.Ringkasan {
		if strings.Contains(m.Tautan, "pelanggaran") {
			t.Fatalf("Admin Prodi tidak boleh menerima data pelanggaran: %+v", m)
		}
	}
	for _, task := range o.Tugas {
		if strings.Contains(task.Tautan, "pelanggaran") {
			t.Fatalf("Admin Prodi tidak boleh menerima tugas pelanggaran: %+v", task)
		}
	}
}

func TestStudentOverviewOnlyCountsOwnData(t *testing.T) {
	r, src := overviewRouter(t)
	token := tokenAs(t, r, "MAHASISWA")
	before := getOverview(t, r, affairsURL, token, http.StatusOK)
	if _, err := src.Pelanggaran.CreateViolation(&model.StudentViolation{MahasiswaNIM: otherStudent, StatusSanksi: "BELUM_DIMULAI", TotalJamSanksi: 40}); err != nil {
		t.Fatal(err)
	}
	if _, err := src.Sertifikat.Create(&model.StudentCertificate{MahasiswaNIM: otherStudent, Status: "MENUNGGU"}); err != nil {
		t.Fatal(err)
	}
	after := getOverview(t, r, affairsURL, token, http.StatusOK)
	if len(before.Tugas) != len(after.Tugas) || len(before.Ringkasan) != len(after.Ringkasan) {
		t.Fatal("data mahasiswa lain ikut terhitung")
	}
	for i := range after.Ringkasan {
		if a, b := before.Ringkasan[i].Nilai, after.Ringkasan[i].Nilai; a != nil && b != nil && *a != *b {
			t.Fatalf("%s berubah karena data mahasiswa lain", after.Ringkasan[i].Kunci)
		}
	}
}

func TestAssignedVerifierGetsTask(t *testing.T) {
	r, src := overviewRouter(t)
	verifier, stranger := "a0000000-0000-0000-0000-000000000004", "a0000000-0000-0000-0000-000000000009"
	workLogFor := func(assigned string) *model.WorkLog {
		recipient, err := src.Beasiswa.CreateRecipient(&model.ScholarshipRecipient{MahasiswaNIM: ownNIM, MahasiswaNama: "Rian", KewajibanJam: 40, Status: "AKTIF", DosenVerifikatorID: &assigned})
		if err != nil {
			t.Fatal(err)
		}
		log, err := src.Beasiswa.CreateWorkLog(&model.WorkLog{PenerimaID: recipient.ID, MahasiswaNIM: ownNIM, MahasiswaNama: "Rian", JumlahJam: 3, Status: "MENUNGGU", TanggalKegiatan: "2026-12-01"})
		if err != nil {
			t.Fatal(err)
		}
		return log
	}
	mine, theirs := workLogFor(verifier), workLogFor(stranger)
	ids := map[string]bool{}
	for _, task := range getOverview(t, r, affairsURL, tokenAs(t, r, "DOSEN_VERIFIKATOR"), http.StatusOK).Tugas {
		ids[task.ID] = true
	}
	if !ids["work-log:"+mine.ID] || ids["work-log:"+theirs.ID] {
		t.Fatalf("tugas verifikasi harus sesuai penugasan: %v", ids)
	}
}

type brokenUkm struct{ repository.UkmRepository }

func (brokenUkm) FindAllDirectories(string, string) ([]*model.UkmDirectory, error) { panic("rusak") }

func TestOneBrokenFeatureDoesNotHideTheRest(t *testing.T) {
	_, src := overviewRouter(t)
	src.Ukm = brokenUkm{src.Ukm}
	o := usecase.NewStudentAffairsDashboard(src).Overview(usecase.StudentAffairsViewer{Role: model.RoleKaprodi})
	if !o.TidakLengkap || !slices.Contains(metricKeys(*o), "beasiswa") || !slices.Contains(metricKeys(*o), "sertifikat") {
		t.Fatalf("fitur lain harus tetap tampil dan kegagalan harus ditandai: %+v", o)
	}
}

func serveJSON(t *testing.T, r http.Handler, req *http.Request, want int, out any) {
	t.Helper()
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != want {
		t.Fatalf("%s: want %d, got %d: %s", req.URL, want, w.Code, w.Body.String())
	}
	if err := json.Unmarshal(w.Body.Bytes(), out); err != nil {
		t.Fatal(err)
	}
}

const (
	notifURL        = "/api/v1/notifications"
	affairsNotifURL = "/api/v1/notifications/student-affairs"
)

func getFeed(t *testing.T, r http.Handler, url, token string, want int) model.NotificationFeed {
	t.Helper()
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	req.Header.Set("Authorization", "Bearer "+token)
	var body struct {
		Data model.NotificationFeed `json:"data"`
	}
	serveJSON(t, r, req, want, &body)
	return body.Data
}

func hasNotif(feed model.NotificationFeed, key string) bool {
	return slices.ContainsFunc(feed.Notifikasi, func(n *model.Notification) bool { return strings.HasPrefix(n.ID, key+":") })
}

func TestNotificationsOnlyServeHeldRoles(t *testing.T) {
	r, _ := overviewRouter(t)
	student, lecturer := tokenAs(t, r, "MAHASISWA"), tokenAs(t, r, "DOSEN")
	for _, url := range []string{notifURL, affairsNotifURL} {
		getFeed(t, r, url+"?peran=KAPRODI", student, http.StatusForbidden)
		as := getFeed(t, r, url+"?peran=DOSEN_VERIFIKATOR", lecturer, http.StatusOK)
		if as.Peran != model.RoleDosenVerifikator || !slices.Contains(as.PeranDimiliki, model.RoleDosen) {
			t.Fatalf("%s: peran lain milik akun harus dapat dibaca: %+v", url, as)
		}
	}
}

func TestStudentAffairsNotificationsFollowTheDecision(t *testing.T) {
	r, src := overviewRouter(t)
	student, verifier := tokenAs(t, r, "MAHASISWA"), tokenAs(t, r, "DOSEN_VERIFIKATOR")
	cert, err := src.Sertifikat.Create(&model.StudentCertificate{MahasiswaNIM: ownNIM, MahasiswaNama: "Rian", JenisSertifikasi: "TOEFL", Status: "MENUNGGU"})
	if err != nil {
		t.Fatal(err)
	}
	theirs, err := src.Sertifikat.Create(&model.StudentCertificate{MahasiswaNIM: otherStudent, Status: "MENUNGGU"})
	if err != nil {
		t.Fatal(err)
	}
	if !hasNotif(getFeed(t, r, affairsNotifURL, verifier, http.StatusOK), "certificate:"+cert.ID) {
		t.Fatal("verifikator harus diberi tahu sertifikat baru")
	}
	for _, id := range []string{cert.ID, theirs.ID} {
		if _, err := src.Sertifikat.Verify(id, "TERVERIFIKASI", "", "", "Verifikator"); err != nil {
			t.Fatal(err)
		}
	}
	if hasNotif(getFeed(t, r, affairsNotifURL, verifier, http.StatusOK), "certificate:"+cert.ID) {
		t.Error("tugas verifikasi harus hilang setelah diputuskan")
	}
	own := getFeed(t, r, affairsNotifURL, student, http.StatusOK)
	if !hasNotif(own, "certificate-verified:"+cert.ID) || hasNotif(own, "certificate-verified:"+theirs.ID) {
		t.Errorf("mahasiswa hanya menerima hasil sertifikatnya sendiri: %+v", own.Notifikasi)
	}
	for _, task := range getOverview(t, r, affairsURL, student, http.StatusOK).Tugas {
		if task.Tipe == "INFO" {
			t.Errorf("hasil keputusan bukan tugas di beranda: %+v", task)
		}
	}
}

func TestStudentOrganisationHearsDecision(t *testing.T) {
	r, src := overviewRouter(t)
	proposal, err := src.Himpunan.CreateProposal(&model.HimpunanProposal{ProkerID: "x", Status: "DIAJUKAN"})
	if err != nil {
		t.Fatal(err)
	}
	if !hasNotif(getFeed(t, r, affairsNotifURL, tokenAs(t, r, "KAPRODI"), http.StatusOK), "proposal-decide:"+proposal.ID) {
		t.Fatal("Kaprodi harus diberi tahu proposal yang menunggu")
	}
	if _, err := src.Himpunan.VerifyProposalByKaprodi(proposal.ID, "REJECT", "Anggaran belum jelas", "Kaprodi"); err != nil {
		t.Fatal(err)
	}
	if !hasNotif(getFeed(t, r, affairsNotifURL, tokenAs(t, r, "PENGURUS_HIMPUNAN"), http.StatusOK), "proposal-rejected:"+proposal.ID) {
		t.Error("pengurus himpunan harus diberi tahu keputusan Kaprodi")
	}
}
