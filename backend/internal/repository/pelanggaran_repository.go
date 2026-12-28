package repository

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

type PelanggaranRepository interface {
	FindAllViolations(nim, status string) ([]*model.StudentViolation, error)
	CreateViolation(v *model.StudentViolation) (*model.StudentViolation, error)
	// UpdateViolationAssignment mengganti Dosen Verifikator dan Dosen Wali kasus.
	UpdateViolationAssignment(id string, verifikatorID *string, verifikatorNama string, waliID *string, waliNama string) (*model.StudentViolation, error)
	FindAllSanctionLogs(violationID, nim, status string) ([]*model.SanctionActivityLog, error)
	CreateSanctionLog(log *model.SanctionActivityLog) (*model.SanctionActivityLog, error)
	VerifySanctionLog(id, status, catatan, verifikator string) (*model.SanctionActivityLog, error)
	FindAllRetentionLogs() ([]*model.ViolationRetentionLog, error)
	PurgeInactiveStudentViolations(nim, reason, operator string) (*model.ViolationRetentionLog, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabasePelanggaranRepository struct {
	client *database.SupabaseClient
}

func NewSupabasePelanggaranRepository(client *database.SupabaseClient) PelanggaranRepository {
	return &supabasePelanggaranRepository{client: client}
}

func (r *supabasePelanggaranRepository) FindAllViolations(nim, status string) ([]*model.StudentViolation, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(nim) != "" {
		params["mahasiswa_nim"] = fmt.Sprintf("eq.%s", nim)
	}
	if strings.TrimSpace(status) != "" {
		params["status_sanksi"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.StudentViolation
	if err := r.client.Select("student_violations", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil data pelanggaran: %w", err)
	}
	return list, nil
}

func (r *supabasePelanggaranRepository) CreateViolation(v *model.StudentViolation) (*model.StudentViolation, error) {
	if v.ID == "" {
		v.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                     v.ID,
		"mahasiswa_nim":          v.MahasiswaNIM,
		"mahasiswa_nama":         v.MahasiswaNama,
		"angkatan":               v.Angkatan,
		"status_mahasiswa":       defaultStr(v.StatusMahasiswa, "AKTIF"),
		"tanggal_pelanggaran":    defaultStr(v.TanggalPelanggaran, time.Now().Format("2006-01-02")),
		"jenis_pelanggaran":      defaultStr(v.JenisPelanggaran, "AKADEMIK"),
		"tingkat":                defaultStr(v.Tingkat, "SEDANG"),
		"judul_kasus":            v.JudulKasus,
		"uraian":                 v.Uraian,
		"dasar_keputusan":        v.DasarKeputusan,
		"total_jam_sanksi":       v.TotalJamSanksi,
		"jam_sanksi_terpenuhi":   0,
		"status_sanksi":          "BELUM_DIMULAI",
		"dosen_pencatat_id":      v.DosenPencatatID,
		"dosen_pencatat_nama":    v.DosenPencatatNama,
		"dosen_wali_id":          v.DosenWaliID,
		"dosen_wali_nama":        v.DosenWaliNama,
		"dosen_verifikator_id":   v.DosenVerifikatorID,
		"dosen_verifikator_nama": v.DosenVerifikatorNama,
	}
	var inserted []*model.StudentViolation
	if err := r.client.Insert("student_violations", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal mencatat pelanggaran: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return v, nil
}

func (r *supabasePelanggaranRepository) UpdateViolationAssignment(id string, verifikatorID *string, verifikatorNama string, waliID *string, waliNama string) (*model.StudentViolation, error) {
	payload := map[string]interface{}{
		"dosen_verifikator_id":   verifikatorID,
		"dosen_verifikator_nama": verifikatorNama,
		"dosen_wali_id":          waliID,
		"dosen_wali_nama":        waliNama,
		"updated_at":             time.Now().UTC().Format(time.RFC3339),
	}
	var updated []*model.StudentViolation
	if err := r.client.Update("student_violations", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal mengubah penugasan dosen kasus: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("data pelanggaran tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabasePelanggaranRepository) FindAllSanctionLogs(violationID, nim, status string) ([]*model.SanctionActivityLog, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(violationID) != "" {
		params["violation_id"] = fmt.Sprintf("eq.%s", violationID)
	}
	if strings.TrimSpace(nim) != "" {
		params["mahasiswa_nim"] = fmt.Sprintf("eq.%s", nim)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.SanctionActivityLog
	if err := r.client.Select("sanction_activity_logs", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil log pelaksanaan sanksi: %w", err)
	}
	return list, nil
}

func (r *supabasePelanggaranRepository) CreateSanctionLog(log *model.SanctionActivityLog) (*model.SanctionActivityLog, error) {
	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":              log.ID,
		"violation_id":    log.ViolationID,
		"mahasiswa_nim":   log.MahasiswaNIM,
		"mahasiswa_nama":  log.MahasiswaNama,
		"tanggal":         defaultStr(log.Tanggal, time.Now().Format("2006-01-02")),
		"durasi_jam":      log.DurasiJam,
		"lokasi":          log.Lokasi,
		"uraian_kegiatan": log.UraianKegiatan,
		"bukti_url":       log.BuktiURL,
		"status":          "MENUNGGU",
	}
	var inserted []*model.SanctionActivityLog
	if err := r.client.Insert("sanction_activity_logs", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal mencatat pelaksanaan sanksi: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return log, nil
}

func (r *supabasePelanggaranRepository) VerifySanctionLog(id, status, catatan, verifikator string) (*model.SanctionActivityLog, error) {
	now := time.Now().UTC()
	payload := map[string]interface{}{
		"status":              status,
		"catatan_verifikator": catatan,
		"diverifikasi_oleh":   verifikator,
		"diverifikasi_at":     now.Format(time.RFC3339),
	}
	var updated []*model.SanctionActivityLog
	if err := r.client.Update("sanction_activity_logs", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memverifikasi pelaksanaan sanksi: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("log pelaksanaan sanksi tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabasePelanggaranRepository) FindAllRetentionLogs() ([]*model.ViolationRetentionLog, error) {
	var list []*model.ViolationRetentionLog
	if err := r.client.Select("violation_retention_logs", map[string]string{"order": "tanggal_hapus.desc"}, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil log retensi UU PDP: %w", err)
	}
	return list, nil
}

func (r *supabasePelanggaranRepository) PurgeInactiveStudentViolations(nim, reason, operator string) (*model.ViolationRetentionLog, error) {
	if err := r.client.Delete("student_violations", map[string]string{"mahasiswa_nim": fmt.Sprintf("eq.%s", nim)}); err != nil {
		return nil, fmt.Errorf("gagal menghapus permanen data pelanggaran: %w", err)
	}
	hash := sha256Hex(nim)
	entry := map[string]interface{}{
		"id":             uuid.New().String(),
		"alasan_status":  reason,
		"mahasiswa_hash": "SHA256:" + hash,
		"operator":       defaultStr(operator, "Dr. Ahmad Fauzi, M.T. (Kaprodi)"),
		"catatan_audit":  fmt.Sprintf("Penghapusan permanen data pelanggaran mahasiswa non-aktif (%s) sesuai FR-13 & UU PDP No. 27/2022.", reason),
	}
	var inserted []*model.ViolationRetentionLog
	if err := r.client.Insert("violation_retention_logs", entry, &inserted); err != nil {
		return nil, fmt.Errorf("data terhapus tetapi gagal mencatat log retensi: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return nil, nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memoryPelanggaranRepository struct {
	mu            sync.RWMutex
	violations    []*model.StudentViolation
	sanctions     []*model.SanctionActivityLog
	retentionLogs []*model.ViolationRetentionLog
}

// Akun persona mode memori yang ditugaskan pada kasus contoh vio-1.
const (
	MemoryPelanggaranPencatatID = "a0000000-0000-0000-0000-000000000001" // Dr. Ahmad Fauzi (Kaprodi & Dosen)
	MemoryPelanggaranDosenID    = "a0000000-0000-0000-0000-000000000004" // Ir. Hendra Wijaya (Dosen Wali & Verifikator)
)

func memoryLecturer(id string) *string { return &id }

func NewMemoryPelanggaranRepository() PelanggaranRepository {
	now := time.Now()
	return &memoryPelanggaranRepository{
		violations: []*model.StudentViolation{
			{
				ID:                   "vio-1",
				MahasiswaNIM:         "220101088",
				MahasiswaNama:        "Budi Darmawan",
				Angkatan:             2022,
				StatusMahasiswa:      "AKTIF",
				TanggalPelanggaran:   "2024-10-05",
				JenisPelanggaran:     "AKADEMIK",
				Tingkat:              "SEDANG",
				JudulKasus:           "Plagiarisme Kode Sumber Tugas Besar",
				Uraian:               "Menyalin kode tanpa sitasi.",
				DasarKeputusan:       "BA-KOMISI-ETIK/2024/X/012",
				TotalJamSanksi:       20,
				JamSanksiTerpenuhi:   12,
				StatusSanksi:         "DALAM_PROSES",
				DosenPencatatID:      memoryLecturer(MemoryPelanggaranPencatatID),
				DosenPencatatNama:    "Dr. Ahmad Fauzi, M.T.",
				DosenWaliID:          memoryLecturer(MemoryPelanggaranDosenID),
				DosenWaliNama:        "Ir. Hendra Wijaya, M.Sc.",
				DosenVerifikatorID:   memoryLecturer(MemoryPelanggaranDosenID),
				DosenVerifikatorNama: "Ir. Hendra Wijaya, M.Sc.",
				CreatedAt:            now,
				UpdatedAt:            now,
			},
		},
		sanctions: []*model.SanctionActivityLog{
			{
				ID:             "sanc-1",
				ViolationID:    "vio-1",
				MahasiswaNIM:   "220101088",
				MahasiswaNama:  "Budi Darmawan",
				Tanggal:        "2024-10-29",
				DurasiJam:      8,
				Lokasi:         "Perpustakaan Pusat",
				UraianKegiatan: "Penataan rak koleksi buku TI",
				Status:         "MENUNGGU",
				CreatedAt:      now,
			},
		},
		retentionLogs: []*model.ViolationRetentionLog{
			{
				ID:            "ret-1",
				TanggalHapus:  now,
				AlasanStatus:  "LULUS",
				MahasiswaHash: "SHA256:7e1f4a9b",
				Operator:      "Dr. Ahmad Fauzi, M.T. (Kaprodi)",
				CatatanAudit:  "Penghapusan permanen data sanksi alumni sesuai UU PDP No. 27/2022.",
				CreatedAt:     now,
			},
		},
	}
}

func (r *memoryPelanggaranRepository) FindAllViolations(nim, status string) ([]*model.StudentViolation, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.StudentViolation
	for _, v := range r.violations {
		if nim != "" && v.MahasiswaNIM != nim {
			continue
		}
		if status != "" && !strings.EqualFold(v.StatusSanksi, status) {
			continue
		}
		out = append(out, v)
	}
	return out, nil
}

func (r *memoryPelanggaranRepository) CreateViolation(v *model.StudentViolation) (*model.StudentViolation, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if v.ID == "" {
		v.ID = uuid.New().String()
	}
	v.StatusSanksi = "BELUM_DIMULAI"
	v.JamSanksiTerpenuhi = 0
	now := time.Now()
	v.CreatedAt = now
	v.UpdatedAt = now
	r.violations = append([]*model.StudentViolation{v}, r.violations...)
	return v, nil
}

func (r *memoryPelanggaranRepository) UpdateViolationAssignment(id string, verifikatorID *string, verifikatorNama string, waliID *string, waliNama string) (*model.StudentViolation, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, v := range r.violations {
		if v.ID != id {
			continue
		}
		v.DosenVerifikatorID, v.DosenVerifikatorNama = verifikatorID, verifikatorNama
		v.DosenWaliID, v.DosenWaliNama = waliID, waliNama
		v.UpdatedAt = time.Now()
		out := *v
		return &out, nil
	}
	return nil, errors.New("data pelanggaran tidak ditemukan")
}

func (r *memoryPelanggaranRepository) FindAllSanctionLogs(violationID, nim, status string) ([]*model.SanctionActivityLog, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.SanctionActivityLog
	for _, s := range r.sanctions {
		if violationID != "" && s.ViolationID != violationID {
			continue
		}
		if nim != "" && s.MahasiswaNIM != nim {
			continue
		}
		if status != "" && !strings.EqualFold(s.Status, status) {
			continue
		}
		out = append(out, s)
	}
	return out, nil
}

func (r *memoryPelanggaranRepository) CreateSanctionLog(log *model.SanctionActivityLog) (*model.SanctionActivityLog, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	log.Status = "MENUNGGU"
	log.CreatedAt = time.Now()
	r.sanctions = append([]*model.SanctionActivityLog{log}, r.sanctions...)
	return log, nil
}

func (r *memoryPelanggaranRepository) VerifySanctionLog(id, status, catatan, verifikator string) (*model.SanctionActivityLog, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	for _, s := range r.sanctions {
		if s.ID == id {
			prevStatus := s.Status
			s.Status = status
			s.CatatanVerifikator = &catatan
			s.DiverifikasiOleh = &verifikator
			s.DiverifikasiAt = &now

			// Update parent violation hours & completion status (FR-11)
			if status == "TERVERIFIKASI" && prevStatus != "TERVERIFIKASI" {
				for _, v := range r.violations {
					if v.ID == s.ViolationID {
						v.JamSanksiTerpenuhi += s.DurasiJam
						if v.JamSanksiTerpenuhi >= v.TotalJamSanksi && v.TotalJamSanksi > 0 {
							v.StatusSanksi = "SELESAI"
						} else if v.JamSanksiTerpenuhi > 0 {
							v.StatusSanksi = "DALAM_PROSES"
						}
						v.UpdatedAt = now
					}
				}
			}
			return s, nil
		}
	}
	return nil, errors.New("log pelaksanaan sanksi tidak ditemukan")
}

func (r *memoryPelanggaranRepository) FindAllRetentionLogs() ([]*model.ViolationRetentionLog, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.retentionLogs, nil
}

func (r *memoryPelanggaranRepository) PurgeInactiveStudentViolations(nim, reason, operator string) (*model.ViolationRetentionLog, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var remaining []*model.StudentViolation
	for _, v := range r.violations {
		if v.MahasiswaNIM != nim {
			remaining = append(remaining, v)
		}
	}
	r.violations = remaining

	var remainingSanctions []*model.SanctionActivityLog
	for _, s := range r.sanctions {
		if s.MahasiswaNIM != nim {
			remainingSanctions = append(remainingSanctions, s)
		}
	}
	r.sanctions = remainingSanctions

	now := time.Now()
	entry := &model.ViolationRetentionLog{
		ID:            uuid.New().String(),
		TanggalHapus:  now,
		AlasanStatus:  reason,
		MahasiswaHash: "SHA256:" + sha256Hex(nim),
		Operator:      defaultStr(operator, "Dr. Ahmad Fauzi, M.T. (Kaprodi)"),
		CatatanAudit:  fmt.Sprintf("Penghapusan permanen data pelanggaran mahasiswa non-aktif (%s) sesuai FR-13 & UU PDP No. 27/2022.", reason),
		CreatedAt:     now,
	}
	r.retentionLogs = append([]*model.ViolationRetentionLog{entry}, r.retentionLogs...)
	return entry, nil
}

func sha256Hex(input string) string {
	sum := sha256.Sum256([]byte(input))
	return hex.EncodeToString(sum[:])
}
