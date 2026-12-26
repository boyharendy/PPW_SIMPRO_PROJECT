package model

import "time"

type HimpunanAuditLog struct {
	ID            string `json:"id"`
	Waktu         string `json:"waktu"`
	Aktor         string `json:"aktor"`
	Peran         string `json:"peran"`
	Aksi          string `json:"aksi"`
	StatusSebelum string `json:"status_sebelum"`
	StatusSesudah string `json:"status_sesudah"`
	Catatan       string `json:"catatan,omitempty"`
}

type HimpunanBudgetLine struct {
	ID               string    `json:"id"`
	ProkerID         string    `json:"proker_id"`
	PosAnggaran      string    `json:"pos_anggaran"`
	Kategori         string    `json:"kategori"`
	AnggaranRencana  float64   `json:"anggaran_rencana"`
	AnggaranProposal float64   `json:"anggaran_proposal"`
	RealisasiLpj     float64   `json:"realisasi_lpj"`
	CreatedAt        time.Time `json:"created_at"`
}

type HimpunanFundingSource struct {
	ID               string    `json:"id"`
	ProkerID         string    `json:"proker_id"`
	Sumber           string    `json:"sumber"`
	RencanaNominal   float64   `json:"rencana_nominal"`
	RealisasiNominal float64   `json:"realisasi_nominal"`
	CreatedAt        time.Time `json:"created_at"`
}

type HimpunanProker struct {
	ID                    string                  `json:"id"`
	NamaKegiatan          string                  `json:"nama_kegiatan"`
	Tujuan                string                  `json:"tujuan"`
	IndikatorKeberhasilan string                  `json:"indikator_keberhasilan"`
	PeriodeKepengurusan   string                  `json:"periode_kepengurusan"`
	TanggalRencanaMulai   string                  `json:"tanggal_rencana_mulai"`
	TanggalRencanaSelesai string                  `json:"tanggal_rencana_selesai"`
	TotalAnggaranRencana  float64                 `json:"total_anggaran_rencana"`
	Status                string                  `json:"status"`
	AnggaranPerPos        []HimpunanBudgetLine    `json:"anggaran_per_pos,omitempty"`
	SumberDana            []HimpunanFundingSource `json:"sumber_dana,omitempty"`
	CreatedAt             time.Time               `json:"created_at"`
}

type HimpunanProposal struct {
	ID                    string             `json:"id"`
	ProkerID              string             `json:"proker_id"`
	NomorSurat            string             `json:"nomor_surat"`
	TanggalPengajuan      string             `json:"tanggal_pengajuan"`
	TotalAnggaranProposal float64            `json:"total_anggaran_proposal"`
	BerkasProposalURL     *string            `json:"berkas_proposal_url,omitempty"`
	Status                string             `json:"status"` // DIAJUKAN | PERLU_REVISI | DISETUJUI | DITOLAK
	CatatanKaprodi        *string            `json:"catatan_kaprodi,omitempty"`
	DisetujuiKaprodiAt    *time.Time         `json:"disetujui_kaprodi_at,omitempty"`
	KaprodiID             *string            `json:"kaprodi_id,omitempty"`
	NomorRevisi           int                `json:"nomor_revisi"`
	AuditTrail            []HimpunanAuditLog `json:"audit_trail"`
	CreatedAt             time.Time          `json:"created_at"`
}

type HimpunanLpj struct {
	ID                       string             `json:"id"`
	ProkerID                 string             `json:"proker_id"`
	ProposalID               string             `json:"proposal_id"`
	TanggalPelaksanaanMulai  string             `json:"tanggal_pelaksanaan_mulai"`
	TanggalPelaksanaanSelesai string            `json:"tanggal_pelaksanaan_selesai"`
	JumlahPesertaRealisasi   int                `json:"jumlah_peserta_realisasi"`
	CapaianIndikator         string             `json:"capaian_indikator"`
	TotalBiayaRealisasi      float64            `json:"total_biaya_realisasi"`
	TotalDanaDiterima        float64            `json:"total_dana_diterima"`
	BerkasLpjURL             *string            `json:"berkas_lpj_url,omitempty"`
	BuktiKuitansiCount       int                `json:"bukti_kuitansi_count"`
	TanggalPengumpulan       string             `json:"tanggal_pengumpulan"`
	TenggatPengumpulan       string             `json:"tenggat_pengumpulan"`
	HariKeterlambatan        int                `json:"hari_keterlambatan"`
	Status                   string             `json:"status"` // DIAJUKAN | PERLU_REVISI | DISETUJUI | DITOLAK
	CatatanKaprodi           *string            `json:"catatan_kaprodi,omitempty"`
	DisetujuiKaprodiAt       *time.Time         `json:"disetujui_kaprodi_at,omitempty"`
	KaprodiID                *string            `json:"kaprodi_id,omitempty"`
	NomorRevisi              int                `json:"nomor_revisi"`
	AuditTrail               []HimpunanAuditLog `json:"audit_trail"`
	CreatedAt                time.Time          `json:"created_at"`
}

type VerifyHimpunanRequest struct {
	Action      string `json:"action" binding:"required"` // APPROVE | REVISE | REJECT
	Catatan     string `json:"catatan"`
	KaprodiNama string `json:"kaprodi_nama"`
}

type HimpunanDeviationReport struct {
	ProkerID               string  `json:"proker_id"`
	NamaKegiatan           string  `json:"nama_kegiatan"`
	AnggaranRencana        float64 `json:"anggaran_rencana"`
	AnggaranProposal       float64 `json:"anggaran_proposal"`
	RealisasiBiaya         float64 `json:"realisasi_biaya"`
	DeviasiAnggaranNominal float64 `json:"deviasi_anggaran_nominal"`
	DeviasiAnggaranPersen  float64 `json:"deviasi_anggaran_persen"`
	StatusKesesuaian       string  `json:"status_kesesuaian"`
}
