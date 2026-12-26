package repository

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/model"
)

// Revisi proposal/LPJ oleh Pengurus Himpunan setelah Kaprodi meminta revisi.
// Hanya data berstatus PERLU_REVISI yang boleh diubah; setelah revisi status
// kembali DIAJUKAN dan nomor revisi bertambah.

func revisionAudit(req *model.ReviseHimpunanRequest, statusBefore string, nextRev int, what string) model.HimpunanAuditLog {
	catatan := strings.TrimSpace(req.CatatanPengurus)
	if catatan == "" {
		catatan = fmt.Sprintf("Pengajuan perbaikan/revisi %s ke-%d.", what, nextRev)
	}
	return model.HimpunanAuditLog{
		ID:            uuid.New().String(),
		Waktu:         time.Now().UTC().Format(time.RFC3339),
		Aktor:         defaultStr(req.AktorNama, "Pengurus Himpunan"),
		Peran:         defaultStr(req.AktorPeran, "PENGURUS_HIMPUNAN"),
		Aksi:          "REVISI_PENGAJUAN",
		StatusSebelum: statusBefore,
		StatusSesudah: "DIAJUKAN",
		Catatan:       catatan,
	}
}

// ---------------------------- Supabase ----------------------------

func (r *supabaseHimpunanRepository) FindProposalByID(id string) (*model.HimpunanProposal, error) {
	if !isUUIDString(id) {
		return nil, nil
	}
	var list []*model.HimpunanProposal
	if err := r.client.Select("himpunan_proposals", map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil proposal himpunan: %w", err)
	}
	if len(list) == 0 {
		return nil, nil
	}
	return list[0], nil
}

func (r *supabaseHimpunanRepository) ReviseProposal(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanProposal, error) {
	prop, err := r.FindProposalByID(id)
	if err != nil {
		return nil, err
	}
	if prop == nil {
		return nil, errors.New("proposal himpunan tidak ditemukan")
	}
	nextRev := prop.NomorRevisi + 1
	payload := map[string]interface{}{
		"status":       "DIAJUKAN",
		"nomor_revisi": nextRev,
		"audit_trail":  append(prop.AuditTrail, revisionAudit(req, prop.Status, nextRev, "proposal")),
	}
	if req.TotalAnggaranProposal != nil {
		payload["total_anggaran_proposal"] = *req.TotalAnggaranProposal
	}
	if req.BerkasProposalURL != nil && strings.TrimSpace(*req.BerkasProposalURL) != "" {
		payload["berkas_proposal_url"] = *req.BerkasProposalURL
	}
	match := map[string]string{"id": fmt.Sprintf("eq.%s", id), "status": "eq.PERLU_REVISI"}
	var updated []*model.HimpunanProposal
	if err := r.client.Update("himpunan_proposals", match, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal menyimpan revisi proposal: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("proposal tidak dalam status PERLU_REVISI")
	}
	return updated[0], nil
}

func (r *supabaseHimpunanRepository) FindLpjByID(id string) (*model.HimpunanLpj, error) {
	if !isUUIDString(id) {
		return nil, nil
	}
	var list []*model.HimpunanLpj
	if err := r.client.Select("himpunan_lpjs", map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil LPJ himpunan: %w", err)
	}
	if len(list) == 0 {
		return nil, nil
	}
	return list[0], nil
}

func (r *supabaseHimpunanRepository) ReviseLpj(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanLpj, error) {
	lpj, err := r.FindLpjByID(id)
	if err != nil {
		return nil, err
	}
	if lpj == nil {
		return nil, errors.New("LPJ himpunan tidak ditemukan")
	}
	nextRev := lpj.NomorRevisi + 1
	payload := map[string]interface{}{
		"status":       "DIAJUKAN",
		"nomor_revisi": nextRev,
		"audit_trail":  append(lpj.AuditTrail, revisionAudit(req, lpj.Status, nextRev, "LPJ")),
	}
	if req.TotalBiayaRealisasi != nil {
		payload["total_biaya_realisasi"] = *req.TotalBiayaRealisasi
	}
	if req.TotalDanaDiterima != nil {
		payload["total_dana_diterima"] = *req.TotalDanaDiterima
	}
	if req.BuktiKuitansiCount != nil {
		payload["bukti_kuitansi_count"] = *req.BuktiKuitansiCount
	}
	if req.BerkasLpjURL != nil && strings.TrimSpace(*req.BerkasLpjURL) != "" {
		payload["berkas_lpj_url"] = *req.BerkasLpjURL
	}
	match := map[string]string{"id": fmt.Sprintf("eq.%s", id), "status": "eq.PERLU_REVISI"}
	var updated []*model.HimpunanLpj
	if err := r.client.Update("himpunan_lpjs", match, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal menyimpan revisi LPJ: %w", err)
	}
	if len(updated) == 0 {
		return nil, errors.New("LPJ tidak dalam status PERLU_REVISI")
	}
	return updated[0], nil
}

// ----------------------------- Memory -----------------------------

func (r *memoryHimpunanRepository) FindProposalByID(id string) (*model.HimpunanProposal, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, p := range r.proposals {
		if p.ID == id {
			cp := *p
			return &cp, nil
		}
	}
	return nil, nil
}

func (r *memoryHimpunanRepository) ReviseProposal(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanProposal, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, p := range r.proposals {
		if p.ID != id {
			continue
		}
		if p.Status != "PERLU_REVISI" {
			return nil, errors.New("proposal tidak dalam status PERLU_REVISI")
		}
		p.NomorRevisi++
		p.AuditTrail = append(p.AuditTrail, revisionAudit(req, p.Status, p.NomorRevisi, "proposal"))
		p.Status = "DIAJUKAN"
		if req.TotalAnggaranProposal != nil {
			p.TotalAnggaranProposal = *req.TotalAnggaranProposal
		}
		if req.BerkasProposalURL != nil && strings.TrimSpace(*req.BerkasProposalURL) != "" {
			url := *req.BerkasProposalURL
			p.BerkasProposalURL = &url
		}
		return p, nil
	}
	return nil, errors.New("proposal himpunan tidak ditemukan")
}

func (r *memoryHimpunanRepository) FindLpjByID(id string) (*model.HimpunanLpj, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, l := range r.lpjs {
		if l.ID == id {
			cp := *l
			return &cp, nil
		}
	}
	return nil, nil
}

func (r *memoryHimpunanRepository) ReviseLpj(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanLpj, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, l := range r.lpjs {
		if l.ID != id {
			continue
		}
		if l.Status != "PERLU_REVISI" {
			return nil, errors.New("LPJ tidak dalam status PERLU_REVISI")
		}
		l.NomorRevisi++
		l.AuditTrail = append(l.AuditTrail, revisionAudit(req, l.Status, l.NomorRevisi, "LPJ"))
		l.Status = "DIAJUKAN"
		if req.TotalBiayaRealisasi != nil {
			l.TotalBiayaRealisasi = *req.TotalBiayaRealisasi
		}
		if req.TotalDanaDiterima != nil {
			l.TotalDanaDiterima = *req.TotalDanaDiterima
		}
		if req.BuktiKuitansiCount != nil {
			l.BuktiKuitansiCount = *req.BuktiKuitansiCount
		}
		if req.BerkasLpjURL != nil && strings.TrimSpace(*req.BerkasLpjURL) != "" {
			url := *req.BerkasLpjURL
			l.BerkasLpjURL = &url
		}
		return l, nil
	}
	return nil, errors.New("LPJ himpunan tidak ditemukan")
}

// isUUIDString: kolom id bertipe UUID; nilai lain pasti tidak ada di DB dan
// akan membuat PostgREST menolak query, jadi cukup dianggap "tidak ditemukan".
func isUUIDString(id string) bool {
	_, err := uuid.Parse(strings.TrimSpace(id))
	return err == nil
}
