package usecase

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/pkg/parallel"
)

// DashboardUsecase menyusun beranda satu peran untuk fitur mutu dan tata kelola.
// Peran yang memegang beberapa jabatan memanggilnya sekali untuk tiap peran.
type DashboardUsecase interface {
	Overview(viewer NotificationViewer) *model.DashboardOverview
}

type dashboardUsecase struct {
	src   NotificationSources
	tasks *notificationUsecase
	now   func() time.Time
}

func NewDashboardUsecase(src NotificationSources) DashboardUsecase {
	return &dashboardUsecase{src: src, tasks: &notificationUsecase{src: src, now: time.Now}, now: time.Now}
}

func (u *dashboardUsecase) Overview(v NotificationViewer) *model.DashboardOverview {
	out := newOverview(v.Role)
	var found *notifList
	parallel.Run(u.src.Concurrent,
		func() { found = u.tasks.collect(v) },
		func() { out.Ringkasan = u.metrics(v) },
	)
	out.TidakLengkap = found.failed
	for _, n := range found.items {
		// Pengajuan yang ditolak sudah final; hasilnya cukup di notifikasi, bukan daftar tugas.
		if n.Tipe != notifInfo && !strings.HasPrefix(n.ID, "trip-rejected:") {
			out.Tugas = append(out.Tugas, model.DashboardTask{
				ID: n.ID, Judul: n.Judul, Pesan: n.Pesan, Tipe: n.Tipe, Tautan: n.LinkTerkait, Sejak: n.CreatedAt,
			})
		}
	}
	sortTasks(out.Tugas)
	for _, m := range out.Ringkasan {
		out.TidakLengkap = out.TidakLengkap || m.Keterangan == metricFailed
	}
	return out
}

func (u *dashboardUsecase) metrics(v NotificationViewer) []model.DashboardMetric {
	mine := func(read func(string) model.DashboardMetric) metricReader {
		return func() model.DashboardMetric { return headline(read(v.UserID)) }
	}
	score := func() model.DashboardMetric { return headline(u.partnerScore(v.Role)) }
	switch v.Role {
	case model.RoleKaprodi:
		return u.read(score, top(u.ratifiedRps), top(u.budgetUse), top(u.openComplaints),
			u.publications, u.activeTrips, u.submittedEvaluations)
	case model.RoleGKM:
		return u.read(top(u.ratifiedRps), top(u.submittedEvaluations))
	case model.RoleAdminProdi:
		return u.read(top(u.activeTrips), top(u.budgetUse))
	case model.RoleDosen:
		return u.read(mine(u.myPublications), mine(u.ownRps), mine(u.ownTrips), mine(u.ownEvaluations))
	case model.RoleDosenVerifikator:
		return u.read(mine(u.assignedPublications))
	case model.RolePengelolaAduan, model.RolePetugasKekerasan:
		return u.read(top(u.openComplaints))
	case model.RoleKoordKP_PSI_PDLK, model.RoleKoordKP, model.RoleKoordPSI, model.RoleKoordPDLK:
		var first, rest []model.DashboardMetric
		parallel.Run(u.src.Concurrent, func() { first = u.read(score) }, func() { rest = u.surveyWork(v.Role) })
		return append(first, rest...)
	case model.RoleMahasiswa:
		return u.read(mine(u.myPublications))
	}
	return []model.DashboardMetric{}
}

type metricReader = func() model.DashboardMetric

// read menghitung tiap angka, bersamaan bila boleh, dengan urutan tampil yang tetap.
func (u *dashboardUsecase) read(readers ...metricReader) []model.DashboardMetric {
	out := make([]model.DashboardMetric, len(readers))
	jobs := make([]func(), len(readers))
	for i, read := range readers {
		jobs[i] = func() { out[i] = read() }
	}
	parallel.Run(u.src.Concurrent, jobs...)
	return out
}

// ----- Pembantu bersama -----

const metricFailed = "Data belum dapat dimuat"

func newOverview(role model.Role) *model.DashboardOverview {
	return &model.DashboardOverview{Peran: role, PeranDimiliki: []model.Role{}, Tugas: []model.DashboardTask{}, Ringkasan: []model.DashboardMetric{}}
}

// sortTasks mendahulukan yang sudah lewat tenggat atau bermasalah, lalu yang paling lama menunggu.
func sortTasks(tasks []model.DashboardTask) {
	sort.SliceStable(tasks, func(i, j int) bool {
		if a, b := tasks[i].Tipe == notifWarn, tasks[j].Tipe == notifWarn; a != b {
			return a
		}
		return tasks[i].Sejak.Before(tasks[j].Sejak)
	})
}

func newMetric(kunci, label, tautan string) model.DashboardMetric {
	return model.DashboardMetric{Kunci: kunci, Label: label, Tautan: tautan, Keterangan: metricFailed}
}

func headline(m model.DashboardMetric) model.DashboardMetric {
	m.Utama = true
	return m
}

func top(read metricReader) metricReader {
	return func() model.DashboardMetric { return headline(read()) }
}

func withCount(m model.DashboardMetric, value int, note string) model.DashboardMetric {
	n := float64(value)
	m.Nilai, m.Keterangan = &n, note
	return m
}

func withShare(m model.DashboardMetric, label string, part, total int) model.DashboardMetric {
	if total > 0 {
		pct := float64(part) * 100 / float64(total)
		m.Capaian, m.LabelCapaian = &pct, label
	}
	return m
}

// rupiahText menulis nominal dengan pemisah ribuan titik.
func rupiahText(value float64) string {
	digits := strconv.FormatInt(int64(value), 10)
	for i := len(digits) - 3; i > 0; i -= 3 {
		digits = digits[:i] + "." + digits[i:]
	}
	return "Rp" + digits
}

// ----- Angka tingkat prodi -----

func (u *dashboardUsecase) partnerScore(role model.Role) model.DashboardMetric {
	m := newMetric("kepuasan-mitra", "Kepuasan Mitra", "/dashboard/kepuasan-mitra")
	score, err := NewSurveyUsecase(u.src.Surveys).GetSatisfaction(role)
	if err != nil {
		return m
	}
	m.Satuan = "SKOR"
	if m.Keterangan = "Belum ada responden"; score.Responden > 0 {
		pct := min(100, score.Skor*20)
		m.Nilai, m.Capaian, m.LabelCapaian = &score.Skor, &pct, "Kepuasan mitra (dari skor 5)"
		m.Keterangan = fmt.Sprintf("%d responden", score.Responden)
	}
	return m
}

func (u *dashboardUsecase) ratifiedRps() model.DashboardMetric {
	m := newMetric("rps", "RPS Disahkan", "/dashboard/rps")
	subs, err := u.src.Rps.FindAll("", "")
	if err != nil {
		return m
	}
	done := countRows(subs, ratified)
	return withShare(withCount(m, done, fmt.Sprintf("Dari %d dokumen", len(subs))), "RPS disahkan", done, len(subs))
}

func ratified(s *model.RpsSubmission) bool {
	return s.Status == model.RpsStatusDisahkan || s.Status == model.RpsStatusDisahkanKaprodi
}

// budgetUse memakai RKA tahun berjalan; bila belum ada, RKA terbaru yang tersimpan.
func (u *dashboardUsecase) budgetUse() model.DashboardMetric {
	m := newMetric("rka", "Serapan RKA", "/dashboard/rka")
	year := u.now().Format("2006")
	var pagu, used float64
	if s, err := u.src.Rka.GetSerapan(year); err == nil {
		pagu, used = s.PaguTotal, s.PersentaseSerapan
	} else {
		docs, err := u.src.Rka.FindAll()
		if err != nil {
			return m
		}
		if len(docs) == 0 {
			m.Keterangan = "Belum ada RKA"
			return m
		}
		year, pagu, used = string(docs[0].TahunAnggaran), docs[0].PaguTotal, docs[0].PersentaseSerapan
	}
	m.Label += " " + year
	m.Nilai, m.Satuan, m.Keterangan = &used, "PERSEN", "Pagu "+rupiahText(pagu)
	m.Capaian, m.LabelCapaian = &used, m.Label
	return m
}

func (u *dashboardUsecase) openComplaints() model.DashboardMetric {
	m := newMetric("aduan", "Aduan Terbuka", "/dashboard/kelola/aduan")
	recap, err := u.src.Complaints.GetRecap()
	if err != nil {
		return m
	}
	m = withCount(m, recap.TotalAduan-recap.TotalSelesai, fmt.Sprintf("Dari %d aduan", recap.TotalAduan))
	return withShare(m, "Aduan selesai", recap.TotalSelesai, recap.TotalAduan)
}

func (u *dashboardUsecase) publications() model.DashboardMetric {
	m := newMetric("publikasi", "Publikasi Ilmiah", "/dashboard/publikasi")
	recap, err := u.src.Publications.GetRecap()
	if err != nil {
		return m
	}
	return withCount(m, recap.TotalPublikasi, fmt.Sprintf("%d menunggu verifikasi", recap.MenungguVerifikasi))
}

func (u *dashboardUsecase) activeTrips() model.DashboardMetric {
	m := newMetric("perjalanan", "Perjalanan Diproses", "/dashboard/perjalanan-dinas")
	recap, err := u.src.Trips.GetRecap()
	if err != nil {
		return m
	}
	active := recap.StatusDistribusi[string(model.TripStatusDiajukan)] +
		recap.StatusDistribusi[string(model.TripStatusDisetujui)] +
		recap.StatusDistribusi[string(model.TripStatusDisetujuiKaprodi)] +
		recap.StatusDistribusi[string(model.TripStatusDilaporkan)]
	m = withCount(m, active, fmt.Sprintf("Dari %d perjalanan", recap.TotalPerjalanan))
	return withShare(m, "Perjalanan selesai", recap.TotalSelesai, recap.TotalPerjalanan)
}

func (u *dashboardUsecase) submittedEvaluations() model.DashboardMetric {
	m := newMetric("evaluasi", "Evaluasi Terkirim", "/dashboard/evaluasi-perkuliahan")
	recap, err := u.src.Evaluations.GetRecap()
	if err != nil {
		return m
	}
	m.Satuan = "PERSEN"
	if recap.TotalKelas == 0 {
		m.Keterangan = "Belum ada evaluasi"
		return m
	}
	m.Nilai, m.Keterangan = &recap.PersentaseSubmitted, fmt.Sprintf("%d kelas belum mengisi", recap.BelumMengisi)
	m.Capaian, m.LabelCapaian = &recap.PersentaseSubmitted, "Evaluasi terkirim"
	return m
}

func (u *dashboardUsecase) surveyWork(role model.Role) []model.DashboardMetric {
	templates := newMetric("instrumen", "Instrumen Aktif", "/dashboard/kepuasan-mitra/instrumen")
	waiting := newMetric("undangan", "Kuesioner Belum Diisi", "/dashboard/kepuasan-mitra/pengiriman")
	surveys, err := u.src.Surveys.FindSurveys()
	if err != nil {
		return []model.DashboardMetric{headline(templates), headline(waiting)}
	}
	scope := &surveyUsecase{repo: u.src.Surveys}
	inScope := map[string]bool{}
	active := 0
	for _, s := range surveys {
		if scope.CheckProgramScope(s.Program, role) != nil {
			continue
		}
		inScope[s.ID] = true
		if s.Status == "AKTIF" {
			active++
		}
	}
	templates = withCount(templates, active, fmt.Sprintf("Dari %d instrumen", len(inScope)))
	if invitations, err := u.src.Surveys.FindInvitations(); err == nil {
		sent, filled := 0, 0
		for _, inv := range invitations {
			if !inScope[inv.SurveyID] || inv.Status == invitationCancelled {
				continue
			}
			sent++
			if inv.IsCompleted || inv.Status == invitationFilled {
				filled++
			}
		}
		waiting = withShare(withCount(waiting, sent-filled, fmt.Sprintf("Dari %d undangan", sent)), "Kuesioner terisi", filled, sent)
	}
	return []model.DashboardMetric{headline(templates), headline(waiting)}
}

// ----- Angka milik sendiri -----

func countRows[T any](rows []T, match func(T) bool) int {
	n := 0
	for _, row := range rows {
		if match(row) {
			n++
		}
	}
	return n
}

func (u *dashboardUsecase) visiblePublications(userID string, match func(*model.Publication) bool) ([]*model.Publication, error) {
	pubs, _, err := u.src.Publications.FindAll("", "", 0, notifFetch, 0, userID)
	if err != nil {
		return nil, err
	}
	var out []*model.Publication
	for _, p := range pubs {
		if match(p) {
			out = append(out, p)
		}
	}
	return out, nil
}

func verified(p *model.Publication) bool { return p.StatusVerifikasi == "TERVERIFIKASI" }

func (u *dashboardUsecase) myPublications(userID string) model.DashboardMetric {
	m := newMetric("publikasi-saya", "Publikasi Saya", "/dashboard/publikasi")
	pubs, err := u.visiblePublications(userID, func(p *model.Publication) bool { return p.CreatedBy == userID || p.Author(userID) })
	if err != nil {
		return m
	}
	done := countRows(pubs, verified)
	return withShare(withCount(m, len(pubs), fmt.Sprintf("%d terverifikasi", done)), "Publikasi terverifikasi", done, len(pubs))
}

func (u *dashboardUsecase) assignedPublications(userID string) model.DashboardMetric {
	m := newMetric("verifikasi-publikasi", "Verifikasi Publikasi", "/dashboard/publikasi/verifikasi")
	pubs, err := u.visiblePublications(userID, func(p *model.Publication) bool { return p.VerifikatorID == userID && p.Submitted() })
	if err != nil {
		return m
	}
	waiting := countRows(pubs, func(p *model.Publication) bool { return p.StatusVerifikasi == "MENUNGGU" })
	m = withCount(m, waiting, fmt.Sprintf("Menunggu, dari %d naskah", len(pubs)))
	return withShare(m, "Publikasi selesai diperiksa", len(pubs)-waiting, len(pubs))
}

func (u *dashboardUsecase) ownRps(userID string) model.DashboardMetric {
	m := newMetric("rps-saya", "RPS Saya", "/dashboard/rps")
	subs, err := u.src.Rps.FindAll("", "")
	if err != nil {
		return m
	}
	total, done := 0, 0
	for _, s := range subs {
		if s.Author(userID) {
			total++
			if ratified(s) {
				done++
			}
		}
	}
	return withShare(withCount(m, total, fmt.Sprintf("%d disahkan", done)), "RPS saya disahkan", done, total)
}

func (u *dashboardUsecase) ownTrips(userID string) model.DashboardMetric {
	m := newMetric("perjalanan-saya", "Perjalanan Saya", "/dashboard/perjalanan-dinas")
	trips, _, err := u.src.Trips.FindAll("", userID, notifFetch, 0)
	if err != nil {
		return m
	}
	done := countRows(trips, func(t *model.TravelOrder) bool { return t.Status == model.TripStatusSelesai })
	return withShare(withCount(m, len(trips), fmt.Sprintf("%d selesai", done)), "Perjalanan saya selesai", done, len(trips))
}

func (u *dashboardUsecase) ownEvaluations(userID string) model.DashboardMetric {
	m := newMetric("evaluasi-saya", "Evaluasi Kelas Saya", "/dashboard/evaluasi-perkuliahan")
	evals, err := u.src.Evaluations.FindAll()
	if err != nil {
		return m
	}
	total, sent := 0, 0
	for _, e := range evals {
		if e.DiisiOleh == userID {
			total++
			if e.IsSubmitted {
				sent++
			}
		}
	}
	return withShare(withCount(m, total, fmt.Sprintf("%d terkirim", sent)), "Evaluasi saya terkirim", sent, total)
}
