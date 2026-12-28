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

type BeasiswaRepository interface {
	FindAllRecipients(status string) ([]*model.ScholarshipRecipient, error)
	CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error)
	FindAllWorkLogs(penerimaID, nim, status string) ([]*model.WorkLog, error)
	CreateWorkLog(log *model.WorkLog) (*model.WorkLog, error)
	VerifyWorkLog(id, status, catatan, verifikatorNama string) (*model.WorkLog, error)
	FindRecipientByID(id string) (*model.ScholarshipRecipient, error)
	UpdateRecipientStatus(id, status string) (*model.ScholarshipRecipient, error)
	AssignVerifier(id, verifikatorID, verifikatorNama string) (*model.ScholarshipRecipient, error)
	FindWorkLogByID(id string) (*model.WorkLog, error)
	UpdateWorkLog(id string, log *model.WorkLog) (*model.WorkLog, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseBeasiswaRepository struct {
	client *database.SupabaseClient
}

func NewSupabaseBeasiswaRepository(client *database.SupabaseClient) BeasiswaRepository {
	return &supabaseBeasiswaRepository{client: client}
}

func (r *supabaseBeasiswaRepository) FindAllRecipients(status string) ([]*model.ScholarshipRecipient, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.ScholarshipRecipient
	if err := r.client.Select("beasiswa_penerima", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil penerima beasiswa: %w", err)
	}
	return list, nil
}

func (r *supabaseBeasiswaRepository) CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error) {
	if rec.ID == "" {
		rec.ID = uuid.New().String()
	}
	if rec.Status == "" {
		rec.Status = "AKTIF"
	}
	if rec.KewajibanJam <= 0 {
		rec.KewajibanJam = 50
	}
	payload := map[string]interface{}{
		"id":                     rec.ID,
		"mahasiswa_id":           rec.MahasiswaID,
		"mahasiswa_nim":          rec.MahasiswaNIM,
		"mahasiswa_nama":         rec.MahasiswaNama,
		"angkatan":               rec.Angkatan,
		"program_studi":          defaultStr(rec.ProgramStudi, "Sistem Informasi"),
		"jenis_beasiswa":         rec.JenisBeasiswa,
		"pemberi_beasiswa":       rec.PemberiBeasiswa,
		"periode":                defaultStr(rec.Periode, "2024/2025 Ganjil"),
		"kewajiban_jam":          rec.KewajibanJam,
		"status":                 rec.Status,
		"dosen_verifikator_id":   rec.DosenVerifikatorID,
		"dosen_verifikator_nama": rec.DosenVerifikatorNama,
		"catatan":                rec.Catatan,
	}
	var inserted []*model.ScholarshipRecipient
	if err := r.client.Insert("beasiswa_penerima", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menambahkan penerima beasiswa: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return rec, nil
}

func (r *supabaseBeasiswaRepository) FindAllWorkLogs(penerimaID, nim, status string) ([]*model.WorkLog, error) {
	params := map[string]string{"order": "tanggal_kegiatan.desc"}
	if strings.TrimSpace(penerimaID) != "" {
		params["penerima_id"] = fmt.Sprintf("eq.%s", penerimaID)
	}
	if strings.TrimSpace(nim) != "" {
		params["mahasiswa_nim"] = fmt.Sprintf("eq.%s", nim)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.WorkLog
	if err := r.client.Select("jam_karya_logs", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil log jam karya: %w", err)
	}
	return list, nil
}

func (r *supabaseBeasiswaRepository) CreateWorkLog(log *model.WorkLog) (*model.WorkLog, error) {
	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                 log.ID,
		"penerima_id":        log.PenerimaID,
		"mahasiswa_nim":      log.MahasiswaNIM,
		"mahasiswa_nama":     log.MahasiswaNama,
		"tanggal_kegiatan":   log.TanggalKegiatan,
		"kategori":           defaultStr(log.Kategori, "LAINNYA"),
		"deskripsi_kegiatan": log.DeskripsiKegiatan,
		"jumlah_jam":         log.JumlahJam,
		"bukti_nama_berkas":  log.BuktiNamaBerkas,
		"status":             "MENUNGGU",
	}
	if log.BuktiURL != nil {
		payload["bukti_url"] = *log.BuktiURL
	}
	var inserted []*model.WorkLog
	if err := r.client.Insert("jam_karya_logs", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal mencatat jam karya: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return log, nil
}

func (r *supabaseBeasiswaRepository) VerifyWorkLog(id, status, catatan, verifikatorNama string) (*model.WorkLog, error) {
	now := time.Now().UTC()
	payload := map[string]interface{}{
		"status":                 status,
		"catatan_verifikator":    catatan,
		"dosen_verifikator_nama": verifikatorNama,
		"diverifikasi_at":        now.Format(time.RFC3339),
	}
	var updated []*model.WorkLog
	if err := r.client.Update("jam_karya_logs", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memverifikasi jam karya: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("log jam karya tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabaseBeasiswaRepository) FindRecipientByID(id string) (*model.ScholarshipRecipient, error) {
	var list []*model.ScholarshipRecipient
	params := map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}
	if err := r.client.Select("beasiswa_penerima", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil penerima beasiswa: %w", err)
	}
	if len(list) == 0 {
		return nil, nil
	}
	return list[0], nil
}

func (r *supabaseBeasiswaRepository) UpdateRecipientStatus(id, status string) (*model.ScholarshipRecipient, error) {
	var updated []*model.ScholarshipRecipient
	match := map[string]string{"id": fmt.Sprintf("eq.%s", id)}
	if err := r.client.Update("beasiswa_penerima", match, map[string]interface{}{"status": status}, &updated); err != nil {
		return nil, fmt.Errorf("gagal memperbarui status penerima beasiswa: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("penerima beasiswa tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabaseBeasiswaRepository) AssignVerifier(id, verifikatorID, verifikatorNama string) (*model.ScholarshipRecipient, error) {
	if !isUUIDString(verifikatorID) {
		return nil, errors.New("ID dosen verifikator harus berupa UUID yang valid")
	}
	payload := map[string]interface{}{
		"dosen_verifikator_id":   verifikatorID,
		"dosen_verifikator_nama": verifikatorNama,
		"updated_at":             time.Now().UTC().Format(time.RFC3339),
	}
	var updated []*model.ScholarshipRecipient
	if err := r.client.Update("beasiswa_penerima", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal menetapkan dosen verifikator: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("penerima beasiswa tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabaseBeasiswaRepository) FindWorkLogByID(id string) (*model.WorkLog, error) {
	var list []*model.WorkLog
	params := map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}
	if err := r.client.Select("jam_karya_logs", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil log jam karya: %w", err)
	}
	if len(list) == 0 {
		return nil, nil
	}
	return list[0], nil
}

// UpdateWorkLog mengajukan ulang log yang belum diverifikasi: status kembali
// MENUNGGU dan catatan verifikasi sebelumnya dikosongkan.
func (r *supabaseBeasiswaRepository) UpdateWorkLog(id string, log *model.WorkLog) (*model.WorkLog, error) {
	payload := map[string]interface{}{
		"tanggal_kegiatan":    log.TanggalKegiatan,
		"kategori":            defaultStr(log.Kategori, "LAINNYA"),
		"deskripsi_kegiatan":  log.DeskripsiKegiatan,
		"jumlah_jam":          log.JumlahJam,
		"bukti_nama_berkas":   log.BuktiNamaBerkas,
		"status":              "MENUNGGU",
		"catatan_verifikator": nil,
		"diverifikasi_at":     nil,
	}
	if log.BuktiURL != nil {
		payload["bukti_url"] = *log.BuktiURL
	}
	match := map[string]string{
		"id":     fmt.Sprintf("eq.%s", id),
		"status": "neq.TERVERIFIKASI",
	}
	var updated []*model.WorkLog
	if err := r.client.Update("jam_karya_logs", match, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memperbarui log jam karya: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("log jam karya tidak ditemukan atau sudah diverifikasi")
	}
	return updated[0], nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memoryBeasiswaRepository struct {
	mu         sync.RWMutex
	recipients []*model.ScholarshipRecipient
	logs       []*model.WorkLog
}

func NewMemoryBeasiswaRepository() BeasiswaRepository {
	now := time.Now()
	return &memoryBeasiswaRepository{
		recipients: []*model.ScholarshipRecipient{
			{
				ID:                   "bea-1",
				MahasiswaNIM:         "2211521010",
				MahasiswaNama:        "Rian Pratama",
				Angkatan:             2022,
				ProgramStudi:         "Sistem Informasi",
				JenisBeasiswa:        "KIP Kuliah Merdeka",
				PemberiBeasiswa:      "Puslapdik Kemendikbudristek",
				Periode:              "2024/2025 Ganjil",
				KewajibanJam:         50,
				JamTerverifikasi:     14,
				JamMenunggu:          4,
				Status:               "AKTIF",
				DosenVerifikatorNama: "Dr. Eng. Hendra Wijaya, M.Sc.",
				IsBerisiko:           true,
				CreatedAt:            now,
				UpdatedAt:            now,
			},
		},
		logs: []*model.WorkLog{
			// Jam yang sudah terverifikasi sebelumnya (sesuai JamTerverifikasi 14 pada bea-1).
			{
				ID:                "jk-0",
				PenerimaID:        "bea-1",
				MahasiswaNIM:      "2211521010",
				MahasiswaNama:     "Rian Pratama",
				TanggalKegiatan:   "2024-10-14",
				Kategori:          "ASISTENSI_LAB",
				DeskripsiKegiatan: "Asisten praktikum Basis Data",
				JumlahJam:         14,
				Status:            "TERVERIFIKASI",
				CreatedAt:         now,
				UpdatedAt:         now,
			},
			{
				ID:                "jk-1",
				PenerimaID:        "bea-1",
				MahasiswaNIM:      "2211521010",
				MahasiswaNama:     "Rian Pratama",
				TanggalKegiatan:   "2024-10-28",
				Kategori:          "ADMINISTRASI_PRODI",
				DeskripsiKegiatan: "Input data ke sistem SIMPRO",
				JumlahJam:         4,
				Status:            "MENUNGGU",
				CreatedAt:         now,
				UpdatedAt:         now,
			},
		},
	}
}

func (r *memoryBeasiswaRepository) FindAllRecipients(status string) ([]*model.ScholarshipRecipient, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.ScholarshipRecipient
	for _, rec := range r.recipients {
		if status != "" && !strings.EqualFold(rec.Status, status) {
			continue
		}
		out = append(out, rec)
	}
	return out, nil
}

func (r *memoryBeasiswaRepository) CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if rec.ID == "" {
		rec.ID = uuid.New().String()
	}
	if rec.Status == "" {
		rec.Status = "AKTIF"
	}
	now := time.Now()
	rec.CreatedAt = now
	rec.UpdatedAt = now
	r.recipients = append([]*model.ScholarshipRecipient{rec}, r.recipients...)
	return rec, nil
}

func (r *memoryBeasiswaRepository) FindAllWorkLogs(penerimaID, nim, status string) ([]*model.WorkLog, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.WorkLog
	for _, l := range r.logs {
		if penerimaID != "" && l.PenerimaID != penerimaID {
			continue
		}
		if nim != "" && l.MahasiswaNIM != nim {
			continue
		}
		if status != "" && !strings.EqualFold(l.Status, status) {
			continue
		}
		out = append(out, l)
	}
	return out, nil
}

func (r *memoryBeasiswaRepository) CreateWorkLog(log *model.WorkLog) (*model.WorkLog, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	log.Status = "MENUNGGU"
	now := time.Now()
	log.CreatedAt = now
	log.UpdatedAt = now
	r.logs = append([]*model.WorkLog{log}, r.logs...)
	r.recalculateRecipient(log.PenerimaID)
	return log, nil
}

func (r *memoryBeasiswaRepository) VerifyWorkLog(id, status, catatan, verifikatorNama string) (*model.WorkLog, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	for _, l := range r.logs {
		if l.ID == id {
			l.Status = status
			l.CatatanVerifikator = &catatan
			l.DosenVerifikatorNama = &verifikatorNama
			l.DiverifikasiAt = &now
			l.UpdatedAt = now
			r.recalculateRecipient(l.PenerimaID)
			return l, nil
		}
	}
	return nil, errors.New("log jam karya tidak ditemukan")
}

func (r *memoryBeasiswaRepository) FindRecipientByID(id string) (*model.ScholarshipRecipient, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, rec := range r.recipients {
		if rec.ID == id {
			copied := *rec
			return &copied, nil
		}
	}
	return nil, nil
}

func (r *memoryBeasiswaRepository) UpdateRecipientStatus(id, status string) (*model.ScholarshipRecipient, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, rec := range r.recipients {
		if rec.ID == id {
			rec.Status = status
			rec.UpdatedAt = time.Now()
			return rec, nil
		}
	}
	return nil, errors.New("penerima beasiswa tidak ditemukan")
}

func (r *memoryBeasiswaRepository) AssignVerifier(id, verifikatorID, verifikatorNama string) (*model.ScholarshipRecipient, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, rec := range r.recipients {
		if rec.ID == id {
			vid := verifikatorID
			rec.DosenVerifikatorID = &vid
			if strings.TrimSpace(verifikatorNama) != "" {
				rec.DosenVerifikatorNama = verifikatorNama
			}
			rec.UpdatedAt = time.Now()
			return rec, nil
		}
	}
	return nil, errors.New("penerima beasiswa tidak ditemukan")
}

func (r *memoryBeasiswaRepository) FindWorkLogByID(id string) (*model.WorkLog, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, l := range r.logs {
		if l.ID == id {
			copied := *l
			return &copied, nil
		}
	}
	return nil, nil
}

func (r *memoryBeasiswaRepository) UpdateWorkLog(id string, log *model.WorkLog) (*model.WorkLog, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, l := range r.logs {
		if l.ID != id {
			continue
		}
		if l.Status == "TERVERIFIKASI" {
			break
		}
		l.TanggalKegiatan = log.TanggalKegiatan
		l.Kategori = log.Kategori
		l.DeskripsiKegiatan = log.DeskripsiKegiatan
		l.JumlahJam = log.JumlahJam
		l.BuktiNamaBerkas = log.BuktiNamaBerkas
		if log.BuktiURL != nil {
			l.BuktiURL = log.BuktiURL
		}
		l.Status = "MENUNGGU"
		l.CatatanVerifikator = nil
		l.DiverifikasiAt = nil
		l.UpdatedAt = time.Now()
		r.recalculateRecipient(l.PenerimaID)
		return l, nil
	}
	return nil, errors.New("log jam karya tidak ditemukan atau sudah diverifikasi")
}

func (r *memoryBeasiswaRepository) recalculateRecipient(penerimaID string) {
	verified, pending := 0, 0
	for _, l := range r.logs {
		if l.PenerimaID == penerimaID {
			if l.Status == "TERVERIFIKASI" {
				verified += l.JumlahJam
			} else if l.Status == "MENUNGGU" {
				pending += l.JumlahJam
			}
		}
	}
	for _, rec := range r.recipients {
		if rec.ID == penerimaID {
			rec.JamTerverifikasi = verified
			rec.JamMenunggu = pending
			rec.IsBerisiko = float64(verified) < float64(rec.KewajibanJam)*0.5
			if verified >= rec.KewajibanJam && rec.KewajibanJam > 0 {
				rec.Status = "SELESAI"
			}
		}
	}
}
