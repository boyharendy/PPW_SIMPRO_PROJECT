package repository

import (
	"errors"
	"fmt"

	"simpro-backend/internal/model"
)

// UpdateProkerStatus menyimpan tahap proker (TERDAFTAR, PROPOSAL_DIAJUKAN,
// PROPOSAL_DISETUJUI, LPJ_DIAJUKAN, SELESAI). Tahap ditentukan usecase dari
// keputusan proposal & LPJ; tidak pernah dari isian form.
func (r *supabaseHimpunanRepository) UpdateProkerStatus(id, status string) error {
	var updated []*model.HimpunanProker
	match := map[string]string{"id": fmt.Sprintf("eq.%s", id)}
	if err := r.client.Update("himpunan_prokers", match, map[string]interface{}{"status": status}, &updated); err != nil {
		return fmt.Errorf("gagal memperbarui status proker himpunan: %w", err)
	}
	if len(updated) == 0 {
		return errors.New("proker himpunan tidak ditemukan")
	}
	return nil
}

func (r *memoryHimpunanRepository) UpdateProkerStatus(id, status string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, p := range r.prokers {
		if p.ID == id {
			p.Status = status
			return nil
		}
	}
	return errors.New("proker himpunan tidak ditemukan")
}
