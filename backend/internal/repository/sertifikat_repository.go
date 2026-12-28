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

type SertifikatRepository interface {
	FindAll(kategori, status, nim string) ([]*model.StudentCertificate, error)
	Create(cert *model.StudentCertificate) (*model.StudentCertificate, error)
	Verify(id, status, alasanPenolakan, catatanPerbaikan, verifikatorNama string) (*model.StudentCertificate, error)
	FindByID(id string) (*model.StudentCertificate, error)
	// Update hanya berlaku untuk sertifikat berstatus DRAF atau DITOLAK.
	Update(id string, cert *model.StudentCertificate) (*model.StudentCertificate, error)
	// Delete hanya berlaku untuk sertifikat berstatus DRAF.
	Delete(id string) error
	// RecordExpiryReminder menandai pengingat perpanjangan sudah dikirim (hanya
	// untuk sertifikat terverifikasi).
	RecordExpiryReminder(id string, at time.Time) (*model.StudentCertificate, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseSertifikatRepository struct {
	client *database.SupabaseClient
}

func NewSupabaseSertifikatRepository(client *database.SupabaseClient) SertifikatRepository {
	return &supabaseSertifikatRepository{client: client}
}

func (r *supabaseSertifikatRepository) FindAll(kategori, status, nim string) ([]*model.StudentCertificate, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(kategori) != "" {
		params["kategori"] = fmt.Sprintf("eq.%s", kategori)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	if strings.TrimSpace(nim) != "" {
		params["mahasiswa_nim"] = fmt.Sprintf("eq.%s", nim)
	}
	var list []*model.StudentCertificate
	if err := r.client.Select("student_certificates", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil sertifikat mahasiswa: %w", err)
	}
	return list, nil
}

func (r *supabaseSertifikatRepository) Create(cert *model.StudentCertificate) (*model.StudentCertificate, error) {
	if cert.ID == "" {
		cert.ID = uuid.New().String()
	}
	if cert.Status == "" {
		cert.Status = "MENUNGGU"
	}
	payload := map[string]interface{}{
		"id":                 cert.ID,
		"mahasiswa_id":       cert.MahasiswaID,
		"mahasiswa_nim":      cert.MahasiswaNIM,
		"mahasiswa_nama":     cert.MahasiswaNama,
		"angkatan":           cert.Angkatan,
		"kategori":           defaultStr(cert.Kategori, "BAHASA"),
		"jenis_sertifikasi":  cert.JenisSertifikasi,
		"lembaga_penerbit":   cert.LembagaPenerbit,
		"nomor_sertifikat":   cert.NomorSertifikat,
		"skor_level":         cert.SkorLevel,
		"nilai_numerik":      cert.NilaiNumerik,
		"tanggal_terbit":     cert.TanggalTerbit,
		"tanggal_kedaluwarsa": cert.TanggalKedaluwarsa,
		"is_seumur_hidup":    cert.IsSeumurHidup,
		"berkas_url":         cert.BerkasURL,
		"berkas_nama":        cert.BerkasNama,
		"berkas_ukuran":      cert.BerkasUkuran,
		"status":             cert.Status,
	}
	var inserted []*model.StudentCertificate
	if err := r.client.Insert("student_certificates", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal mengunggah sertifikat: %w", err)
	}
	_ = r.client.Insert("certificate_audit_logs", map[string]interface{}{
		"id":             uuid.New().String(),
		"certificate_id": cert.ID,
		"aksi":           "UNGGAH",
		"aktor_nama":     cert.MahasiswaNama,
		"aktor_role":     "MAHASISWA",
		"status_baru":    cert.Status,
	}, nil)
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return cert, nil
}

func (r *supabaseSertifikatRepository) Verify(id, status, alasanPenolakan, catatanPerbaikan, verifikatorNama string) (*model.StudentCertificate, error) {
	now := time.Now().UTC()
	payload := map[string]interface{}{
		"status":            status,
		"alasan_penolakan":  alasanPenolakan,
		"catatan_perbaikan": catatanPerbaikan,
		"diverifikasi_oleh": verifikatorNama,
		"diverifikasi_at":   now.Format(time.RFC3339),
	}
	var updated []*model.StudentCertificate
	if err := r.client.Update("student_certificates", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memverifikasi sertifikat: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("sertifikat mahasiswa tidak ditemukan")
	}
	_ = r.client.Insert("certificate_audit_logs", map[string]interface{}{
		"id":             uuid.New().String(),
		"certificate_id": id,
		"aksi":           status,
		"aktor_nama":     defaultStr(verifikatorNama, "Dosen Verifikator"),
		"aktor_role":     "DOSEN_VERIFIKATOR",
		"status_baru":    status,
		"catatan":        defaultStr(catatanPerbaikan, alasanPenolakan),
	}, nil)
	return updated[0], nil
}

func (r *supabaseSertifikatRepository) FindByID(id string) (*model.StudentCertificate, error) {
	var list []*model.StudentCertificate
	params := map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}
	if err := r.client.Select("student_certificates", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil sertifikat mahasiswa: %w", err)
	}
	if len(list) == 0 {
		return nil, nil
	}
	return list[0], nil
}

func (r *supabaseSertifikatRepository) Update(id string, cert *model.StudentCertificate) (*model.StudentCertificate, error) {
	payload := map[string]interface{}{
		"mahasiswa_nama":      cert.MahasiswaNama,
		"angkatan":            cert.Angkatan,
		"kategori":            defaultStr(cert.Kategori, "BAHASA"),
		"jenis_sertifikasi":   cert.JenisSertifikasi,
		"lembaga_penerbit":    cert.LembagaPenerbit,
		"nomor_sertifikat":    cert.NomorSertifikat,
		"skor_level":          cert.SkorLevel,
		"nilai_numerik":       cert.NilaiNumerik,
		"tanggal_terbit":      cert.TanggalTerbit,
		"tanggal_kedaluwarsa": cert.TanggalKedaluwarsa,
		"is_seumur_hidup":     cert.IsSeumurHidup,
		"berkas_url":          cert.BerkasURL,
		"berkas_nama":         cert.BerkasNama,
		"berkas_ukuran":       cert.BerkasUkuran,
		"status":              cert.Status,
		"alasan_penolakan":    nil,
		"catatan_perbaikan":   nil,
	}
	match := map[string]string{
		"id":     fmt.Sprintf("eq.%s", id),
		"status": "in.(DRAF,DITOLAK)",
	}
	var updated []*model.StudentCertificate
	if err := r.client.Update("student_certificates", match, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memperbarui sertifikat: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("sertifikat tidak ditemukan atau tidak dapat diubah")
	}
	_ = r.client.Insert("certificate_audit_logs", map[string]interface{}{
		"id":             uuid.New().String(),
		"certificate_id": id,
		"aksi":           "PERBARUI",
		"aktor_nama":     cert.MahasiswaNama,
		"aktor_role":     "MAHASISWA",
		"status_baru":    cert.Status,
	}, nil)
	return updated[0], nil
}

func (r *supabaseSertifikatRepository) Delete(id string) error {
	match := map[string]string{
		"id":     fmt.Sprintf("eq.%s", id),
		"status": "eq.DRAF",
	}
	if err := r.client.Delete("student_certificates", match); err != nil {
		return fmt.Errorf("gagal menghapus draf sertifikat: %w", err)
	}
	return nil
}

func (r *supabaseSertifikatRepository) RecordExpiryReminder(id string, at time.Time) (*model.StudentCertificate, error) {
	payload := map[string]interface{}{
		"notifikasi_kedaluwarsa_terkirim": true,
		"tanggal_notifikasi_kedaluwarsa":  at.UTC().Format(time.RFC3339),
	}
	match := map[string]string{
		"id":     fmt.Sprintf("eq.%s", id),
		"status": "eq.TERVERIFIKASI",
	}
	var updated []*model.StudentCertificate
	if err := r.client.Update("student_certificates", match, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal mencatat pengingat sertifikat: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("sertifikat terverifikasi tidak ditemukan")
	}
	return updated[0], nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memorySertifikatRepository struct {
	mu    sync.RWMutex
	certs []*model.StudentCertificate
}

func NewMemorySertifikatRepository() SertifikatRepository {
	now := time.Now()
	expSoon := now.AddDate(0, 1, 0).Format("2006-01-02")
	return &memorySertifikatRepository{
		certs: []*model.StudentCertificate{
			{
				ID:               "cert-1",
				MahasiswaNIM:     "2211521010",
				MahasiswaNama:    "Rian Pratama",
				Angkatan:         2022,
				Kategori:         "BAHASA",
				JenisSertifikasi: "TOEFL ITP",
				LembagaPenerbit:  "ETS / IIEF",
				NomorSertifikat:  "ETS-2024-88912",
				SkorLevel:        "587",
				TanggalTerbit:    "2024-02-15",
				TanggalKedaluwarsa: &expSoon,
				Status:           "MENUNGGU",
				CreatedAt:        now,
				UpdatedAt:        now,
			},
		},
	}
}

func (r *memorySertifikatRepository) FindAll(kategori, status, nim string) ([]*model.StudentCertificate, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.StudentCertificate
	for _, c := range r.certs {
		if kategori != "" && !strings.EqualFold(c.Kategori, kategori) {
			continue
		}
		if status != "" && !strings.EqualFold(c.Status, status) {
			continue
		}
		if nim != "" && c.MahasiswaNIM != nim {
			continue
		}
		out = append(out, c)
	}
	return out, nil
}

func (r *memorySertifikatRepository) Create(cert *model.StudentCertificate) (*model.StudentCertificate, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if cert.ID == "" {
		cert.ID = uuid.New().String()
	}
	if cert.Status == "" {
		cert.Status = "MENUNGGU"
	}
	now := time.Now()
	cert.CreatedAt = now
	cert.UpdatedAt = now
	r.certs = append([]*model.StudentCertificate{cert}, r.certs...)
	return cert, nil
}

func (r *memorySertifikatRepository) Verify(id, status, alasanPenolakan, catatanPerbaikan, verifikatorNama string) (*model.StudentCertificate, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	for _, c := range r.certs {
		if c.ID == id {
			c.Status = status
			c.AlasanPenolakan = &alasanPenolakan
			c.CatatanPerbaikan = &catatanPerbaikan
			c.DiverifikasiOleh = &verifikatorNama
			c.DiverifikasiAt = &now
			c.UpdatedAt = now
			return c, nil
		}
	}
	return nil, errors.New("sertifikat mahasiswa tidak ditemukan")
}

func (r *memorySertifikatRepository) FindByID(id string) (*model.StudentCertificate, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, c := range r.certs {
		if c.ID == id {
			copied := *c
			return &copied, nil
		}
	}
	return nil, nil
}

func (r *memorySertifikatRepository) Update(id string, cert *model.StudentCertificate) (*model.StudentCertificate, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, c := range r.certs {
		if c.ID != id {
			continue
		}
		if c.Status != "DRAF" && c.Status != "DITOLAK" {
			break
		}
		c.MahasiswaNama = cert.MahasiswaNama
		c.Angkatan = cert.Angkatan
		c.Kategori = cert.Kategori
		c.JenisSertifikasi = cert.JenisSertifikasi
		c.LembagaPenerbit = cert.LembagaPenerbit
		c.NomorSertifikat = cert.NomorSertifikat
		c.SkorLevel = cert.SkorLevel
		c.NilaiNumerik = cert.NilaiNumerik
		c.TanggalTerbit = cert.TanggalTerbit
		c.TanggalKedaluwarsa = cert.TanggalKedaluwarsa
		c.IsSeumurHidup = cert.IsSeumurHidup
		c.BerkasURL = cert.BerkasURL
		c.BerkasNama = cert.BerkasNama
		c.BerkasUkuran = cert.BerkasUkuran
		c.Status = cert.Status
		c.AlasanPenolakan = nil
		c.CatatanPerbaikan = nil
		c.UpdatedAt = time.Now()
		return c, nil
	}
	return nil, errors.New("sertifikat tidak ditemukan atau tidak dapat diubah")
}

func (r *memorySertifikatRepository) Delete(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, c := range r.certs {
		if c.ID == id && c.Status == "DRAF" {
			r.certs = append(r.certs[:i], r.certs[i+1:]...)
			return nil
		}
	}
	return errors.New("draf sertifikat tidak ditemukan")
}

func (r *memorySertifikatRepository) RecordExpiryReminder(id string, at time.Time) (*model.StudentCertificate, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, c := range r.certs {
		if c.ID == id && c.Status == "TERVERIFIKASI" {
			c.NotifikasiKedaluwarsaTerkirim = true
			c.TanggalNotifikasiKedaluwarsa = &at
			c.UpdatedAt = time.Now()
			copied := *c
			return &copied, nil
		}
	}
	return nil, errors.New("sertifikat terverifikasi tidak ditemukan")
}
