package model

// ReviseHimpunanRequest adalah payload perbaikan proposal/LPJ oleh Pengurus
// Himpunan setelah Kaprodi meminta revisi (status PERLU_REVISI).
// Field nil berarti "tidak diubah".
type ReviseHimpunanRequest struct {
	// Proposal
	TotalAnggaranProposal *float64 `json:"total_anggaran_proposal"`
	BerkasProposalURL     *string  `json:"berkas_proposal_url"`
	// LPJ
	TotalBiayaRealisasi *float64 `json:"total_biaya_realisasi"`
	TotalDanaDiterima   *float64 `json:"total_dana_diterima"`
	BuktiKuitansiCount  *int     `json:"bukti_kuitansi_count"`
	BerkasLpjURL        *string  `json:"berkas_lpj_url"`
	// Audit
	CatatanPengurus string `json:"catatan_pengurus"`
	AktorNama       string `json:"aktor_nama"`
	AktorPeran      string `json:"aktor_peran"`
}
