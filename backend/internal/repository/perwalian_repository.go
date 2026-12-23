package repository

import (
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

type PerwalianRepository interface {
	FindAll() ([]*model.ClassPerwalianReport, error)
	FindByID(id string) (*model.ClassPerwalianReport, error)
	Create(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	Update(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error)
	Delete(id string) error
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabasePerwalianRepository struct {
	client database.Store
}

func NewSupabasePerwalianRepository(client database.Store) PerwalianRepository {
	return &supabasePerwalianRepository{client: client}
}

func (r *supabasePerwalianRepository) FindAll() ([]*model.ClassPerwalianReport, error) {
	var reports []*model.ClassPerwalianReport
	if err := r.client.Select("laporan_perwalian_kelas", map[string]string{
		"order": "created_at.desc",
	}, &reports); err != nil {
		return nil, fmt.Errorf("gagal mengambil laporan perwalian: %w", err)
	}
	return reports, nil
}

func (r *supabasePerwalianRepository) FindByID(id string) (*model.ClassPerwalianReport, error) {
	var reports []*model.ClassPerwalianReport
	if err := r.client.Select("laporan_perwalian_kelas", map[string]string{
		"id":    fmt.Sprintf("eq.%s", id),
		"limit": "1",
	}, &reports); err != nil || len(reports) == 0 {
		return nil, errors.New("laporan perwalian tidak ditemukan")
	}
	return reports[0], nil
}

func (r *supabasePerwalianRepository) Create(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if report.ID == "" {
		report.ID = uuid.New().String()
	}
	if report.MahasiswaPerhatian == nil {
		report.MahasiswaPerhatian = []model.AttentionStudent{}
	}
	payload := map[string]interface{}{
		"id":                   report.ID,
		"kelas":                report.Kelas,
		"angkatan":             report.Angkatan,
		"semester":             report.Semester,
		"tahun_akademik":       report.TahunAkademik,
		"ketua_kelas_nim":      report.KetuaKelasNIM,
		"ketua_kelas_nama":     report.KetuaKelasNama,
		"dosen_wali_nama":      report.DosenWaliNama,
		"kondisi_umum":         report.KondisiUmum,
		"kendala_akademik":     report.KendalaAkademik,
		"kendala_non_akademik": report.KendalaNonAkademik,
		"aspirasi_mahasiswa":   report.AspirasiMahasiswa,
		"mahasiswa_perhatian":  report.MahasiswaPerhatian,
		"status":               string(report.Status),
	}
	if isUUID(report.DosenWaliID) {
		payload["dosen_wali_id"] = report.DosenWaliID
	}
	var inserted []*model.ClassPerwalianReport
	if err := r.client.Insert("laporan_perwalian_kelas", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal membuat laporan perwalian: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return r.FindByID(report.ID)
}

func (r *supabasePerwalianRepository) Update(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	if report.MahasiswaPerhatian == nil {
		report.MahasiswaPerhatian = []model.AttentionStudent{}
	}
	payload := map[string]interface{}{
		"kelas":                report.Kelas,
		"angkatan":             report.Angkatan,
		"kondisi_umum":         report.KondisiUmum,
		"kendala_akademik":     report.KendalaAkademik,
		"kendala_non_akademik": report.KendalaNonAkademik,
		"aspirasi_mahasiswa":   report.AspirasiMahasiswa,
		"mahasiswa_perhatian":  report.MahasiswaPerhatian,
		"status":               string(report.Status),
		"updated_at":           time.Now().UTC().Format(time.RFC3339),
	}
	if report.Semester != "" {
		payload["semester"] = report.Semester
	}
	if report.TahunAkademik != "" {
		payload["tahun_akademik"] = report.TahunAkademik
	}
	if err := r.client.Update("laporan_perwalian_kelas", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil); err != nil {
		return nil, fmt.Errorf("gagal memperbarui laporan perwalian: %w", err)
	}
	return r.FindByID(id)
}

func (r *supabasePerwalianRepository) Delete(id string) error {
	return r.client.Delete("laporan_perwalian_kelas", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	})
}

// ============================================================
// In-Memory Implementation
// ============================================================

type memoryPerwalianRepository struct {
	mu      sync.RWMutex
	reports map[string]*model.ClassPerwalianReport
}

func NewMemoryPerwalianRepository() PerwalianRepository {
	return &memoryPerwalianRepository{
		reports: make(map[string]*model.ClassPerwalianReport),
	}
}

func (r *memoryPerwalianRepository) FindAll() ([]*model.ClassPerwalianReport, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*model.ClassPerwalianReport, 0, len(r.reports))
	for _, rep := range r.reports {
		cp := *rep
		out = append(out, &cp)
	}
	return out, nil
}

func (r *memoryPerwalianRepository) FindByID(id string) (*model.ClassPerwalianReport, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	rep, ok := r.reports[id]
	if !ok {
		return nil, errors.New("laporan perwalian tidak ditemukan")
	}
	cp := *rep
	return &cp, nil
}

func (r *memoryPerwalianRepository) Create(report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if report.ID == "" {
		report.ID = uuid.New().String()
	}
	if report.MahasiswaPerhatian == nil {
		report.MahasiswaPerhatian = []model.AttentionStudent{}
	}
	now := time.Now()
	report.CreatedAt = now
	report.UpdatedAt = now
	cp := *report
	r.reports[report.ID] = &cp
	return &cp, nil
}

func (r *memoryPerwalianRepository) Update(id string, report *model.ClassPerwalianReport) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.reports[id]
	if !ok {
		return nil, errors.New("laporan perwalian tidak ditemukan")
	}
	if report.Kelas != "" {
		existing.Kelas = report.Kelas
	}
	if report.Angkatan > 0 {
		existing.Angkatan = report.Angkatan
	}
	if report.Semester != "" {
		existing.Semester = report.Semester
	}
	if report.TahunAkademik != "" {
		existing.TahunAkademik = report.TahunAkademik
	}
	existing.KondisiUmum = report.KondisiUmum
	existing.KendalaAkademik = report.KendalaAkademik
	existing.KendalaNonAkademik = report.KendalaNonAkademik
	existing.AspirasiMahasiswa = report.AspirasiMahasiswa
	if report.MahasiswaPerhatian != nil {
		existing.MahasiswaPerhatian = report.MahasiswaPerhatian
	}
	if report.Status != "" {
		existing.Status = report.Status
	}
	existing.UpdatedAt = time.Now()
	cp := *existing
	return &cp, nil
}

func (r *memoryPerwalianRepository) Delete(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.reports[id]; !ok {
		return errors.New("laporan perwalian tidak ditemukan")
	}
	delete(r.reports, id)
	return nil
}
