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

type UkmRepository interface {
	FindAllDirectories(kategori, status string) ([]*model.UkmDirectory, error)
	CreateDirectory(dir *model.UkmDirectory) (*model.UkmDirectory, error)
	UpdateDirectory(id string, dir *model.UkmDirectory) (*model.UkmDirectory, error)
	FindAllMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error)
	CreateMembership(m *model.UkmMembership) (*model.UkmMembership, error)
	VerifyMembership(id, status, catatan, verifikator string) (*model.UkmMembership, error)
	GetParticipationStats() ([]*model.UkmParticipationStat, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseUkmRepository struct {
	client *database.SupabaseClient
}

func NewSupabaseUkmRepository(client *database.SupabaseClient) UkmRepository {
	return &supabaseUkmRepository{client: client}
}

func (r *supabaseUkmRepository) FindAllDirectories(kategori, status string) ([]*model.UkmDirectory, error) {
	params := map[string]string{"order": "nama_ukm.asc"}
	if strings.TrimSpace(kategori) != "" {
		params["kategori"] = fmt.Sprintf("eq.%s", kategori)
	}
	if strings.TrimSpace(status) != "" {
		params["status_aktif"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.UkmDirectory
	if err := r.client.Select("ukm_directories", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil direktori UKM: %w", err)
	}
	return list, nil
}

func (r *supabaseUkmRepository) CreateDirectory(dir *model.UkmDirectory) (*model.UkmDirectory, error) {
	if dir.ID == "" {
		dir.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                 dir.ID,
		"kode_ukm":           dir.KodeUkm,
		"nama_ukm":           dir.NamaUkm,
		"kategori":           defaultStr(dir.Kategori, "PENALARAN"),
		"dosen_pembina_id":   dir.DosenPembinaID,
		"dosen_pembina_nama": dir.DosenPembinaNama,
		"ketua_nim":          dir.KetuaNIM,
		"ketua_nama":         dir.KetuaNama,
		"kontak_email":       dir.KontakEmail,
		"kontak_telepon":     dir.KontakTelepon,
		"kontak_instagram":   dir.KontakInstagram,
		"deskripsi":          dir.Deskripsi,
		"jadwal_rutin":       dir.JadwalRutin,
		"status_aktif":       defaultStr(dir.StatusAktif, "AKTIF"),
	}
	var inserted []*model.UkmDirectory
	if err := r.client.Insert("ukm_directories", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menambahkan UKM: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return dir, nil
}

func (r *supabaseUkmRepository) UpdateDirectory(id string, dir *model.UkmDirectory) (*model.UkmDirectory, error) {
	payload := map[string]interface{}{
		"nama_ukm":           dir.NamaUkm,
		"kategori":           dir.Kategori,
		"dosen_pembina_nama": dir.DosenPembinaNama,
		"ketua_nim":          dir.KetuaNIM,
		"ketua_nama":         dir.KetuaNama,
		"deskripsi":          dir.Deskripsi,
		"jadwal_rutin":       dir.JadwalRutin,
		"status_aktif":       dir.StatusAktif,
	}
	// Kontak & dosen pembina hanya ditulis bila dikirim, agar pembaruan
	// sebagian tidak mengosongkan data yang sudah ada.
	if dir.KontakEmail != nil {
		payload["kontak_email"] = *dir.KontakEmail
	}
	if dir.KontakTelepon != nil {
		payload["kontak_telepon"] = *dir.KontakTelepon
	}
	if dir.KontakInstagram != nil {
		payload["kontak_instagram"] = *dir.KontakInstagram
	}
	if dir.DosenPembinaID != nil {
		payload["dosen_pembina_id"] = *dir.DosenPembinaID
	}
	var updated []*model.UkmDirectory
	if err := r.client.Update("ukm_directories", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memperbarui UKM: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("direktori UKM tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabaseUkmRepository) FindAllMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(ukmID) != "" {
		params["ukm_id"] = fmt.Sprintf("eq.%s", ukmID)
	}
	if strings.TrimSpace(nim) != "" {
		params["mahasiswa_nim"] = fmt.Sprintf("eq.%s", nim)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.UkmMembership
	if err := r.client.Select("ukm_memberships", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil keanggotaan UKM: %w", err)
	}
	return list, nil
}

func (r *supabaseUkmRepository) CreateMembership(m *model.UkmMembership) (*model.UkmMembership, error) {
	if m.ID == "" {
		m.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                   m.ID,
		"ukm_id":               m.UkmID,
		"ukm_nama":             m.UkmNama,
		"mahasiswa_nim":        m.MahasiswaNIM,
		"mahasiswa_nama":       m.MahasiswaNama,
		"angkatan":             m.Angkatan,
		"jabatan":              defaultStr(m.Jabatan, "ANGGOTA"),
		"periode_kepengurusan": defaultStr(m.PeriodeKepengurusan, "2024/2025"),
		"status":               "MENUNGGU",
		"catatan":              m.Catatan,
	}
	var inserted []*model.UkmMembership
	if err := r.client.Insert("ukm_memberships", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal mendaftarkan keanggotaan UKM: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return m, nil
}

func (r *supabaseUkmRepository) VerifyMembership(id, status, catatan, verifikator string) (*model.UkmMembership, error) {
	now := time.Now().UTC()
	payload := map[string]interface{}{
		"status":            status,
		"catatan":           catatan,
		"diverifikasi_oleh": verifikator,
		"diverifikasi_at":   now.Format(time.RFC3339),
	}
	var updated []*model.UkmMembership
	if err := r.client.Update("ukm_memberships", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memverifikasi keanggotaan UKM: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("pendaftaran keanggotaan UKM tidak ditemukan")
	}
	return updated[0], nil
}

func (r *supabaseUkmRepository) GetParticipationStats() ([]*model.UkmParticipationStat, error) {
	var list []*model.UkmParticipationStat
	if err := r.client.Select("ukm_participation_stats", map[string]string{"order": "angkatan.asc"}, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil rekap partisipasi UKM: %w", err)
	}
	return list, nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memoryUkmRepository struct {
	mu          sync.RWMutex
	directories []*model.UkmDirectory
	memberships []*model.UkmMembership
	stats       []*model.UkmParticipationStat
}

// MemoryUkmPembinaID adalah id dosen pembina contoh untuk UKM "ukm-1" di
// repositori memori (dipakai tes dan mode tanpa Supabase).
const MemoryUkmPembinaID = "u-dosen1"

func NewMemoryUkmRepository() UkmRepository {
	now := time.Now()
	pembinaID := MemoryUkmPembinaID
	return &memoryUkmRepository{
		directories: []*model.UkmDirectory{
			{
				ID:                 "ukm-1",
				KodeUkm:            "UKM-PEN-01",
				NamaUkm:            "Cyber Security & Forensic Community (CSFC)",
				Kategori:           "PENALARAN",
				DosenPembinaID:     &pembinaID,
				DosenPembinaNama:   "Dr. Eng. Hendra Wijaya, M.Sc.",
				KetuaNIM:           "220101030",
				KetuaNama:          "Reza Pratama",
				StatusAktif:        "AKTIF",
				JumlahAnggotaAktif: 48,
				CreatedAt:          now,
				UpdatedAt:          now,
			},
		},
		memberships: []*model.UkmMembership{
			{
				ID:                  "mem-1",
				UkmID:               "ukm-1",
				UkmNama:             "Cyber Security & Forensic Community (CSFC)",
				MahasiswaNIM:        "2211521010",
				MahasiswaNama:       "Muhammad Rizky Pratama",
				Angkatan:            2022,
				Jabatan:             "ANGGOTA",
				PeriodeKepengurusan: "2024/2025",
				Status:              "MENUNGGU",
				CreatedAt:           now,
			},
		},
		stats: []*model.UkmParticipationStat{
			{Angkatan: 2022, TotalMahasiswaAngkatan: 92, MahasiswaAktifUkm: 68, PersentaseAktif: 73.91, UpdatedAt: now},
			{Angkatan: 2023, TotalMahasiswaAngkatan: 96, MahasiswaAktifUkm: 74, PersentaseAktif: 77.08, UpdatedAt: now},
		},
	}
}

func (r *memoryUkmRepository) FindAllDirectories(kategori, status string) ([]*model.UkmDirectory, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.UkmDirectory
	for _, d := range r.directories {
		if kategori != "" && !strings.EqualFold(d.Kategori, kategori) {
			continue
		}
		if status != "" && !strings.EqualFold(d.StatusAktif, status) {
			continue
		}
		out = append(out, d)
	}
	return out, nil
}

func (r *memoryUkmRepository) CreateDirectory(dir *model.UkmDirectory) (*model.UkmDirectory, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if dir.ID == "" {
		dir.ID = uuid.New().String()
	}
	if dir.StatusAktif == "" {
		dir.StatusAktif = "AKTIF"
	}
	now := time.Now()
	dir.CreatedAt = now
	dir.UpdatedAt = now
	r.directories = append([]*model.UkmDirectory{dir}, r.directories...)
	return dir, nil
}

func (r *memoryUkmRepository) UpdateDirectory(id string, dir *model.UkmDirectory) (*model.UkmDirectory, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, existing := range r.directories {
		if existing.ID == id {
			if dir.NamaUkm != "" {
				existing.NamaUkm = dir.NamaUkm
			}
			if dir.Kategori != "" {
				existing.Kategori = dir.Kategori
			}
			if dir.StatusAktif != "" {
				existing.StatusAktif = dir.StatusAktif
			}
			if dir.DosenPembinaNama != "" {
				existing.DosenPembinaNama = dir.DosenPembinaNama
			}
			if dir.DosenPembinaID != nil {
				existing.DosenPembinaID = dir.DosenPembinaID
			}
			if dir.KetuaNIM != "" {
				existing.KetuaNIM = dir.KetuaNIM
			}
			if dir.KetuaNama != "" {
				existing.KetuaNama = dir.KetuaNama
			}
			if dir.KontakEmail != nil {
				existing.KontakEmail = dir.KontakEmail
			}
			if dir.KontakTelepon != nil {
				existing.KontakTelepon = dir.KontakTelepon
			}
			if dir.KontakInstagram != nil {
				existing.KontakInstagram = dir.KontakInstagram
			}
			if dir.Deskripsi != nil {
				existing.Deskripsi = dir.Deskripsi
			}
			if dir.JadwalRutin != nil {
				existing.JadwalRutin = dir.JadwalRutin
			}
			existing.UpdatedAt = time.Now()
			return existing, nil
		}
	}
	return nil, errors.New("direktori UKM tidak ditemukan")
}

func (r *memoryUkmRepository) FindAllMemberships(ukmID, nim, status string) ([]*model.UkmMembership, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.UkmMembership
	for _, m := range r.memberships {
		if ukmID != "" && m.UkmID != ukmID {
			continue
		}
		if nim != "" && m.MahasiswaNIM != nim {
			continue
		}
		if status != "" && !strings.EqualFold(m.Status, status) {
			continue
		}
		out = append(out, m)
	}
	return out, nil
}

func (r *memoryUkmRepository) CreateMembership(m *model.UkmMembership) (*model.UkmMembership, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if m.ID == "" {
		m.ID = uuid.New().String()
	}
	m.Status = "MENUNGGU"
	m.CreatedAt = time.Now()
	r.memberships = append([]*model.UkmMembership{m}, r.memberships...)
	return m, nil
}

func (r *memoryUkmRepository) VerifyMembership(id, status, catatan, verifikator string) (*model.UkmMembership, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	for _, m := range r.memberships {
		if m.ID == id {
			m.Status = status
			m.Catatan = &catatan
			m.DiverifikasiOleh = &verifikator
			m.DiverifikasiAt = &now
			if status == "TERVERIFIKASI" {
				for _, d := range r.directories {
					if d.ID == m.UkmID {
						d.JumlahAnggotaAktif++
					}
				}
			}
			return m, nil
		}
	}
	return nil, errors.New("keanggotaan UKM tidak ditemukan")
}

func (r *memoryUkmRepository) GetParticipationStats() ([]*model.UkmParticipationStat, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.stats, nil
}
