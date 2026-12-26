package usecase

import (
	"encoding/json"
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/pkg/parallel"
)

// Notifikasi disusun langsung dari pekerjaan yang benar-benar menunggu pengguna, sehingga hilang
// sendiri begitu pekerjaannya selesai dan tidak memerlukan tabel terpisah. ID-nya tetap selama
// keadaannya sama, jadi tampilan dapat mengingat mana yang sudah dibaca.

const (
	notifAction = "TINDAKAN"
	notifWarn   = "PERINGATAN"
	notifInfo   = "INFO"

	maxNotifications = 30
	// Hasil keputusan cukup ditampilkan selama dua minggu.
	notifResultAge = 14 * 24 * time.Hour
	notifFetch     = 1000
)

type NotificationSources struct {
	Surveys      repository.SurveyRepository
	Publications repository.PublicationRepository
	Trips        repository.TripRepository
	Rka          repository.RkaRepository
	Rps          repository.RpsRepository
	Evaluations  repository.EvaluationRepository
	Complaints   repository.ComplaintRepository
	References   repository.ReferenceRepository // boleh nil: nama mata kuliah tidak ditampilkan
	Settings     repository.SettingReader
	Concurrent   bool // repositori di atas boleh dibaca bersamaan
}

type NotificationViewer struct {
	UserID          string
	Role            model.Role
	ViolenceHandler bool
}

type NotificationUsecase interface {
	List(viewer NotificationViewer) *model.NotificationFeed
}

type notificationUsecase struct {
	src NotificationSources
	now func() time.Time
}

func NewNotificationUsecase(src NotificationSources) NotificationUsecase {
	return &notificationUsecase{src: src, now: time.Now}
}

// notifList mengumpulkan notifikasi satu pengguna; failed menandai ada sumber yang gagal dibaca.
type notifList struct {
	userID string
	items  []*model.Notification
	failed bool
}

// notifKey berubah begitu keadaannya berubah, sehingga notifikasinya kembali dianggap belum dibaca.
func notifKey(id string, at time.Time) string {
	return fmt.Sprintf("%s:%d", id, at.Unix())
}

func (l *notifList) add(kind, id string, at time.Time, tipe, judul, pesan, link string) {
	l.items = append(l.items, &model.Notification{
		ID:          notifKey(kind+":"+id, at),
		UserID:      l.userID,
		Judul:       judul,
		Pesan:       pesan,
		Tipe:        tipe,
		LinkTerkait: link,
		CreatedAt:   at,
	})
}

func (u *notificationUsecase) List(v NotificationViewer) *model.NotificationFeed {
	l := u.collect(v)
	return newFeed(v.Role, l.items, l.failed)
}

func newFeed(role model.Role, items []*model.Notification, failed bool) *model.NotificationFeed {
	if len(items) > maxNotifications {
		items = items[:maxNotifications]
	}
	return &model.NotificationFeed{Peran: role, Notifikasi: items, TidakLengkap: failed}
}

func sortNewest(items []*model.Notification) {
	sort.SliceStable(items, func(i, j int) bool {
		if !items[i].CreatedAt.Equal(items[j].CreatedAt) {
			return items[i].CreatedAt.After(items[j].CreatedAt)
		}
		return items[i].ID < items[j].ID
	})
}

// collect menyusun seluruh notifikasi satu peran, terbaru lebih dulu.
func (u *notificationUsecase) collect(v NotificationViewer) *notifList {
	var steps []func(*notifList)
	switch v.Role {
	case model.RoleKaprodi:
		steps = append(steps, u.tripsToApprove, u.rpsToRatify, u.budgetsToApprove, u.escalatedComplaints, u.myDispositions)
	case model.RoleGKM:
		steps = append(steps, u.rpsToAssign, u.evaluationsToReview, u.myDispositions)
	case model.RoleAdminProdi:
		steps = append(steps, u.tripsToCheck, u.budgetResults, u.myTrips, u.myDispositions)
	case model.RoleDosen:
		steps = append(steps, u.publicationReviews, u.publicationsToVerify, u.publicationResults, u.myRps, u.myEvaluations, u.myTrips, u.myDispositions)
	case model.RoleDosenVerifikator:
		steps = append(steps, u.publicationsToVerify)
	case model.RoleMahasiswa:
		steps = append(steps, u.publicationResults)
	case model.RolePengelolaAduan, model.RolePetugasKekerasan:
		steps = append(steps, func(l *notifList) { u.newComplaints(l, v) })
	case model.RoleKoordKP_PSI_PDLK, model.RoleKoordKP, model.RoleKoordPSI, model.RoleKoordPDLK:
		steps = append(steps, func(l *notifList) { u.partnerInvitations(l, v.Role) })
	}
	// Tiap langkah mengisi daftarnya sendiri supaya aman dijalankan bersamaan.
	parts := make([]notifList, len(steps))
	jobs := make([]func(), len(steps))
	for i, step := range steps {
		parts[i].userID = v.UserID
		jobs[i] = func() { step(&parts[i]) }
	}
	parallel.Run(u.src.Concurrent, jobs...)
	l := &notifList{userID: v.UserID, items: []*model.Notification{}}
	for _, p := range parts {
		l.items = append(l.items, p.items...)
		l.failed = l.failed || p.failed
	}
	sortNewest(l.items)
	return l
}

// recent: hasil keputusan hanya berita selama beberapa hari pertama.
func recent(at *time.Time, now time.Time) bool {
	return at != nil && now.Sub(*at) <= notifResultAge
}

func lastChange(updated, created time.Time) time.Time {
	if updated.IsZero() {
		return created
	}
	return updated
}

func orText(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return value
}

func dayText(date string) string {
	if t, err := time.Parse("2006-01-02", date); err == nil {
		return t.Format("02-01-2006")
	}
	return date
}

// ----- Perjalanan dinas dan anggaran -----

func (u *notificationUsecase) tripsToApprove(l *notifList) {
	trips, _, err := u.src.Trips.FindAll(string(model.TripStatusDiajukan), "", notifFetch, 0)
	if err != nil {
		l.failed = true
		return
	}
	for _, t := range trips {
		l.add("trip-approve", t.ID, lastChange(t.UpdatedAt, t.CreatedAt), notifAction, "Perjalanan dinas menunggu persetujuan",
			fmt.Sprintf("Tujuan %s, berangkat %s.", t.Tujuan, dayText(t.TanggalBerangkat)), "/dashboard/perjalanan-dinas/"+t.ID)
	}
}

func (u *notificationUsecase) tripsToCheck(l *notifList) {
	trips, _, err := u.src.Trips.FindAll(string(model.TripStatusDilaporkan), "", notifFetch, 0)
	if err != nil {
		l.failed = true
		return
	}
	for _, t := range trips {
		if t.Participant(l.userID) {
			continue // laporan sendiri diperiksa admin lain
		}
		l.add("trip-check", t.ID, lastChange(t.UpdatedAt, t.CreatedAt), notifAction, "Laporan perjalanan dinas perlu diperiksa",
			fmt.Sprintf("Periksa kelengkapan laporan dan bukti perjalanan ke %s.", t.Tujuan), "/dashboard/perjalanan-dinas/"+t.ID)
	}
}

func (u *notificationUsecase) myTrips(l *notifList) {
	trips, _, err := u.src.Trips.FindAll("", l.userID, notifFetch, 0)
	if err != nil {
		l.failed = true
		return
	}
	today := u.now().Format("2006-01-02")
	for _, t := range trips {
		at := lastChange(t.UpdatedAt, t.CreatedAt)
		link := "/dashboard/perjalanan-dinas/" + t.ID
		switch {
		case t.Status == model.TripStatusPerluRevisi:
			l.add("trip-revise", t.ID, at, notifAction, "Perjalanan dinas perlu direvisi",
				orText(t.CatatanKeputusan, "Perbaiki pengajuan ke "+t.Tujuan+" lalu ajukan kembali."), link)
		case t.Status == model.TripStatusDitolak && u.now().Sub(at) <= notifResultAge:
			l.add("trip-rejected", t.ID, at, notifWarn, "Perjalanan dinas ditolak",
				orText(t.CatatanKeputusan, "Pengajuan ke "+t.Tujuan+" ditolak Kaprodi."), link)
		case t.Approved() && strings.TrimSpace(t.CatatanKelengkapan) != "":
			l.add("trip-incomplete", t.ID, at, notifAction, "Lengkapi laporan perjalanan dinas", t.CatatanKelengkapan, link)
		case t.Approved() && t.BatasLaporan != "" && t.BatasLaporan < today:
			l.add("trip-late", t.ID, at, notifWarn, "Laporan perjalanan dinas terlambat",
				fmt.Sprintf("Laporan perjalanan ke %s melewati batas %s.", t.Tujuan, dayText(t.BatasLaporan)), link)
		case t.Approved() && t.TanggalKembali < today:
			l.add("trip-report", t.ID, at, notifAction, "Kirim laporan perjalanan dinas",
				fmt.Sprintf("Laporan perjalanan ke %s ditunggu sampai %s.", t.Tujuan, dayText(t.BatasLaporan)), link)
		case t.Approved():
			l.add("trip-approved", t.ID, at, notifInfo, "Perjalanan dinas disetujui",
				fmt.Sprintf("Pengajuan ke %s disetujui Kaprodi.", t.Tujuan), link)
		}
	}
}

// budgetVersion adalah bagian versi RKA yang tersimpan bersama alur kerja dokumennya.
type budgetVersion struct {
	ID           string     `json:"id"`
	NomorVersi   int        `json:"nomor_versi"`
	Status       string     `json:"status"`
	DiajukanAt   *time.Time `json:"diajukan_at"`
	DitinjauAt   *time.Time `json:"ditinjau_at"`
	DiajukanOleh string     `json:"diajukan_oleh"`
}

// budgetVersions membaca versi dari alur kerja karena pengajuan Admin Prodi hanya mengubah status
// versinya; status dokumen baru berubah setelah Kaprodi mengesahkan.
func budgetVersions(d *model.RkaDocument) []budgetVersion {
	var wf struct {
		Versions []budgetVersion `json:"versions"`
	}
	if len(d.WorkflowState) == 0 || json.Unmarshal(d.WorkflowState, &wf) != nil {
		return nil
	}
	return wf.Versions
}

func (u *notificationUsecase) budgetsToApprove(l *notifList) {
	docs, err := u.src.Rka.FindAll()
	if err != nil {
		l.failed = true
		return
	}
	for _, d := range docs {
		if d.Status == model.BudgetStatusDitutup || d.Status == model.BudgetStatusArsip {
			continue
		}
		at, waiting := lastChange(d.UpdatedAt, d.CreatedAt), d.Status == model.BudgetStatusDiajukan
		for _, v := range budgetVersions(d) {
			if v.Status == string(model.BudgetStatusDiajukan) {
				waiting = true
				if v.DiajukanAt != nil {
					at = *v.DiajukanAt
				}
			}
		}
		if waiting {
			year := string(d.TahunAnggaran)
			l.add("rka-approve", d.ID, at, notifAction, "RKA menunggu persetujuan",
				"Versi RKA "+year+" sudah diajukan.", "/dashboard/rka/"+year)
		}
	}
}

func (u *notificationUsecase) budgetResults(l *notifList) {
	docs, err := u.src.Rka.FindAll()
	if err != nil {
		l.failed = true
		return
	}
	for _, d := range docs {
		for _, v := range budgetVersions(d) {
			if v.Status == string(model.BudgetStatusDisetujui) && v.DiajukanOleh != "" && recent(v.DitinjauAt, u.now()) {
				year := string(d.TahunAnggaran)
				l.add("rka-approved", v.ID, *v.DitinjauAt, notifInfo, "RKA disahkan",
					fmt.Sprintf("Kaprodi mengesahkan RKA %s versi %d.", year, v.NomorVersi), "/dashboard/rka/"+year)
			}
		}
	}
}

// ----- RPS dan evaluasi perkuliahan -----

// courseNames memetakan ID mata kuliah ke nama lengkapnya.
func (u *notificationUsecase) courseNames() map[string]string {
	names := map[string]string{}
	if u.src.References == nil {
		return names
	}
	courses, err := u.src.References.GetCourses()
	if err != nil {
		return names
	}
	for _, c := range courses {
		names[c.ID] = strings.TrimSpace(c.KodeMK + " " + c.NamaMK)
	}
	return names
}

func (u *notificationUsecase) classNames() map[string]string {
	names := map[string]string{}
	if u.src.References == nil {
		return names
	}
	classes, err := u.src.References.GetCourseClasses()
	if err != nil {
		return names
	}
	courses := u.courseNames()
	for _, c := range classes {
		names[c.ID] = fmt.Sprintf("%s kelas %s", orText(courses[c.CourseID], "mata kuliah"), c.KodeKelas)
	}
	return names
}

func (u *notificationUsecase) rpsByStatus(l *notifList, statuses ...model.RpsStatus) []*model.RpsSubmission {
	subs, err := u.src.Rps.FindAll("", "")
	if err != nil {
		l.failed = true
		return nil
	}
	var out []*model.RpsSubmission
	for _, s := range subs {
		if slices.Contains(statuses, s.Status) {
			row := *s
			out = append(out, &row)
		}
	}
	if len(out) > 0 {
		names := u.courseNames()
		for _, s := range out {
			s.CourseName = orText(names[s.CourseID], orText(s.CourseName, "mata kuliah"))
		}
	}
	return out
}

func (u *notificationUsecase) rpsToRatify(l *notifList) {
	for _, s := range u.rpsByStatus(l, model.RpsStatusDisetujuiGKM, model.RpsStatusDisetujui) {
		l.add("rps-ratify", s.ID, lastChange(s.UpdatedAt, s.CreatedAt), notifAction, "RPS menunggu pengesahan",
			"RPS "+s.CourseName+" sudah disetujui reviewer.", "/dashboard/rps/"+s.ID)
	}
}

func (u *notificationUsecase) rpsToAssign(l *notifList) {
	for _, s := range u.rpsByStatus(l, model.RpsStatusDiajukan) {
		l.add("rps-assign", s.ID, lastChange(s.UpdatedAt, s.CreatedAt), notifAction, "RPS menunggu penugasan reviewer",
			"RPS "+s.CourseName+" sudah diajukan dosen.", "/dashboard/rps/"+s.ID)
	}
}

func (u *notificationUsecase) myRps(l *notifList) {
	for _, s := range u.rpsByStatus(l, model.RpsStatusPerluRevisi, model.RpsStatusRevisi, model.RpsStatusDireview, model.RpsStatusSedangDireview,
		model.RpsStatusDisahkan, model.RpsStatusDisahkanKaprodi) {
		if s.Status == model.RpsStatusPerluRevisi || s.Status == model.RpsStatusRevisi {
			if s.Author(l.userID) {
				l.add("rps-revise", s.ID, lastChange(s.UpdatedAt, s.CreatedAt), notifAction, "RPS perlu direvisi",
					"Perbaiki RPS "+s.CourseName+" sesuai catatan reviewer.", "/dashboard/rps/"+s.ID)
			}
			continue
		}
		if s.Status == model.RpsStatusDisahkan || s.Status == model.RpsStatusDisahkanKaprodi {
			if s.Author(l.userID) && recent(s.DisahkanAt, u.now()) {
				l.add("rps-ratified", s.ID, *s.DisahkanAt, notifInfo, "RPS disahkan",
					"RPS "+s.CourseName+" sudah disahkan Kaprodi.", "/dashboard/rps/"+s.ID)
			}
			continue
		}
		detail, err := u.src.Rps.FindByID(s.ID)
		if err != nil || !detail.AwaitsReviewFrom(l.userID) || detail.Author(l.userID) {
			continue
		}
		l.add("rps-review", s.ID, lastChange(s.UpdatedAt, s.CreatedAt), notifAction, "Anda ditugaskan mereview RPS",
			"RPS "+s.CourseName+" menunggu hasil review Anda"+reviewDeadline(detail, l.userID)+".", "/dashboard/rps/review-saya")
	}
}

// reviewDeadline menulis tenggat telaah yang masih berjalan untuk reviewer ini.
func reviewDeadline(s *model.RpsSubmission, userID string) string {
	for _, r := range s.Reviews {
		if r.ReviewerID == userID && r.Status == "DITUGASKAN" && r.TenggatReview != "" {
			if t, err := time.Parse("2006-01-02", r.TenggatReview); err == nil {
				return " sebelum " + t.Format("02-01-2006")
			}
		}
	}
	return ""
}

func (u *notificationUsecase) evaluationsToReview(l *notifList) {
	evals, err := u.src.Evaluations.FindAll()
	if err != nil {
		l.failed = true
		return
	}
	classes := u.classNames()
	for _, e := range evals {
		if !e.IsSubmitted || isEvaluationReviewed(e.Status) {
			continue
		}
		l.add("eval-review", e.ID, lastChange(e.UpdatedAt, e.CreatedAt), notifAction, "Evaluasi perkuliahan perlu ditinjau",
			"Dosen pengampu sudah mengirim evaluasi "+orText(classes[e.CourseClassID], "kelas")+".", "/dashboard/evaluasi-perkuliahan/"+e.CourseClassID)
	}
}

func (u *notificationUsecase) myEvaluations(l *notifList) {
	evals, err := u.src.Evaluations.FindAll()
	if err != nil {
		l.failed = true
		return
	}
	var classes map[string]string
	for _, e := range evals {
		if e.DiisiOleh != l.userID || !isEvaluationReviewed(e.Status) || !recent(e.DitinjauAt, u.now()) {
			continue
		}
		if classes == nil {
			classes = u.classNames()
		}
		l.add("eval-reviewed", e.ID, *e.DitinjauAt, notifInfo, "Evaluasi perkuliahan sudah ditinjau",
			orText(e.CatatanGKM, "GKM sudah meninjau evaluasi "+orText(classes[e.CourseClassID], "kelas Anda")+"."), "/dashboard/evaluasi-perkuliahan/"+e.CourseClassID)
	}
}

// ----- Publikasi -----

func (u *notificationUsecase) publicationReviews(l *notifList) {
	reviews, err := u.src.Publications.GetReviews(l.userID)
	if err != nil {
		l.failed = true
		return
	}
	for _, r := range reviews {
		if r.Status != "DITUGASKAN" {
			continue
		}
		pesan := "Naskah publikasi menunggu review Anda."
		if pub, err := u.src.Publications.FindByID(r.PublicationID); err == nil {
			pesan = pub.Judul
		}
		if r.TenggatReview != "" {
			pesan = strings.TrimSuffix(pesan, ".") + ". Tenggat " + dayText(r.TenggatReview) + "."
		}
		l.add("pub-review", r.ID, r.CreatedAt, notifAction, "Anda ditugaskan mereview naskah", pesan, "/dashboard/publikasi/review-saya")
	}
}

func (u *notificationUsecase) publicationsToVerify(l *notifList) {
	queue, err := u.src.Publications.GetVerificationQueue(l.userID)
	if err != nil {
		l.failed = true
		return
	}
	for _, p := range queue {
		if p.Submitted() {
			l.add("pub-verify", p.ID, lastChange(p.UpdatedAt, p.CreatedAt), notifAction, "Publikasi menunggu verifikasi", p.Judul, "/dashboard/publikasi/verifikasi")
		}
	}
}

func (u *notificationUsecase) publicationResults(l *notifList) {
	pubs, _, err := u.src.Publications.FindAll("", "", 0, notifFetch, 0, l.userID)
	if err != nil {
		l.failed = true
		return
	}
	for _, p := range pubs {
		if !p.Author(l.userID) || !recent(p.DiverifikasiAt, u.now()) {
			continue
		}
		link := "/dashboard/publikasi/" + p.ID
		switch p.StatusVerifikasi {
		case "TERVERIFIKASI":
			l.add("pub-verified", p.ID, *p.DiverifikasiAt, notifInfo, "Publikasi terverifikasi", p.Judul, link)
		case "DITOLAK":
			l.add("pub-rejected", p.ID, *p.DiverifikasiAt, notifWarn, "Verifikasi publikasi ditolak", orText(p.CatatanVerifikasi, p.Judul), link)
		}
	}
}

// ----- Aduan: isi dan judul tidak pernah dimuat, cukup nomor dan kategorinya -----

func complaintText(c *model.Complaint) string {
	return fmt.Sprintf("Aduan %s, kategori %s.", orText(c.NomorAduan, "tanpa nomor"), strings.ToLower(strings.ReplaceAll(string(c.Kategori), "_", " ")))
}

func (u *notificationUsecase) newComplaints(l *notifList, v NotificationViewer) {
	list, _, err := u.src.Complaints.FindAll("", string(model.ComplaintStatusDiterima), nil, notifFetch, 0)
	if err != nil {
		l.failed = true
		return
	}
	for _, c := range list {
		if c.IsSensitif && !v.ViolenceHandler || !c.IsSensitif && v.Role == model.RolePetugasKekerasan {
			continue
		}
		kind, judul := "complaint-new", "Aduan baru perlu diverifikasi"
		if c.IsSensitif {
			kind, judul = "complaint-sensitive", "Aduan sensitif perlu diverifikasi"
		}
		l.add(kind, c.ID, c.CreatedAt, notifAction, judul, complaintText(c), "/dashboard/kelola/aduan/"+c.ID)
	}
}

func (u *notificationUsecase) escalatedComplaints(l *notifList) {
	list, _, err := u.src.Complaints.FindAll("", "", nil, notifFetch, 0)
	if err != nil {
		l.failed = true
		return
	}
	for _, c := range list {
		if !c.IsEscalatedKaprodi || c.Status == model.ComplaintStatusSelesai || c.Status == model.ComplaintStatusDitutup {
			continue
		}
		at := c.CreatedAt
		if c.EscalatedAt != nil {
			at = *c.EscalatedAt
		}
		l.add("complaint-escalated", c.ID, at, notifWarn, "Aduan melewati tenggat", complaintText(c), "/dashboard/kelola/aduan/"+c.ID)
	}
}

func (u *notificationUsecase) myDispositions(l *notifList) {
	list, err := u.src.Complaints.FindMyDispositions(l.userID)
	if err != nil {
		l.failed = true
		return
	}
	for _, c := range list {
		if c.Status == model.ComplaintStatusSelesai || c.Status == model.ComplaintStatusDitutup {
			continue
		}
		at, pesan := lastChange(c.UpdatedAt, c.CreatedAt), complaintText(c)
		for _, d := range c.Dispositions {
			if d.KepadaPetugasID == l.userID && d.Status == "AKTIF" {
				at = d.CreatedAt
				if d.DeadlineTindakLanjut != nil {
					pesan = complaintText(c) + " Tenggat " + d.DeadlineTindakLanjut.Format("02-01-2006") + "."
				}
			}
		}
		l.add("complaint-task", c.ID, at, notifAction, "Aduan ditugaskan kepada Anda", pesan, "/dashboard/kelola/aduan/tugas-saya")
	}
}

// ----- Kepuasan mitra -----

func (u *notificationUsecase) partnerInvitations(l *notifList, role model.Role) {
	invitations, err := u.src.Surveys.FindInvitations()
	if err != nil {
		l.failed = true
		return
	}
	surveys, err := u.src.Surveys.FindSurveys()
	if err != nil {
		l.failed = true
		return
	}
	scope := &surveyUsecase{repo: u.src.Surveys}
	inScope := make(map[string]bool, len(surveys))
	for _, s := range surveys {
		inScope[s.ID] = scope.CheckProgramScope(s.Program, role) == nil
	}
	remindAfter := repository.SettingDays(u.src.Settings, model.SettingSurveyReminderDays)
	const link = "/dashboard/kepuasan-mitra/pengiriman"
	for _, inv := range invitations {
		if !inScope[inv.SurveyID] || inv.IsCompleted || inv.Status == invitationFilled || inv.Status == invitationCancelled {
			continue
		}
		name := orText(inv.NamaPembimbing, inv.EmailTujuan)
		remindAt := inv.CreatedAt.AddDate(0, 0, remindAfter)
		switch {
		case invitationLapsed(inv):
			at := inv.CreatedAt
			if inv.ExpiredAt != nil {
				at = *inv.ExpiredAt
			}
			l.add("invite-expired", inv.ID, at, notifWarn, "Tautan kuesioner kedaluwarsa", "Kirim ulang tautan untuk "+name+".", link)
		case inv.Status == "" || inv.Status == invitationCreated:
			l.add("invite-send", inv.ID, inv.CreatedAt, notifAction, "Undangan mitra belum dikirim", "Tautan kuesioner untuk "+name+" belum dikirim.", link)
		case !u.now().Before(remindAt):
			l.add("invite-remind", inv.ID, remindAt, notifAction, "Kuesioner mitra belum diisi",
				fmt.Sprintf("%s belum mengisi lebih dari %d hari. Kirim pengingat.", name, remindAfter), link)
		}
	}
}
