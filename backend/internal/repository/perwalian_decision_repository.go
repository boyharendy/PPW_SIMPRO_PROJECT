package repository

import (
	"errors"
	"fmt"
	"time"

	"simpro-backend/internal/model"
)

// DecideClassReport menyimpan keputusan Dosen Wali atas laporan kelas
// (TERVERIFIKASI atau REVISI). Hanya laporan berstatus TERKIRIM yang diubah,
// sehingga dua keputusan bersamaan tidak saling menimpa. dosenWaliID, bila
// diisi, dicatat sebagai dosen wali penanggung jawab laporan beserta namanya
// (dosenWaliNama, dari akun yang login).

func (r *supabasePerwalianRepository) DecideClassReport(id, status, catatan string, dosenWaliID *string, dosenWaliNama string) (*model.ClassPerwalianReport, error) {
	payload := map[string]interface{}{
		"status":                   status,
		"catatan_verifikasi_dosen": catatan,
		"updated_at":               time.Now().UTC().Format(time.RFC3339),
	}
	if status == "TERVERIFIKASI" {
		payload["diverifikasi_at"] = time.Now().UTC().Format(time.RFC3339)
	}
	if dosenWaliID != nil && isUUIDString(*dosenWaliID) {
		payload["dosen_wali_id"] = *dosenWaliID
	}
	if dosenWaliID != nil && dosenWaliNama != "" {
		payload["dosen_wali_nama"] = dosenWaliNama
	}
	match := map[string]string{
		"id":     fmt.Sprintf("eq.%s", id),
		"status": "eq.TERKIRIM",
	}
	var updated []*model.ClassPerwalianReport
	if err := r.client.Update("laporan_perwalian_kelas", match, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal menyimpan keputusan laporan kelas: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("laporan tidak ditemukan atau sudah diputuskan")
	}
	return updated[0], nil
}

func (r *memoryPerwalianRepository) DecideClassReport(id, status, catatan string, dosenWaliID *string, dosenWaliNama string) (*model.ClassPerwalianReport, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	for _, rep := range r.reports {
		if rep.ID != id {
			continue
		}
		if rep.Status != "TERKIRIM" {
			return nil, errors.New("laporan sudah diputuskan")
		}
		rep.Status = status
		note := catatan
		rep.CatatanVerifikasiDosen = &note
		if status == "TERVERIFIKASI" {
			rep.DiverifikasiAt = &now
		}
		if dosenWaliID != nil {
			owner := *dosenWaliID
			rep.DosenWaliID = &owner
			if dosenWaliNama != "" {
				rep.DosenWaliNama = dosenWaliNama
			}
		}
		rep.UpdatedAt = now
		return rep, nil
	}
	return nil, errors.New("laporan perwalian kelas tidak ditemukan")
}
