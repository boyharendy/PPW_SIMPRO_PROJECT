package usecase

import (
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

// StudentAffairsSources adalah repositori fitur kemahasiswaan. Beranda hanya membacanya.
type StudentAffairsSources struct {
	Perwalian   repository.PerwalianRepository
	Beasiswa    repository.BeasiswaRepository
	Pelanggaran repository.PelanggaranRepository
	Ukm         repository.UkmRepository
	Himpunan    repository.HimpunanRepository
	Sertifikat  repository.SertifikatRepository
}

// StudentAffairsViewer: NIM hanya terisi untuk peran yang dibatasi ke datanya sendiri.
type StudentAffairsViewer struct {
	UserID string
	Role   model.Role
	NIM    string
}

type StudentAffairsDashboard interface {
	Overview(viewer StudentAffairsViewer) *model.DashboardOverview
	Notifications(viewer StudentAffairsViewer) *model.NotificationFeed
}

type studentAffairsDashboard struct {
	src StudentAffairsSources
	now func() time.Time
}

func NewStudentAffairsDashboard(src StudentAffairsSources) StudentAffairsDashboard {
	return &studentAffairsDashboard{src: src, now: time.Now}
}

// affairsPart adalah hasil satu fitur; tiap fitur dimuat sendiri supaya kegagalannya tidak menular.
type affairsPart struct {
	tasks   []model.DashboardTask
	results []model.DashboardTask // hasil keputusan, hanya untuk notifikasi
	metrics []model.DashboardMetric
	failed  bool
}

func (p *affairsPart) add(kind, id string, at time.Time, tipe, judul, pesan, link string) {
	p.tasks = append(p.tasks, model.DashboardTask{ID: kind + ":" + id, Judul: judul, Pesan: pesan, Tipe: tipe, Tautan: link, Sejak: at})
}

// result mencatat keputusan yang baru diterima pengguna; keputusan lama tidak lagi menjadi berita.
func (p *affairsPart) result(kind, id string, at *time.Time, now time.Time, tipe, judul, pesan, link string) {
	if recent(at, now) {
		p.results = append(p.results, model.DashboardTask{ID: kind + ":" + id, Judul: judul, Pesan: pesan, Tipe: tipe, Tautan: link, Sejak: *at})
	}
}

func (p *affairsPart) fail(m model.DashboardMetric) {
	p.failed = true
	p.metrics = append(p.metrics, m)
}

func (u *studentAffairsDashboard) Overview(v StudentAffairsViewer) *model.DashboardOverview {
	out := newOverview(v.Role)
	for _, p := range u.load(v) {
		out.Tugas = append(out.Tugas, p.tasks...)
		out.Ringkasan = append(out.Ringkasan, p.metrics...)
		out.TidakLengkap = out.TidakLengkap || p.failed
	}
	sortTasks(out.Tugas)
	return out
}

func (u *studentAffairsDashboard) Notifications(v StudentAffairsViewer) *model.NotificationFeed {
	items, failed := []*model.Notification{}, false
	for _, p := range u.load(v) {
		failed = failed || p.failed
		for _, t := range slices.Concat(p.tasks, p.results) {
			items = append(items, &model.Notification{
				ID: notifKey(t.ID, t.Sejak), UserID: v.UserID, Judul: t.Judul, Pesan: t.Pesan, Tipe: t.Tipe, LinkTerkait: t.Tautan, CreatedAt: t.Sejak,
			})
		}
	}
	sortNewest(items)
	return newFeed(v.Role, items, failed)
}

func (u *studentAffairsDashboard) load(v StudentAffairsViewer) []affairsPart {
	loaders := u.loaders(v.Role)
	parts := make([]affairsPart, len(loaders))
	var wg sync.WaitGroup
	for i, load := range loaders {
		wg.Add(1)
		go func() {
			defer wg.Done()
			// Panic di goroutine ini tidak tertangkap middleware dan akan mematikan server.
			defer func() {
				if recover() != nil {
					parts[i] = affairsPart{failed: true}
				}
			}()
			load(v, &parts[i])
		}()
	}
	wg.Wait()
	return parts
}

// loaders mengikuti hak baca tiap peran di router. Admin Prodi sengaja tidak mendapat data pelanggaran.
func (u *studentAffairsDashboard) loaders(role model.Role) []func(StudentAffairsViewer, *affairsPart) {
	type list = []func(StudentAffairsViewer, *affairsPart)
	switch role {
	case model.RoleKaprodi:
		return list{u.classReports, u.scholarships, u.violations, u.ukm, u.himpunan, u.certificates}
	case model.RoleAdminProdi:
		return list{u.scholarships, u.ukm, u.certificates}
	case model.RoleDosen:
		return list{u.violations, u.ukm, u.certificates}
	case model.RoleDosenWali:
		return list{u.classReports, u.violations, u.certificates}
	case model.RoleDosenVerifikator:
		return list{u.workLogs, u.violations, u.certificates}
	case model.RoleDosenPembina:
		return list{u.mentoredUkm}
	case model.RoleKetuaKelas:
		return list{u.classReports}
	case model.RolePengurusHimpunan, model.RoleHimpunan:
		return list{u.himpunan}
	case model.RoleMahasiswa:
		return list{u.myScholarship, u.mySanctions, u.myCertificates, u.myUkm}
	}
	return nil
}

// assignedTo: data tanpa penanggung jawab boleh ditangani siapa pun yang memegang perannya.
func noteOr(note *string, fallback string) string {
	if note == nil {
		return fallback
	}
	return orText(*note, fallback)
}

// ----- Perwalian -----

func (u *studentAffairsDashboard) classReports(v StudentAffairsViewer, p *affairsPart) {
	const link = "/dashboard/perwalian"
	m := newMetric("perwalian", "Laporan Perwalian", link)
	m.Utama = v.Role != model.RoleKaprodi
	reports, err := u.src.Perwalian.FindAllClassReports("", "")
	if err != nil {
		p.fail(m)
		return
	}
	total, waiting, done := 0, 0, 0
	for _, r := range reports {
		if v.Role == model.RoleKetuaKelas && r.KetuaKelasNIM != v.NIM || v.Role == model.RoleDosenWali && !CanDosenWaliHandle(r, v.UserID) {
			continue
		}
		// Draf tetap milik Ketua Kelas sampai dikirim, sama seperti di halaman Laporan Perwalian.
		if v.Role == model.RoleDosenWali && (r.Status == "BELUM" || r.Status == "DRAF") {
			continue
		}
		total++
		at, class := lastChange(r.UpdatedAt, r.CreatedAt), "Kelas "+r.Kelas+", "+r.TahunAkademik+"."
		if v.Role == model.RoleKaprodi && (r.DosenWaliID == nil || strings.TrimSpace(*r.DosenWaliID) == "") {
			p.add("class-unassigned", r.ID, at, notifAction, "Laporan perwalian belum ada Dosen Wali", class, link)
		}
		if r.PengingatTerakhirAt != nil && r.Status != "TERVERIFIKASI" &&
			(v.Role == model.RoleDosenWali && r.Status == "TERKIRIM" || v.Role == model.RoleKetuaKelas && r.Status != "TERKIRIM") {
			p.add("class-reminder", r.ID, *r.PengingatTerakhirAt, notifAction, "Pengingat laporan perwalian",
				fmt.Sprintf("%s mengingatkan laporan kelas %s, %s.", noteOr(r.PengingatOleh, "Pengelola perwalian"), r.Kelas, r.TahunAkademik), link)
		}
		switch r.Status {
		case "TERKIRIM":
			waiting++
			if v.Role == model.RoleDosenWali {
				p.add("class-report", r.ID, at, notifAction, "Laporan perwalian perlu diverifikasi", class, link)
			}
		case "TERVERIFIKASI":
			done++
			if v.Role == model.RoleKetuaKelas {
				p.result("class-verified", r.ID, r.DiverifikasiAt, u.now(), notifInfo, "Laporan perwalian terverifikasi", noteOr(r.CatatanVerifikasiDosen, class), link)
			}
		case "REVISI":
			if v.Role == model.RoleKetuaKelas {
				p.add("class-revise", r.ID, at, notifAction, "Laporan perwalian perlu direvisi", noteOr(r.CatatanVerifikasiDosen, class), link)
			}
		default:
			if v.Role == model.RoleKetuaKelas {
				p.add("class-draft", r.ID, at, notifAction, "Laporan perwalian belum dikirim", class, link)
			}
		}
	}
	m = withCount(m, total, fmt.Sprintf("%d menunggu verifikasi", waiting))
	p.metrics = append(p.metrics, withShare(m, "Laporan perwalian terverifikasi", done, total))
}

// ----- Beasiswa -----

func (u *studentAffairsDashboard) scholarships(v StudentAffairsViewer, p *affairsPart) {
	m := newMetric("beasiswa", "Penerima Beasiswa", "/dashboard/beasiswa")
	m.Utama = v.Role == model.RoleAdminProdi
	recipients, err := u.src.Beasiswa.FindAllRecipients("")
	if err != nil {
		p.fail(m)
		return
	}
	active, risky, unassigned := 0, 0, 0
	for _, r := range recipients {
		if r.Status != "AKTIF" {
			continue
		}
		active++
		if r.IsBerisiko {
			risky++
		}
		if r.DosenVerifikatorID == nil || strings.TrimSpace(*r.DosenVerifikatorID) == "" {
			unassigned++
			if v.Role == model.RoleKaprodi {
				at := lastChange(r.UpdatedAt, r.CreatedAt)
				p.add("sch-unassigned", r.ID, at, notifAction, "Penerima beasiswa belum ada verifikator",
					r.MahasiswaNama+" ("+r.MahasiswaNIM+") - "+r.JenisBeasiswa+".", "/dashboard/beasiswa")
			}
		}
	}
	desc := fmt.Sprintf("Aktif, %d berisiko kurang jam", risky)
	if unassigned > 0 && (v.Role == model.RoleKaprodi || v.Role == model.RoleAdminProdi) {
		desc = fmt.Sprintf("%s, %d belum ada verifikator", desc, unassigned)
	}
	p.metrics = append(p.metrics, withCount(m, active, desc))
}

func (u *studentAffairsDashboard) workLogs(v StudentAffairsViewer, p *affairsPart) {
	const link = "/dashboard/beasiswa/verifikasi"
	m := headline(newMetric("jam-karya", "Verifikasi Jam Karya", link))
	logs, err := u.src.Beasiswa.FindAllWorkLogs("", "", "")
	if err != nil {
		p.fail(m)
		return
	}
	recipients, err := u.src.Beasiswa.FindAllRecipients("")
	if err != nil {
		p.fail(m)
		return
	}
	// Verifikator ditetapkan pada penerima beasiswanya, bukan pada tiap catatan jam.
	mine := map[string]bool{}
	for _, r := range recipients {
		mine[r.ID] = verifierCanHandle(r, v.UserID)
	}
	total, waiting := 0, 0
	for _, l := range logs {
		if !mine[l.PenerimaID] {
			continue
		}
		total++
		if l.Status == "MENUNGGU" {
			waiting++
			p.add("work-log", l.ID, l.CreatedAt, notifAction, "Jam karya beasiswa menunggu verifikasi",
				fmt.Sprintf("%s, %d jam pada %s.", l.MahasiswaNama, l.JumlahJam, dayText(l.TanggalKegiatan)), link)
		}
	}
	m = withCount(m, waiting, fmt.Sprintf("Menunggu, dari %d catatan", total))
	p.metrics = append(p.metrics, withShare(m, "Jam karya selesai diperiksa", total-waiting, total))
}

func (u *studentAffairsDashboard) myScholarship(v StudentAffairsViewer, p *affairsPart) {
	const link = "/dashboard/beasiswa/jam-karya"
	m := headline(newMetric("jam-karya-saya", "Jam Karya Beasiswa", link))
	recipients, err := u.src.Beasiswa.FindAllRecipients("")
	if err != nil {
		p.fail(m)
		return
	}
	hours, required := 0, 0
	for _, r := range recipients {
		if r.MahasiswaNIM == v.NIM && r.Status == "AKTIF" {
			hours += r.JamTerverifikasi
			required += r.KewajibanJam
		}
	}
	if required > 0 {
		m = withCount(m, hours, fmt.Sprintf("Dari %d jam wajib", required))
		p.metrics = append(p.metrics, withShare(m, "Jam karya terpenuhi", min(hours, required), required))
	}
	logs, err := u.src.Beasiswa.FindAllWorkLogs("", v.NIM, "")
	if err != nil {
		p.failed = true
		return
	}
	for _, l := range logs {
		switch l.Status {
		case "DITOLAK":
			p.add("work-log-rejected", l.ID, lastChange(l.UpdatedAt, l.CreatedAt), notifAction, "Catatan jam karya perlu diperbaiki",
				noteOr(l.CatatanVerifikator, "Perbaiki catatan tanggal "+dayText(l.TanggalKegiatan)+"."), link)
		case "TERVERIFIKASI":
			p.result("work-log-verified", l.ID, l.DiverifikasiAt, u.now(), notifInfo, "Jam karya terverifikasi",
				fmt.Sprintf("%d jam pada %s sudah dihitung.", l.JumlahJam, dayText(l.TanggalKegiatan)), link)
		}
	}
}

// ----- Pelanggaran dan sanksi sosial -----

func (u *studentAffairsDashboard) violations(v StudentAffairsViewer, p *affairsPart) {
	m := newMetric("pelanggaran", "Sanksi Berjalan", "/dashboard/pelanggaran")
	m.Utama = v.Role == model.RoleDosenWali || v.Role == model.RoleDosenVerifikator
	list, err := u.src.Pelanggaran.FindAllViolations("", "")
	if err != nil {
		p.fail(m)
		return
	}
	mine := map[string]bool{}
	running := 0
	for _, x := range list {
		if !CanSeeViolation(x, ViolationActor{Role: v.Role, UserID: v.UserID}) {
			continue
		}
		mine[x.ID] = true
		if x.StatusSanksi != "SELESAI" {
			running++
		}
	}
	p.metrics = append(p.metrics, withCount(m, running, fmt.Sprintf("Dari %d pelanggaran", len(mine))))
	if v.Role != model.RoleDosenWali && v.Role != model.RoleDosenVerifikator {
		return
	}
	logs, err := u.src.Pelanggaran.FindAllSanctionLogs("", "", "MENUNGGU")
	if err != nil {
		p.failed = true
		return
	}
	for _, l := range logs {
		if mine[l.ViolationID] {
			p.add("sanction-log", l.ID, l.CreatedAt, notifAction, "Pelaksanaan sanksi sosial menunggu verifikasi",
				fmt.Sprintf("%s, %d jam pada %s.", l.MahasiswaNama, l.DurasiJam, dayText(l.Tanggal)), "/dashboard/pelanggaran/verifikasi")
		}
	}
}

func (u *studentAffairsDashboard) mySanctions(v StudentAffairsViewer, p *affairsPart) {
	const link = "/dashboard/pelanggaran/sanksi-saya"
	list, err := u.src.Pelanggaran.FindAllViolations(v.NIM, "")
	if err != nil {
		p.failed = true
		return
	}
	done, required := 0, 0
	for _, x := range list {
		if x.StatusSanksi == "SELESAI" {
			continue
		}
		done += x.JamSanksiTerpenuhi
		required += x.TotalJamSanksi
		p.add("sanction", x.ID, x.CreatedAt, notifAction, "Sanksi sosial belum selesai",
			fmt.Sprintf("%d dari %d jam sudah terpenuhi.", x.JamSanksiTerpenuhi, x.TotalJamSanksi), link)
	}
	if required > 0 {
		m := withCount(newMetric("sanksi-saya", "Jam Sanksi Sosial", link), done, fmt.Sprintf("Dari %d jam", required))
		p.metrics = append(p.metrics, withShare(m, "Sanksi sosial terpenuhi", min(done, required), required))
	}
	logs, err := u.src.Pelanggaran.FindAllSanctionLogs("", v.NIM, "")
	if err != nil {
		p.failed = true
		return
	}
	for _, l := range logs {
		detail := fmt.Sprintf("%d jam pada %s.", l.DurasiJam, dayText(l.Tanggal))
		switch l.Status {
		case "TERVERIFIKASI":
			p.result("sanction-log-verified", l.ID, l.DiverifikasiAt, u.now(), notifInfo, "Pelaksanaan sanksi sosial terverifikasi", detail, link)
		case "DITOLAK":
			p.result("sanction-log-rejected", l.ID, l.DiverifikasiAt, u.now(), notifWarn, "Pelaksanaan sanksi sosial ditolak", noteOr(l.CatatanVerifikator, detail), link)
		}
	}
}

// ----- UKM -----

func (u *studentAffairsDashboard) ukm(_ StudentAffairsViewer, p *affairsPart) {
	m := newMetric("ukm", "UKM Aktif", "/dashboard/ukm")
	dirs, err := u.src.Ukm.FindAllDirectories("", "")
	if err != nil {
		p.fail(m)
		return
	}
	active := countRows(dirs, func(d *model.UkmDirectory) bool { return d.StatusAktif == "AKTIF" })
	members, err := u.src.Ukm.FindAllMemberships("", "", "MENUNGGU")
	if err != nil {
		p.fail(m)
		return
	}
	p.metrics = append(p.metrics, withCount(m, active, fmt.Sprintf("%d pendaftaran menunggu", len(members))))
}

func (u *studentAffairsDashboard) mentoredUkm(v StudentAffairsViewer, p *affairsPart) {
	const link = "/dashboard/ukm/keanggotaan"
	m := headline(newMetric("ukm-binaan", "UKM Binaan", "/dashboard/ukm"))
	joined := headline(newMetric("anggota-ukm", "Anggota Terverifikasi", link))
	dirs, err := u.src.Ukm.FindAllDirectories("", "")
	if err != nil {
		p.fail(m)
		return
	}
	mine := map[string]bool{}
	for _, d := range dirs {
		// UKM tanpa pembina tidak bisa diverifikasi siapa pun kecuali Kaprodi, jadi tidak ditampilkan sebagai tugas.
		if ensurePembinaOf(d, v.UserID) == nil {
			mine[d.ID] = true
		}
	}
	members, err := u.src.Ukm.FindAllMemberships("", "", "")
	if err != nil {
		p.fail(m)
		return
	}
	waiting, accepted := 0, 0
	for _, x := range members {
		if !mine[x.UkmID] {
			continue
		}
		switch x.Status {
		case "MENUNGGU":
			waiting++
			p.add("ukm-member", x.ID, x.CreatedAt, notifAction, "Pendaftaran UKM menunggu verifikasi", x.MahasiswaNama+" mendaftar ke "+x.UkmNama+".", link)
		case "TERVERIFIKASI":
			accepted++
		}
	}
	p.metrics = append(p.metrics,
		withCount(m, len(mine), fmt.Sprintf("%d pendaftaran menunggu", waiting)),
		withCount(joined, accepted, "Di UKM binaan Anda"))
}

func (u *studentAffairsDashboard) myUkm(v StudentAffairsViewer, p *affairsPart) {
	m := headline(newMetric("ukm-saya", "UKM Saya", "/dashboard/ukm/keanggotaan"))
	members, err := u.src.Ukm.FindAllMemberships("", v.NIM, "")
	if err != nil {
		p.fail(m)
		return
	}
	for _, x := range members {
		switch x.Status {
		case "TERVERIFIKASI":
			p.result("ukm-accepted", x.ID, x.DiverifikasiAt, u.now(), notifInfo, "Pendaftaran UKM diterima", "Anda terdaftar di "+x.UkmNama+".", m.Tautan)
		case "DITOLAK":
			p.result("ukm-rejected", x.ID, x.DiverifikasiAt, u.now(), notifWarn, "Pendaftaran UKM ditolak", noteOr(x.Catatan, x.UkmNama+"."), m.Tautan)
		}
	}
	joined := countRows(members, func(x *model.UkmMembership) bool { return x.Status == "TERVERIFIKASI" })
	waiting := countRows(members, func(x *model.UkmMembership) bool { return x.Status == "MENUNGGU" })
	p.metrics = append(p.metrics, withCount(m, joined, fmt.Sprintf("%d pendaftaran menunggu", waiting)))
}

// ----- Himpunan -----

func (u *studentAffairsDashboard) himpunan(v StudentAffairsViewer, p *affairsPart) {
	officer := v.Role != model.RoleKaprodi
	m := newMetric("himpunan", "Program Kerja Himpunan", "/dashboard/himpunan")
	m.Utama = officer
	prokers, err := u.src.Himpunan.FindAllProkers("", "")
	if err != nil {
		p.fail(m)
		return
	}
	proposals, err := u.src.Himpunan.FindAllProposals("", "")
	if err != nil {
		p.fail(m)
		return
	}
	lpjs, err := u.src.Himpunan.FindAllLpjs("", "")
	if err != nil {
		p.fail(m)
		return
	}
	names, ends := map[string]string{}, map[string]string{}
	for _, x := range prokers {
		names[x.ID], ends[x.ID] = x.NamaKegiatan, x.TanggalRencanaSelesai
	}
	waiting := 0
	// Kaprodi memutuskan yang diajukan; pengurus memperbaiki yang dikembalikan.
	track := func(kind, name, id, prokerID, status string, note *string, at time.Time, decided *time.Time, link string) {
		activity := orText(names[prokerID], "Kegiatan himpunan")
		switch status {
		case "DIAJUKAN":
			waiting++
			if !officer {
				p.add(kind+"-decide", id, at, notifAction, name+" himpunan menunggu persetujuan", activity+".", "/dashboard/himpunan/verifikasi")
			}
		case "PERLU_REVISI":
			if officer {
				p.add(kind+"-revise", id, at, notifAction, name+" himpunan perlu direvisi", noteOr(note, activity+"."), link)
			}
		case "DISETUJUI":
			if officer {
				p.result(kind+"-approved", id, decided, u.now(), notifInfo, name+" himpunan disetujui", activity+".", link)
			}
		case "DITOLAK":
			if officer {
				p.result(kind+"-rejected", id, decided, u.now(), notifWarn, name+" himpunan ditolak", noteOr(note, activity+"."), link)
			}
		}
	}
	reported := map[string]bool{}
	for _, x := range lpjs {
		reported[x.ProkerID] = true
		track("lpj", "LPJ", x.ID, x.ProkerID, x.Status, x.CatatanKaprodi, x.CreatedAt, x.DisetujuiKaprodiAt, "/dashboard/himpunan/lpj")
	}
	today := u.now().Format("2006-01-02")
	for _, x := range proposals {
		track("proposal", "Proposal", x.ID, x.ProkerID, x.Status, x.CatatanKaprodi, x.CreatedAt, x.DisetujuiKaprodiAt, "/dashboard/himpunan/proposal")
		end := strings.SplitN(ends[x.ProkerID], "T", 2)[0]
		if officer && x.Status == "DISETUJUI" && !reported[x.ProkerID] && end != "" && end < today {
			p.add("lpj-missing", x.ID, x.CreatedAt, notifAction, "LPJ himpunan belum diunggah",
				orText(names[x.ProkerID], "Kegiatan")+" selesai pada "+dayText(end)+".", "/dashboard/himpunan/lpj")
		}
	}
	p.metrics = append(p.metrics, withCount(m, len(prokers), fmt.Sprintf("%d menunggu keputusan", waiting)))
	if officer {
		approved := countRows(proposals, func(x *model.HimpunanProposal) bool { return x.Status == "DISETUJUI" })
		closed := countRows(lpjs, func(x *model.HimpunanLpj) bool { return x.Status == "DISETUJUI" })
		p.metrics = append(p.metrics,
			withShare(withCount(headline(newMetric("proposal", "Proposal Disetujui", "/dashboard/himpunan/proposal")), approved, fmt.Sprintf("Dari %d proposal", len(proposals))), "Proposal disetujui", approved, len(proposals)),
			withShare(withCount(headline(newMetric("lpj", "LPJ Disahkan", "/dashboard/himpunan/lpj")), closed, fmt.Sprintf("Dari %d LPJ", len(lpjs))), "LPJ disahkan", closed, len(lpjs)))
	}
}

// ----- Sertifikat -----

func (u *studentAffairsDashboard) certificates(v StudentAffairsViewer, p *affairsPart) {
	verifier := v.Role == model.RoleDosenVerifikator || v.Role == model.RoleDosenWali
	link := "/dashboard/sertifikat"
	if verifier {
		link = "/dashboard/sertifikat/verifikasi"
	}
	m := newMetric("sertifikat", "Sertifikat Mahasiswa", link)
	m.Utama = verifier
	certs, err := u.src.Sertifikat.FindAll("", "", "")
	if err != nil {
		p.fail(m)
		return
	}
	// Draf masih milik mahasiswa dan belum menjadi urusan peran lain.
	certs = slices.DeleteFunc(slices.Clone(certs), func(x *model.StudentCertificate) bool { return x.Status == "DRAF" })
	waiting := 0
	for _, x := range certs {
		if x.Status != "MENUNGGU" {
			continue
		}
		waiting++
		if verifier {
			p.add("certificate", x.ID, lastChange(x.UpdatedAt, x.CreatedAt), notifAction, "Sertifikat menunggu verifikasi", x.MahasiswaNama+", "+x.JenisSertifikasi+".", link)
		}
	}
	p.metrics = append(p.metrics, withCount(m, len(certs), fmt.Sprintf("%d menunggu verifikasi", waiting)))
}

func (u *studentAffairsDashboard) myCertificates(v StudentAffairsViewer, p *affairsPart) {
	const link = "/dashboard/sertifikat"
	m := headline(newMetric("sertifikat-saya", "Sertifikat Saya", link))
	certs, err := u.src.Sertifikat.FindAll("", "", v.NIM)
	if err != nil {
		p.fail(m)
		return
	}
	done := 0
	for _, x := range certs {
		switch x.Status {
		case "TERVERIFIKASI":
			done++
			p.result("certificate-verified", x.ID, x.DiverifikasiAt, u.now(), notifInfo, "Sertifikat terverifikasi", x.JenisSertifikasi+".", link)
			pengingatMasaBerlaku(p, x, certs, u.now(), link)
		case "DITOLAK":
			p.add("certificate-rejected", x.ID, lastChange(x.UpdatedAt, x.CreatedAt), notifAction, "Sertifikat perlu diperbaiki",
				noteOr(x.CatatanPerbaikan, noteOr(x.AlasanPenolakan, x.JenisSertifikasi+".")), link)
		}
	}
	m = withCount(m, len(certs), fmt.Sprintf("%d terverifikasi", done))
	p.metrics = append(p.metrics, withShare(m, "Sertifikat terverifikasi", done, len(certs)))
}
