package repository

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

type PerwalianRepository interface {
	FindAllClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error)
	CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	VerifyClassReport(id, catatan string) (*model.ClassPerwalianReport, error)
	DecideClassReport(id, status, catatan string, dosenWaliID *string, dosenWaliNama string) (*model.ClassPerwalianReport, error)
	AssignDosenWali(id, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error)
	// RecordReminder mencatat pengingat terbaru untuk laporan kelas (jumlah = total pengingat).
	RecordReminder(id, oleh string, jumlah int, at time.Time) (*model.ClassPerwalianReport, error)
	FindClassReportByID(id string) (*model.ClassPerwalianReport, error)
	UpdateClassReport(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	FindAllAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error)
	CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabasePerwalianRepository struct {
	client *database.SupabaseClient
}

func NewSupabasePerwalianRepository(client *database.SupabaseClient) PerwalianRepository {
	return &supabasePerwalianRepository{client: client}
}

func (r *supabasePerwalianRepository) FindAllClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(kelas) != "" {
		params["kelas"] = fmt.Sprintf("eq.%s", kelas)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.ClassPerwalianReport
	if err := r.client.Select("laporan_perwalian_kelas", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil laporan perwalian kelas: %w", err)
	}
	return list, nil
}

func (r *supabasePerwalianRepository) CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if report.ID == "" {
		report.ID = uuid.New().String()
	}
	if report.Status == "" {
		report.Status = "TERKIRIM"
	}
	if report.MahasiswaPerhatian == nil {
		report.MahasiswaPerhatian = []model.PerwalianAttentionStudent{}
	}
	payload := map[string]interface{}{
		"id":                   report.ID,
		"kelas":                report.Kelas,
		"angkatan":             report.Angkatan,
		"semester":             defaultStr(report.Semester, "GANJIL"),
		"tahun_akademik":       defaultStr(report.TahunAkademik, "2024/2025"),
		"ketua_kelas_nim":      report.KetuaKelasNIM,
		"ketua_kelas_nama":     report.KetuaKelasNama,
		"dosen_wali_id":        report.DosenWaliID,
		"dosen_wali_nama":      report.DosenWaliNama,
		"kondisi_umum":         report.KondisiUmum,
		"kendala_akademik":     report.KendalaAkademik,
		"kendala_non_akademik": report.KendalaNonAkademik,
		"aspirasi_mahasiswa":   report.AspirasiMahasiswa,
		"mahasiswa_perhatian":  report.MahasiswaPerhatian,
		"status":               report.Status,
	}
	var inserted []*model.ClassPerwalianReport
	if err := r.client.Insert("laporan_perwalian_kelas", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menyimpan laporan perwalian kelas: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return report, nil
}

func (r *supabasePerwalianRepository) VerifyClassReport(id, catatan string) (*model.ClassPerwalianReport, error) {
	now := time.Now().UTC()
	payload := map[string]interface{}{
		"status":                   "TERVERIFIKASI",
		"catatan_verifikasi_dosen": catatan,
		"diverifikasi_at":          now.Format(time.RFC3339),
	}
	var updated []*model.ClassPerwalianReport
	if err := r.client.Update("laporan_perwalian_kelas", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memverifikasi laporan kelas: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("laporan perwalian kelas tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabasePerwalianRepository) AssignDosenWali(id, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error) {
	if !isUUIDString(dosenWaliID) {
		return nil, errors.New("ID dosen wali harus berupa UUID yang valid")
	}
	payload := map[string]interface{}{
		"dosen_wali_id":   dosenWaliID,
		"dosen_wali_nama": dosenWaliNama,
		"updated_at":      time.Now().UTC().Format(time.RFC3339),
	}
	var updated []*model.ClassPerwalianReport
	if err := r.client.Update("laporan_perwalian_kelas", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal menetapkan dosen wali: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("laporan perwalian kelas tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabasePerwalianRepository) RecordReminder(id, oleh string, jumlah int, at time.Time) (*model.ClassPerwalianReport, error) {
	payload := map[string]interface{}{
		"pengingat_terakhir_at": at.UTC().Format(time.RFC3339),
		"pengingat_oleh":        oleh,
		"jumlah_pengingat":      jumlah,
	}
	var updated []*model.ClassPerwalianReport
	if err := r.client.Update("laporan_perwalian_kelas", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal mencatat pengingat perwalian: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("laporan perwalian kelas tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabasePerwalianRepository) FindClassReportByID(id string) (*model.ClassPerwalianReport, error) {
	var list []*model.ClassPerwalianReport
	params := map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}
	if err := r.client.Select("laporan_perwalian_kelas", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil laporan perwalian kelas: %w", err)
	}
	if len(list) == 0 {
		return nil, nil
	}
	return list[0], nil
}

// UpdateClassReport memperbarui isi laporan. Filter status hanya mengizinkan
// laporan yang belum dikirim atau dikembalikan untuk revisi.
func (r *supabasePerwalianRepository) UpdateClassReport(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if report.MahasiswaPerhatian == nil {
		report.MahasiswaPerhatian = []model.PerwalianAttentionStudent{}
	}
	payload := map[string]interface{}{
		"kelas":                report.Kelas,
		"angkatan":             report.Angkatan,
		"kondisi_umum":         report.KondisiUmum,
		"kendala_akademik":     report.KendalaAkademik,
		"kendala_non_akademik": report.KendalaNonAkademik,
		"aspirasi_mahasiswa":   report.AspirasiMahasiswa,
		"mahasiswa_perhatian":  report.MahasiswaPerhatian,
		"status":               report.Status,
	}
	match := map[string]string{
		"id":     fmt.Sprintf("eq.%s", id),
		"status": "in.(BELUM,DRAF,REVISI)",
	}
	var updated []*model.ClassPerwalianReport
	if err := r.client.Update("laporan_perwalian_kelas", match, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memperbarui laporan perwalian kelas: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("laporan perwalian kelas tidak ditemukan atau sudah diverifikasi")
	}
	return updated[0], nil
}

func (r *supabasePerwalianRepository) FindAllAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error) {
	params := map[string]string{"order": "tanggal_sesi.desc"}
	if strings.TrimSpace(kelas) != "" {
		params["kelas"] = fmt.Sprintf("eq.%s", kelas)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.AdvisorSessionNote
	if err := r.client.Select("sesi_bimbingan_perwalian", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil sesi bimbingan perwalian: %w", err)
	}
	return list, nil
}

func (r *supabasePerwalianRepository) CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error) {
	if session.ID == "" {
		session.ID = uuid.New().String()
	}
	if session.Status == "" {
		session.Status = "SELESAI"
	}
	if session.CatatanPerMahasiswa == nil {
		session.CatatanPerMahasiswa = []model.DosenWaliStudentNote{}
	}
	payload := map[string]interface{}{
		"id":                    session.ID,
		"dosen_wali_id":         session.DosenWaliID,
		"dosen_wali_nama":       session.DosenWaliNama,
		"kelas":                 session.Kelas,
		"angkatan":              session.Angkatan,
		"semester":              defaultStr(session.Semester, "GANJIL"),
		"tahun_akademik":        defaultStr(session.TahunAkademik, "2024/2025"),
		"sesi":                  defaultStr(session.Sesi, "TENGAH_SEMESTER"),
		"tanggal_sesi":          session.TanggalSesi,
		"total_mahasiswa":       session.TotalMahasiswa,
		"hadir_mahasiswa":       session.HadirMahasiswa,
		"topik_bahasan":         session.TopikBahasan,
		"catatan_per_mahasiswa": session.CatatanPerMahasiswa,
		"rekomendasi":           session.Rekomendasi,
		"rencana_tindak_lanjut": session.RencanaTindakLanjut,
		"status":                session.Status,
	}
	var inserted []*model.AdvisorSessionNote
	if err := r.client.Insert("sesi_bimbingan_perwalian", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menyimpan sesi bimbingan perwalian: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return session, nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memoryPerwalianRepository struct {
	mu       sync.RWMutex
	reports  []*model.ClassPerwalianReport
	sessions []*model.AdvisorSessionNote
}

func NewMemoryPerwalianRepository() PerwalianRepository {
	now := time.Now()
	cat := "Laporan diterima, tindak lanjut perbaikan proyektor ruang B-204."
	return &memoryPerwalianRepository{
		reports: []*model.ClassPerwalianReport{
			{
				ID:                     "pw-1",
				Kelas:                  "SI-2022-A",
				Angkatan:               2022,
				Semester:               "GANJIL",
				TahunAkademik:          "2024/2025",
				KetuaKelasNIM:          "2211521010",
				KetuaKelasNama:         "Rian Pratama",
				DosenWaliNama:          "Dr. Eng. Hendra Wijaya, M.Sc.",
				KondisiUmum:            "Perkuliahan berjalan kondusif.",
				KendalaAkademik:        "Beberapa mahasiswa butuh pengayaan Basis Data Lanjut.",
				KendalaNonAkademik:     "Proyektor ruang B-204 sering mati.",
				AspirasiMahasiswa:      "Materi diunggah H-1 sebelum kuliah.",
				MahasiswaPerhatian:     []model.PerwalianAttentionStudent{},
				Status:                 "TERVERIFIKASI",
				CatatanVerifikasiDosen: &cat,
				DiverifikasiAt:         &now,
				CreatedAt:              now,
				UpdatedAt:              now,
			},
			{
				ID:                 "pw-2",
				Kelas:              "SI-2023-B",
				Angkatan:           2023,
				Semester:           "GANJIL",
				TahunAkademik:      "2024/2025",
				KetuaKelasNIM:      "230201012",
				KetuaKelasNama:     "Anisa Putri Maharani",
				DosenWaliNama:      "Dr. Eng. Hendra Wijaya, M.Sc.",
				KondisiUmum:        "Diskusi kelas aktif.",
				KendalaAkademik:    "Materi Pemrograman Web perlu sesi review UTS.",
				KendalaNonAkademik: "Proyektor ruang B-204 sering mati.",
				MahasiswaPerhatian: []model.PerwalianAttentionStudent{},
				Status:             "TERKIRIM",
				CreatedAt:          now,
				UpdatedAt:          now,
			},
		},
		sessions: []*model.AdvisorSessionNote{
			{
				ID:                  "ses-1",
				DosenWaliNama:       "Dr. Eng. Hendra Wijaya, M.Sc.",
				Kelas:               "SI-2022-A",
				Angkatan:            2022,
				Semester:            "GANJIL",
				TahunAkademik:       "2024/2025",
				Sesi:                "TENGAH_SEMESTER",
				TanggalSesi:         "2024-10-15",
				TotalMahasiswa:      35,
				HadirMahasiswa:      33,
				TopikBahasan:        "Evaluasi Kemajuan Akademik",
				CatatanPerMahasiswa: []model.DosenWaliStudentNote{},
				Rekomendasi:         "Tingkatkan konsultasi rutin.",
				RencanaTindakLanjut: "Konsultasi lanjutan pekan ke-12.",
				Status:              "SELESAI",
				CreatedAt:           now,
				UpdatedAt:           now,
			},
		},
	}
}

func (r *memoryPerwalianRepository) FindAllClassReports(kelas, status string) ([]*model.ClassPerwalianReport, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.ClassPerwalianReport
	for _, item := range r.reports {
		if kelas != "" && !strings.EqualFold(item.Kelas, kelas) {
			continue
		}
		if status != "" && !strings.EqualFold(item.Status, status) {
			continue
		}
		out = append(out, item)
	}
	return out, nil
}

func (r *memoryPerwalianRepository) CreateClassReport(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if report.ID == "" {
		report.ID = uuid.New().String()
	}
	if report.Status == "" {
		report.Status = "TERKIRIM"
	}
	now := time.Now()
	report.CreatedAt = now
	report.UpdatedAt = now
	r.reports = append([]*model.ClassPerwalianReport{report}, r.reports...)
	return report, nil
}

func (r *memoryPerwalianRepository) VerifyClassReport(id, catatan string) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	for _, rep := range r.reports {
		if rep.ID == id {
			rep.Status = "TERVERIFIKASI"
			rep.CatatanVerifikasiDosen = &catatan
			rep.DiverifikasiAt = &now
			rep.UpdatedAt = now
			return rep, nil
		}
	}
	return nil, errors.New("laporan perwalian kelas tidak ditemukan")
}

func (r *memoryPerwalianRepository) AssignDosenWali(id, dosenWaliID, dosenWaliNama string) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, rep := range r.reports {
		if rep.ID == id {
			owner := dosenWaliID
			rep.DosenWaliID = &owner
			if strings.TrimSpace(dosenWaliNama) != "" {
				rep.DosenWaliNama = dosenWaliNama
			}
			rep.UpdatedAt = time.Now()
			return rep, nil
		}
	}
	return nil, errors.New("laporan perwalian kelas tidak ditemukan")
}

func (r *memoryPerwalianRepository) RecordReminder(id, oleh string, jumlah int, at time.Time) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, rep := range r.reports {
		if rep.ID == id {
			when, by := at, oleh
			rep.PengingatTerakhirAt = &when
			rep.PengingatOleh = &by
			rep.JumlahPengingat = jumlah
			copied := *rep
			return &copied, nil
		}
	}
	return nil, errors.New("laporan perwalian kelas tidak ditemukan")
}

func (r *memoryPerwalianRepository) FindClassReportByID(id string) (*model.ClassPerwalianReport, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, rep := range r.reports {
		if rep.ID == id {
			copied := *rep
			return &copied, nil
		}
	}
	return nil, nil
}

func (r *memoryPerwalianRepository) UpdateClassReport(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, rep := range r.reports {
		if rep.ID != id {
			continue
		}
		if rep.Status == "TERVERIFIKASI" {
			break
		}
		rep.Kelas = report.Kelas
		rep.Angkatan = report.Angkatan
		rep.KondisiUmum = report.KondisiUmum
		rep.KendalaAkademik = report.KendalaAkademik
		rep.KendalaNonAkademik = report.KendalaNonAkademik
		rep.AspirasiMahasiswa = report.AspirasiMahasiswa
		rep.MahasiswaPerhatian = report.MahasiswaPerhatian
		rep.Status = report.Status
		rep.UpdatedAt = time.Now()
		return rep, nil
	}
	return nil, errors.New("laporan perwalian kelas tidak ditemukan atau sudah diverifikasi")
}

func (r *memoryPerwalianRepository) FindAllAdvisorSessions(kelas, status string) ([]*model.AdvisorSessionNote, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.AdvisorSessionNote
	for _, s := range r.sessions {
		if kelas != "" && !strings.EqualFold(s.Kelas, kelas) {
			continue
		}
		if status != "" && !strings.EqualFold(s.Status, status) {
			continue
		}
		out = append(out, s)
	}
	return out, nil
}

func (r *memoryPerwalianRepository) CreateAdvisorSession(session *model.AdvisorSessionNote) (*model.AdvisorSessionNote, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if session.ID == "" {
		session.ID = uuid.New().String()
	}
	if session.Status == "" {
		session.Status = "SELESAI"
	}
	now := time.Now()
	session.CreatedAt = now
	session.UpdatedAt = now
	r.sessions = append([]*model.AdvisorSessionNote{session}, r.sessions...)
	return session, nil
}

func defaultStr(val, fallback string) string {
	if strings.TrimSpace(val) == "" {
		return fallback
	}
	return val
}
