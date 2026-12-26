package usecase

import (
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type PerwalianUsecase interface {
	GetClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error)
	CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	// UpdateClassReport mengubah laporan yang belum diverifikasi. ownerNIM diisi
	// untuk Ketua Kelas agar hanya laporan miliknya yang bisa diubah.
	UpdateClassReport(id string, report *model.ClassPerwalianReport, ownerNIM string) (*model.ClassPerwalianReport, error)
	// VerifyClassReport menyimpan keputusan Dosen Wali: TERVERIFIKASI atau
	// REVISI (dikembalikan ke Ketua Kelas). dosenWaliID kosong = tanpa
	// pembatasan dosen wali.
	VerifyClassReport(id, keputusan, catatan, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error)
	GetAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error)
	CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error)
	// GetRecap merangkum satu periode (semester + tahun akademik); kosong = semua periode.
	GetRecap(semester, tahunAkademik string) (*model.PerwalianRecap, error)
}

type perwalianUsecase struct {
	repo repository.PerwalianRepository
}

func NewPerwalianUsecase(repo repository.PerwalianRepository) PerwalianUsecase {
	return &perwalianUsecase{repo: repo}
}

func (u *perwalianUsecase) GetClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error) {
	return u.repo.FindAllClassReports(kelas, status)
}

func (u *perwalianUsecase) CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if strings.TrimSpace(report.Kelas) == "" || strings.TrimSpace(report.KetuaKelasNIM) == "" {
		return nil, errors.New("kelas dan NIM ketua kelas wajib diisi")
	}
	status, err := ketuaKelasStatus(report.Status)
	if err != nil {
		return nil, err
	}
	if err := u.ensureSinglePeriodReport(report, ""); err != nil {
		return nil, err
	}
	report.Status = status
	report.CatatanVerifikasiDosen = nil
	report.DiverifikasiAt = nil
	return u.repo.CreateClassReport(report)
}

func (u *perwalianUsecase) UpdateClassReport(id string, report *model.ClassPerwalianReport, ownerNIM string) (*model.ClassPerwalianReport, error) {
	if strings.TrimSpace(report.Kelas) == "" {
		return nil, errors.New("kelas wajib diisi")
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
	if ownerNIM != "" && existing.KetuaKelasNIM != ownerNIM {
		return nil, accessDenied("laporan ini bukan milik Anda")
	}
	switch existing.Status {
	case "TERVERIFIKASI":
		return nil, invalidState("laporan yang sudah diverifikasi tidak dapat diubah")
	case "TERKIRIM":
		return nil, invalidState("laporan sedang ditinjau Dosen Wali dan belum dapat diubah")
	}
	// Semester & tahun akademik tidak berubah saat laporan diperbarui.
	probe := &model.ClassPerwalianReport{Kelas: report.Kelas, Semester: existing.Semester, TahunAkademik: existing.TahunAkademik}
	if err := u.ensureSinglePeriodReport(probe, id); err != nil {
		return nil, err
	}
	report.Status = status
	return u.repo.UpdateClassReport(id, report)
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
			return invalidState("laporan kelas " + r.Kelas + " untuk semester ini sudah ada; perbarui laporan tersebut")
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

// CanDosenWaliHandle: laporan boleh ditangani dosen wali bila sudah tercatat
// atas namanya, atau belum ada dosen wali yang tercatat (keputusan pertama
// akan mencatat dosen wali tersebut sebagai penanggung jawab).
func CanDosenWaliHandle(report *model.ClassPerwalianReport, dosenWaliID string) bool {
	return report.DosenWaliID == nil || *report.DosenWaliID == "" || *report.DosenWaliID == dosenWaliID
}

// CanDosenWaliSeeSession: notulen bimbingan berisi catatan akademik mahasiswa,
// jadi Dosen Wali hanya melihat sesi miliknya (atau data lama tanpa pemilik).
func CanDosenWaliSeeSession(session *model.AdvisorSessionNote, dosenWaliID string) bool {
	return session.DosenWaliID == nil || *session.DosenWaliID == "" || *session.DosenWaliID == dosenWaliID
}

func (u *perwalianUsecase) GetAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error) {
	return u.repo.FindAllAdvisorSessions(kelas, status)
}

func (u *perwalianUsecase) CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error) {
	if strings.TrimSpace(session.Kelas) == "" || strings.TrimSpace(session.TopikBahasan) == "" {
		return nil, errors.New("kelas dan topik bahasan perwalian wajib diisi")
	}
	return u.repo.CreateAdvisorSession(session)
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
