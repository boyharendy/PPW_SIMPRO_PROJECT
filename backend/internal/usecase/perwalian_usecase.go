package usecase

import (
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

// SIMPRO khusus Prodi Sistem Informasi: kode kelas wajib SI-ANGKATAN-ROMBEL, misalnya SI-2024-A.
var kelasSIPattern = regexp.MustCompile(`^SI-\d{4}-[A-Z0-9]{1,3}$`)

// normalizeKelasSI merapikan kode kelas dan mengembalikan angkatannya. Angkatan
// selalu diambil dari kode kelas agar tidak bisa berbeda (misalnya SI-2024-A angkatan 2025).
func normalizeKelasSI(kelas string) (string, int, error) {
	k := strings.ToUpper(strings.TrimSpace(kelas))
	if !kelasSIPattern.MatchString(k) {
		return "", 0, errors.New("kode kelas harus berformat SI-ANGKATAN-ROMBEL, misalnya SI-2024-A (khusus Prodi Sistem Informasi)")
	}
	angkatan, _ := strconv.Atoi(k[3:7])
	return k, angkatan, nil
}

// isUniqueViolation: indeks unik Supabase menolak data ganda dengan kode Postgres 23505
// (misalnya dua laporan kelas yang sama dikirim bersamaan).
func isUniqueViolation(err error) bool {
	return err != nil && strings.Contains(err.Error(), "23505")
}

func duplicateClassReport(kelas string) error {
	return invalidState("laporan kelas " + kelas + " untuk semester ini sudah ada; perbarui laporan tersebut")
}

type PerwalianUsecase interface {
	GetClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error)
	CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	// UpdateClassReport mengubah laporan yang belum diverifikasi. ownerNIM diisi
	// untuk Ketua Kelas agar hanya laporan miliknya yang bisa diubah.
	UpdateClassReport(id string, report *model.ClassPerwalianReport, ownerNIM string) (*model.ClassPerwalianReport, error)
	// VerifyClassReport menyimpan keputusan Dosen Wali: TERVERIFIKASI atau
	// REVISI (dikembalikan ke Ketua Kelas). dosenWaliID wajib cocok dengan
	// dosen wali penanggung jawab laporan (fail-closed).
	VerifyClassReport(id, keputusan, catatan, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error)
	// AssignDosenWali menetapkan Dosen Wali penanggung jawab laporan kelas (khusus Kaprodi).
	AssignDosenWali(id, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error)
	// GetDosenWaliOptions mengembalikan akun aktif berperan Dosen Wali untuk dipilih Kaprodi.
	GetDosenWaliOptions() ([]DosenOption, error)
	// SendReminder mencatat pengingat dari Kaprodi atau Dosen Wali penanggung jawab
	// (dosenWaliID diisi untuk Dosen Wali, fail-closed) untuk laporan yang belum terverifikasi.
	SendReminder(id, dosenWaliID, oleh string) (*model.ClassPerwalianReport, error)
	GetAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error)
	CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error)
	// KelasBinaan mengembalikan kelas yang saat ini dipegang Dosen Wali tersebut,
	// dengan aturan yang sama seperti saat sesi bimbingan disimpan.
	KelasBinaan(dosenWaliID string) ([]string, error)
	// GetRecap merangkum satu periode (semester + tahun akademik); kosong = semua periode.
	GetRecap(semester, tahunAkademik string) (*model.PerwalianRecap, error)
}

type perwalianUsecase struct {
	repo      repository.PerwalianRepository
	dosen     repository.DosenRoleDirectory
	mahasiswa repository.MahasiswaDirectory
}

// NewPerwalianUsecase: akun (opsional) memastikan Dosen Wali yang ditetapkan
// Kaprodi memang memegang peran DOSEN_WALI, dan angkatan kelas laporan pertama
// Ketua Kelas sesuai profilnya.
func NewPerwalianUsecase(repo repository.PerwalianRepository, akun ...AccountSources) PerwalianUsecase {
	a := firstAccountSources(akun)
	return &perwalianUsecase{repo: repo, dosen: a.Dosen, mahasiswa: a.Mahasiswa}
}

func (u *perwalianUsecase) GetDosenWaliOptions() ([]DosenOption, error) {
	return listDosenOptions(u.dosen, model.RoleDosenWali)
}

func (u *perwalianUsecase) GetClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error) {
	return u.repo.FindAllClassReports(kelas, status)
}

func (u *perwalianUsecase) CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if strings.TrimSpace(report.Kelas) == "" || strings.TrimSpace(report.KetuaKelasNIM) == "" {
		return nil, errors.New("kelas dan NIM ketua kelas wajib diisi")
	}
	kelas, angkatan, err := normalizeKelasSI(report.Kelas)
	if err != nil {
		return nil, err
	}
	report.Kelas, report.Angkatan = kelas, angkatan
	status, err := ketuaKelasStatus(report.Status)
	if err != nil {
		return nil, err
	}
	if err := u.ensureKelasKetua(report.KetuaKelasNIM, report.Kelas, report.Angkatan, ""); err != nil {
		return nil, err
	}
	if err := u.ensureSinglePeriodReport(report, ""); err != nil {
		return nil, err
	}
	// Dosen wali diwariskan server dari laporan terakhir kelas yang sama; input client diabaikan.
	report.DosenWaliID = nil
	report.DosenWaliNama = ""
	if prevID, prevNama := u.latestDosenWaliForClass(report.Kelas); prevID != "" {
		if nama, ok := u.inheritableDosenWali(prevID); ok {
			report.DosenWaliID = &prevID
			report.DosenWaliNama = prevNama
			if nama != "" {
				report.DosenWaliNama = nama
			}
		}
	}
	report.Status = status
	report.CatatanVerifikasiDosen = nil
	report.PengingatTerakhirAt, report.PengingatOleh, report.JumlahPengingat = nil, nil, 0
	report.DiverifikasiAt = nil
	created, err := u.repo.CreateClassReport(report)
	if isUniqueViolation(err) {
		return nil, duplicateClassReport(report.Kelas)
	}
	return created, err
}

// inheritableDosenWali: Dosen Wali laporan sebelumnya hanya diwariskan bila akunnya
// masih aktif dan memegang peran DOSEN_WALI. Bila perannya sudah dicabut, laporan
// baru dibiarkan tanpa Dosen Wali agar Kaprodi melihat label "Belum ada Dosen Wali"
// dan menetapkan yang baru. Gangguan baca direktori tidak menggagalkan laporan:
// Dosen Wali tetap diwariskan.
func (u *perwalianUsecase) inheritableDosenWali(id string) (string, bool) {
	if u.dosen == nil {
		return "", true
	}
	account, err := u.dosen.FindAccount(id)
	if err != nil {
		return "", true
	}
	if account == nil || !account.IsActive || !repository.HasRole(account.Roles, model.RoleDosenWali) {
		return "", false
	}
	return strings.TrimSpace(account.NamaLengkap), true
}

// ensureKelasKetua: Ketua Kelas hanya melapor untuk kelasnya sendiri. Kelasnya diambil
// dari laporan terakhir ketua tersebut (selain laporan exceptID yang sedang diubah).
// Untuk laporan pertama, angkatan kelas harus sama dengan angkatan di profil ketua;
// bila angkatan profil belum diisi atau profil tidak terbaca, pemeriksaan dilewati.
func (u *perwalianUsecase) ensureKelasKetua(nim, kelas string, angkatan int, exceptID string) error {
	nim = strings.TrimSpace(nim)
	list, err := u.repo.FindAllClassReports("", "")
	if err != nil {
		return err
	}
	var last *model.ClassPerwalianReport
	for _, r := range list {
		if r.ID == exceptID || strings.TrimSpace(r.KetuaKelasNIM) != nim {
			continue
		}
		if last == nil || r.CreatedAt.After(last.CreatedAt) {
			last = r
		}
	}
	if last != nil {
		own := strings.ToUpper(strings.TrimSpace(last.Kelas))
		if own != strings.ToUpper(strings.TrimSpace(kelas)) {
			return fmt.Errorf("NIM ketua ini tercatat sebagai Ketua Kelas %s, jadi laporan hanya dapat dibuat untuk kelas %s", own, own)
		}
		return nil
	}
	if u.mahasiswa == nil {
		return nil
	}
	profile, err := u.mahasiswa.FindByNIM(nim)
	if err != nil || profile == nil || profile.Angkatan == nil || *profile.Angkatan <= 0 {
		return nil
	}
	if *profile.Angkatan != angkatan {
		return fmt.Errorf("kelas %s bukan kelas angkatan Anda (%d). Gunakan kode kelas angkatan %d, misalnya SI-%d-A", kelas, *profile.Angkatan, *profile.Angkatan, *profile.Angkatan)
	}
	return nil
}

func (u *perwalianUsecase) latestDosenWaliForClass(kelas string) (string, string) {
	list, err := u.repo.FindAllClassReports("", "")
	if err != nil {
		return "", ""
	}
	picked := laporanWaliTerkini(list, kelas)
	if picked == nil {
		return "", ""
	}
	return strings.TrimSpace(*picked.DosenWaliID), strings.TrimSpace(picked.DosenWaliNama)
}

// laporanWaliTerkini: Dosen Wali sebuah kelas mengikuti laporan kelas itu yang
// paling akhir dibuat dan sudah memiliki Dosen Wali. Urutan memakai waktu dibuat
// (bukan waktu diubah) agar verifikasi, pengingat, atau edit laporan lama tidak
// memindahkan kelas kembali ke wali lama. Dipakai untuk pewarisan wali dan izin
// mencatat sesi bimbingan sehingga keduanya selalu menunjuk dosen yang sama.
func laporanWaliTerkini(list []*model.ClassPerwalianReport, kelas string) *model.ClassPerwalianReport {
	target := strings.TrimSpace(kelas)
	var picked *model.ClassPerwalianReport
	for _, r := range list {
		if !strings.EqualFold(strings.TrimSpace(r.Kelas), target) || optionalID(r.DosenWaliID) == "" {
			continue
		}
		if picked == nil || r.CreatedAt.After(picked.CreatedAt) ||
			(r.CreatedAt.Equal(picked.CreatedAt) && r.UpdatedAt.After(picked.UpdatedAt)) {
			picked = r
		}
	}
	return picked
}

func (u *perwalianUsecase) UpdateClassReport(id string, report *model.ClassPerwalianReport, ownerNIM string) (*model.ClassPerwalianReport, error) {
	if strings.TrimSpace(report.Kelas) == "" {
		return nil, errors.New("kelas wajib diisi")
	}
	kelas, angkatan, err := normalizeKelasSI(report.Kelas)
	if err != nil {
		return nil, err
	}
	report.Kelas, report.Angkatan = kelas, angkatan
	if strings.TrimSpace(ownerNIM) == "" {
		return nil, accessDenied("identitas Ketua Kelas tidak ditemukan")
	}
	status, err := ketuaKelasStatus(report.Status)
	if err != nil {
		return nil, err
	}
	existing, err := u.repo.FindClassReportByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("laporan perwalian kelas tidak ditemukan")
	}
	if existing.KetuaKelasNIM != ownerNIM {
		return nil, accessDenied("laporan ini bukan milik Anda")
	}
	switch existing.Status {
	case "TERVERIFIKASI":
		return nil, invalidState("laporan yang sudah diverifikasi tidak dapat diubah")
	case "TERKIRIM":
		return nil, invalidState("laporan sedang ditinjau Dosen Wali dan belum dapat diubah")
	}
	// Semester & tahun akademik tidak berubah saat laporan diperbarui. Cek kelas ketua dan
	// cek ganda hanya saat nama kelas diganti, agar laporan lama (sebelum aturan ini) tetap
	// bisa diperbaiki.
	if !strings.EqualFold(strings.TrimSpace(report.Kelas), strings.TrimSpace(existing.Kelas)) {
		if err := u.ensureKelasKetua(existing.KetuaKelasNIM, report.Kelas, report.Angkatan, id); err != nil {
			return nil, err
		}
		probe := &model.ClassPerwalianReport{Kelas: report.Kelas, Semester: existing.Semester, TahunAkademik: existing.TahunAkademik}
		if err := u.ensureSinglePeriodReport(probe, id); err != nil {
			return nil, err
		}
	}
	report.Status = status
	updated, err := u.repo.UpdateClassReport(id, report)
	if isUniqueViolation(err) {
		return nil, duplicateClassReport(report.Kelas)
	}
	return updated, err
}

// ensureSinglePeriodReport: satu kelas hanya punya satu laporan per semester
// & tahun akademik, agar rekap Kaprodi tidak menghitung kelas yang sama dua kali.
// exceptID diisi saat memperbarui laporan yang sudah ada.
func (u *perwalianUsecase) ensureSinglePeriodReport(report *model.ClassPerwalianReport, exceptID string) error {
	same := func(a, b string) bool { return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b)) }
	list, err := u.repo.FindAllClassReports("", "")
	if err != nil {
		return err
	}
	for _, r := range list {
		if r.ID == exceptID {
			continue
		}
		if same(r.Kelas, report.Kelas) && same(r.Semester, report.Semester) && same(r.TahunAkademik, report.TahunAkademik) {
			return duplicateClassReport(r.Kelas)
		}
	}
	return nil
}

// ketuaKelasStatus membatasi status yang boleh ditulis Ketua Kelas: draf atau
// kirim. Status TERVERIFIKASI hanya lewat endpoint verifikasi Dosen Wali.
func ketuaKelasStatus(status string) (string, error) {
	switch strings.ToUpper(strings.TrimSpace(status)) {
	case "", "TERKIRIM":
		return "TERKIRIM", nil
	case "DRAF":
		return "DRAF", nil
	default:
		return "", errors.New("status laporan hanya boleh DRAF atau TERKIRIM")
	}
}

func (u *perwalianUsecase) VerifyClassReport(id, keputusan, catatan, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error) {
	status := strings.ToUpper(strings.TrimSpace(keputusan))
	if status == "" {
		status = "TERVERIFIKASI"
	}
	if status != "TERVERIFIKASI" && status != "REVISI" {
		return nil, errors.New("keputusan harus TERVERIFIKASI atau REVISI")
	}
	if status == "REVISI" && strings.TrimSpace(catatan) == "" {
		return nil, errors.New("catatan revisi wajib diisi agar Ketua Kelas tahu bagian yang perlu diperbaiki")
	}
	existing, err := u.repo.FindClassReportByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("laporan perwalian kelas tidak ditemukan")
	}
	if existing.Status != "TERKIRIM" {
		return nil, invalidState("hanya laporan berstatus TERKIRIM yang dapat diverifikasi")
	}
	var owner *string
	if dosenWaliID != "" {
		if !CanDosenWaliHandle(existing, dosenWaliID) {
			return nil, accessDenied("laporan ini ditangani dosen wali lain")
		}
		owner = &dosenWaliID
	}
	var ownerName string
	if owner != nil {
		ownerName = strings.TrimSpace(dosenWaliNama)
	}
	return u.repo.DecideClassReport(id, status, strings.TrimSpace(catatan), owner, ownerName)
}

func (u *perwalianUsecase) SendReminder(id, dosenWaliID, oleh string) (*model.ClassPerwalianReport, error) {
	existing, err := u.repo.FindClassReportByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("laporan perwalian kelas tidak ditemukan")
	}
	if dosenWaliID != "" && !CanDosenWaliHandle(existing, dosenWaliID) {
		return nil, accessDenied("laporan kelas ini tidak ditugaskan kepada Anda")
	}
	if existing.Status == "TERVERIFIKASI" {
		return nil, invalidState("laporan sudah terverifikasi, pengingat tidak diperlukan")
	}
	if oleh = strings.TrimSpace(oleh); oleh == "" {
		oleh = "Pengelola perwalian"
	}
	return u.repo.RecordReminder(id, oleh, existing.JumlahPengingat+1, time.Now())
}

func (u *perwalianUsecase) AssignDosenWali(id, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error) {
	dosenWaliID = strings.TrimSpace(dosenWaliID)
	dosenWaliNama = strings.TrimSpace(dosenWaliNama)
	if dosenWaliID == "" {
		return nil, errors.New("dosen wali wajib dipilih")
	}
	existing, err := u.repo.FindClassReportByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("laporan perwalian kelas tidak ditemukan")
	}
	// Dosen Wali laporan terverifikasi adalah pemverifikasinya; menggantinya akan
	// menimpa catatan siapa yang memverifikasi.
	if existing.Status == "TERVERIFIKASI" {
		return nil, invalidState("laporan sudah terverifikasi, Dosen Wali yang memverifikasinya tidak dapat diganti")
	}
	nama, err := requireDosenRole(u.dosen, dosenWaliID, model.RoleDosenWali)
	if err != nil {
		return nil, err
	}
	if nama != "" {
		dosenWaliNama = nama
	}
	return u.repo.AssignDosenWali(id, dosenWaliID, dosenWaliNama)
}

// CanDosenWaliHandle: fail-closed — Dosen Wali hanya boleh menangani laporan
// yang sudah ditetapkan secara eksplisit kepadanya.
func CanDosenWaliHandle(report *model.ClassPerwalianReport, dosenWaliID string) bool {
	if report == nil || strings.TrimSpace(dosenWaliID) == "" {
		return false
	}
	return report.DosenWaliID != nil && strings.TrimSpace(*report.DosenWaliID) != "" && *report.DosenWaliID == dosenWaliID
}

// CanDosenWaliSeeSession: fail-closed — notulen bimbingan hanya terlihat oleh
// Dosen Wali pemiliknya (selain Kaprodi).
func CanDosenWaliSeeSession(session *model.AdvisorSessionNote, dosenWaliID string) bool {
	if session == nil || strings.TrimSpace(dosenWaliID) == "" {
		return false
	}
	return session.DosenWaliID != nil && strings.TrimSpace(*session.DosenWaliID) != "" && *session.DosenWaliID == dosenWaliID
}

func (u *perwalianUsecase) GetAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error) {
	return u.repo.FindAllAdvisorSessions(kelas, status)
}

func (u *perwalianUsecase) CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error) {
	if strings.TrimSpace(session.Kelas) == "" || strings.TrimSpace(session.TopikBahasan) == "" {
		return nil, errors.New("kelas dan topik bahasan perwalian wajib diisi")
	}
	kelas, angkatan, err := normalizeKelasSI(session.Kelas)
	if err != nil {
		return nil, err
	}
	session.Kelas, session.Angkatan = kelas, angkatan
	if err := u.ensureKelasBinaan(kelas, optionalID(session.DosenWaliID)); err != nil {
		return nil, err
	}
	return u.repo.CreateAdvisorSession(session)
}

// ensureKelasBinaan: Dosen Wali hanya mencatat sesi untuk kelas yang sedang
// ditugaskan kepadanya, yaitu Dosen Wali pada laporan terbaru kelas itu yang sudah
// punya Dosen Wali. Dosen Wali lama yang sudah diganti Kaprodi tidak lagi bisa
// mencatat sesi untuk kelas tersebut.
func (u *perwalianUsecase) ensureKelasBinaan(kelas, dosenWaliID string) error {
	if dosenWaliID == "" {
		return accessDenied("identitas Dosen Wali tidak dapat diverifikasi")
	}
	list, err := u.repo.FindAllClassReports("", "")
	if err != nil {
		return err
	}
	current := laporanWaliTerkini(list, kelas)
	if current == nil || optionalID(current.DosenWaliID) != dosenWaliID {
		return accessDenied(fmt.Sprintf("kelas %s bukan kelas perwalian Anda. Sesi bimbingan hanya dapat dicatat untuk kelas yang ditugaskan Kaprodi kepada Anda", kelas))
	}
	return nil
}

func (u *perwalianUsecase) KelasBinaan(dosenWaliID string) ([]string, error) {
	dosenWaliID = strings.TrimSpace(dosenWaliID)
	out := []string{}
	if dosenWaliID == "" {
		return out, nil
	}
	list, err := u.repo.FindAllClassReports("", "")
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	for _, r := range list {
		kelas := strings.ToUpper(strings.TrimSpace(r.Kelas))
		if kelas == "" || seen[kelas] {
			continue
		}
		seen[kelas] = true
		if current := laporanWaliTerkini(list, kelas); current != nil && optionalID(current.DosenWaliID) == dosenWaliID {
			out = append(out, kelas)
		}
	}
	sort.Strings(out)
	return out, nil
}

func (u *perwalianUsecase) GetRecap(semester, tahunAkademik string) (*model.PerwalianRecap, error) {
	allReports, err := u.repo.FindAllClassReports("", "")
	if err != nil {
		return nil, err
	}
	allSessions, err := u.repo.FindAllAdvisorSessions("", "")
	if err != nil {
		return nil, err
	}
	// Rekap dihitung per periode agar laporan semester lalu tidak tercampur.
	inPeriod := func(s, t string) bool {
		return (semester == "" || strings.EqualFold(s, semester)) &&
			(tahunAkademik == "" || strings.TrimSpace(t) == strings.TrimSpace(tahunAkademik))
	}
	reports := make([]*model.ClassPerwalianReport, 0, len(allReports))
	for _, r := range allReports {
		if inPeriod(r.Semester, r.TahunAkademik) {
			reports = append(reports, r)
		}
	}
	sessions := make([]*model.AdvisorSessionNote, 0, len(allSessions))
	for _, s := range allSessions {
		if inPeriod(s.Semester, s.TahunAkademik) {
			sessions = append(sessions, s)
		}
	}

	recap := &model.PerwalianRecap{
		TotalLaporanKelas:  len(reports),
		TotalSesiBimbingan: len(sessions),
		IsuBerulang:        []string{},
	}

	issueFreq := map[string]int{}
	for _, r := range reports {
		switch r.Status {
		case "TERVERIFIKASI":
			recap.Terverifikasi++
		case "TERKIRIM":
			recap.MenungguVerifikasi++
		case "REVISI":
			recap.PerluRevisi++
		default:
			recap.BelumMengisi++
		}
		if issue := strings.TrimSpace(r.KendalaAkademik); issue != "" {
			issueFreq[issue]++
		}
		if issue := strings.TrimSpace(r.KendalaNonAkademik); issue != "" {
			issueFreq[issue]++
		}
	}
	for _, s := range sessions {
		if s.Status == "SELESAI" {
			recap.SesiSelesai++
		}
	}
	for isu, count := range issueFreq {
		if count > 1 {
			recap.IsuBerulang = append(recap.IsuBerulang, isu)
		}
	}
	return recap, nil
}
