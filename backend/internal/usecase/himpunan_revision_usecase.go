package usecase

import (
	"errors"

	"simpro-backend/internal/model"
)

// ReviseProposal: Pengurus Himpunan mengirim ulang proposal yang diminta revisi
// oleh Kaprodi. Hanya status PERLU_REVISI yang boleh direvisi.
func (u *himpunanUsecase) ReviseProposal(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanProposal, error) {
	existing, err := u.repo.FindProposalByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("proposal himpunan tidak ditemukan")
	}
	if existing.Status != "PERLU_REVISI" {
		return nil, invalidState("hanya proposal berstatus PERLU_REVISI yang dapat direvisi")
	}
	if req.TotalAnggaranProposal != nil && *req.TotalAnggaranProposal <= 0 {
		return nil, errors.New("total anggaran proposal harus lebih besar dari 0")
	}
	if err := checkEvidence(req.BerkasProposalURL, "naskah proposal"); err != nil {
		return nil, err
	}
	return u.repo.ReviseProposal(id, req)
}

// ReviseLpj: Pengurus Himpunan mengirim ulang LPJ yang diminta revisi.
func (u *himpunanUsecase) ReviseLpj(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanLpj, error) {
	existing, err := u.repo.FindLpjByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("LPJ himpunan tidak ditemukan")
	}
	if existing.Status != "PERLU_REVISI" {
		return nil, invalidState("hanya LPJ berstatus PERLU_REVISI yang dapat direvisi")
	}
	if req.TotalBiayaRealisasi != nil && *req.TotalBiayaRealisasi < 0 {
		return nil, errors.New("total biaya realisasi tidak boleh negatif")
	}
	if req.TotalDanaDiterima != nil && *req.TotalDanaDiterima < 0 {
		return nil, errors.New("total dana diterima tidak boleh negatif")
	}
	if err := checkEvidence(req.BerkasLpjURL, "LPJ"); err != nil {
		return nil, err
	}
	return u.repo.ReviseLpj(id, req)
}

// ensureAwaitingDecision: keputusan Kaprodi hanya untuk pengajuan berstatus DIAJUKAN,
// supaya proposal/LPJ yang sudah disetujui/ditolak tidak bisa diputus ulang.
func ensureAwaitingDecision(found bool, status, what string) error {
	if !found {
		return notFound(what + " himpunan tidak ditemukan")
	}
	if status != "DIAJUKAN" {
		return invalidState(what + " sudah diputus Kaprodi (status " + status + ")")
	}
	return nil
}
