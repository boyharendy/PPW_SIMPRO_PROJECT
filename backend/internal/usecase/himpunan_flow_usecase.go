package usecase

import (
	"fmt"

	"simpro-backend/internal/model"
)

// Tahap proker mengikuti proposal & LPJ-nya (sama dengan mode demo frontend):
// TERDAFTAR → PROPOSAL_DIAJUKAN → PROPOSAL_DISETUJUI → LPJ_DIAJUKAN → SELESAI.
var (
	proposalDecisionProkerStatus = map[string]string{
		"APPROVE": "PROPOSAL_DISETUJUI",
		"REVISE":  "PROPOSAL_DIAJUKAN",
		"REJECT":  "TERDAFTAR",
	}
	lpjDecisionProkerStatus = map[string]string{
		"APPROVE": "SELESAI",
		"REVISE":  "LPJ_DIAJUKAN",
		"REJECT":  "PROPOSAL_DISETUJUI",
	}
)

// isActiveSubmission: pengajuan yang masih berjalan atau sudah sah menghalangi
// pengajuan baru untuk objek yang sama. Yang ditolak boleh diajukan ulang.
func isActiveSubmission(status string) bool {
	switch status {
	case "DIAJUKAN", "PERLU_REVISI", "DISETUJUI":
		return true
	}
	return false
}

func (u *himpunanUsecase) findProker(id string) (*model.HimpunanProker, error) {
	list, err := u.repo.FindAllProkers("", "")
	if err != nil {
		return nil, err
	}
	for _, p := range list {
		if p.ID == id {
			return p, nil
		}
	}
	return nil, notFound("program kerja himpunan tidak ditemukan")
}

// ensureProposalAllowed: proker harus ada, belum selesai, dan belum memiliki
// proposal yang masih berjalan atau sudah disetujui.
func (u *himpunanUsecase) ensureProposalAllowed(prokerID string) error {
	proker, err := u.findProker(prokerID)
	if err != nil {
		return err
	}
	if proker.Status == "SELESAI" {
		return invalidState("program kerja ini sudah selesai")
	}
	existing, err := u.repo.FindAllProposals(prokerID, "")
	if err != nil {
		return err
	}
	for _, p := range existing {
		if isActiveSubmission(p.Status) {
			return invalidState(fmt.Sprintf("proker ini sudah memiliki proposal %s (status %s)", p.NomorSurat, p.Status))
		}
	}
	return nil
}

// ensureLpjAllowed: LPJ hanya untuk proposal yang sudah disetujui Kaprodi dan
// belum memiliki LPJ yang masih berjalan atau sudah disahkan. Proker LPJ
// selalu mengikuti proposalnya.
func (u *himpunanUsecase) ensureLpjAllowed(l *model.HimpunanLpj) error {
	proposal, err := u.repo.FindProposalByID(l.ProposalID)
	if err != nil {
		return err
	}
	if proposal == nil {
		return notFound("proposal himpunan tidak ditemukan")
	}
	if l.ProkerID != "" && l.ProkerID != proposal.ProkerID {
		return fmt.Errorf("proposal tidak sesuai dengan program kerja yang dipilih")
	}
	if proposal.Status != "DISETUJUI" {
		return invalidState("LPJ hanya dapat diajukan untuk proposal yang sudah disetujui Kaprodi")
	}
	l.ProkerID = proposal.ProkerID
	existing, err := u.repo.FindAllLpjs(proposal.ProkerID, "")
	if err != nil {
		return err
	}
	for _, e := range existing {
		if e.ProposalID == l.ProposalID && isActiveSubmission(e.Status) {
			return invalidState(fmt.Sprintf("proposal ini sudah memiliki LPJ (status %s)", e.Status))
		}
	}
	return nil
}

func (u *himpunanUsecase) syncProkerStatus(prokerID, status string) error {
	if prokerID == "" || status == "" {
		return nil
	}
	if err := u.repo.UpdateProkerStatus(prokerID, status); err != nil {
		return fmt.Errorf("data tersimpan, tetapi status proker gagal diperbarui: %w", err)
	}
	return nil
}
