package model

import "time"

type StudentViolation struct {
	ID                   string    `json:"id"`
	MahasiswaNIM         string    `json:"mahasiswa_nim"`
	MahasiswaNama        string    `json:"mahasiswa_nama"`
	Angkatan             int       `json:"angkatan"`
	StatusMahasiswa      string    `json:"status_mahasiswa"` // AKTIF | CUTI | LULUS | KELUAR | MENGUNDURKAN_DIRI
	TanggalPelanggaran   string    `json:"tanggal_pelanggaran"`
	JenisPelanggaran     string    `json:"jenis_pelanggaran"` // AKADEMIK | NON_AKADEMIK | KODE_ETIK
	Tingkat              string    `json:"tingkat"`           // RINGAN | SEDANG | BERAT
	JudulKasus           string    `json:"judul_kasus"`
	Uraian               string    `json:"uraian"`
	DasarKeputusan       string    `json:"dasar_keputusan"`
	TotalJamSanksi       int       `json:"total_jam_sanksi"`
	JamSanksiTerpenuhi   int       `json:"jam_sanksi_terpenuhi"`
	StatusSanksi         string    `json:"status_sanksi"` // BELUM_DIMULAI | DALAM_PROSES | SELESAI
	DosenPencatatID      *string   `json:"dosen_pencatat_id,omitempty"`
	DosenPencatatNama    string    `json:"dosen_pencatat_nama"`
	DosenWaliID          *string   `json:"dosen_wali_id,omitempty"`
	DosenWaliNama        string    `json:"dosen_wali_nama"`
	DosenVerifikatorID   *string   `json:"dosen_verifikator_id,omitempty"`
	DosenVerifikatorNama string    `json:"dosen_verifikator_nama"`
	CreatedAt            time.Time `json:"created_at"`
	UpdatedAt            time.Time `json:"updated_at"`
}

type SanctionActivityLog struct {
	ID                 string     `json:"id"`
	ViolationID        string     `json:"violation_id"`
	MahasiswaNIM       string     `json:"mahasiswa_nim"`
	MahasiswaNama      string     `json:"mahasiswa_nama"`
	Tanggal            string     `json:"tanggal"`
	DurasiJam          int        `json:"durasi_jam"`
	Lokasi             string     `json:"lokasi"`
	UraianKegiatan     string     `json:"uraian_kegiatan"`
	BuktiURL           *string    `json:"bukti_url,omitempty"`
	Status             string     `json:"status"` // MENUNGGU | TERVERIFIKASI | DITOLAK
	CatatanVerifikator *string    `json:"catatan_verifikator,omitempty"`
	DiverifikasiOleh   *string    `json:"diverifikasi_oleh,omitempty"`
	DiverifikasiAt     *time.Time `json:"diverifikasi_at,omitempty"`
	CreatedAt          time.Time  `json:"created_at"`
}

type ViolationRetentionLog struct {
	ID            string    `json:"id"`
	TanggalHapus  time.Time `json:"tanggal_hapus"`
	AlasanStatus  string    `json:"alasan_status"` // LULUS | KELUAR | MENGUNDURKAN_DIRI | DIKELUARKAN | NON_AKTIF
	MahasiswaHash string    `json:"mahasiswa_hash"`
	Operator      string    `json:"operator"`
	CatatanAudit  string    `json:"catatan_audit"`
	CreatedAt     time.Time `json:"created_at"`
}

// UpdateViolationAssignmentRequest: Kaprodi mengganti dosen penanggung jawab kasus.
// dosen_wali_id kosong berarti kasus tanpa Dosen Wali.
type UpdateViolationAssignmentRequest struct {
	DosenVerifikatorID   string  `json:"dosen_verifikator_id" binding:"required"`
	DosenVerifikatorNama string  `json:"dosen_verifikator_nama"`
	DosenWaliID          *string `json:"dosen_wali_id"`
	DosenWaliNama        string  `json:"dosen_wali_nama"`
}

type VerifySanctionRequest struct {
	Status             string `json:"status" binding:"required"` // TERVERIFIKASI | DITOLAK
	CatatanVerifikator string `json:"catatan_verifikator"`
	VerifikatorNama    string `json:"verifikator_nama"`
}

type RetentionPurgeRequest struct {
	MahasiswaNIM string `json:"mahasiswa_nim" binding:"required"`
	AlasanStatus string `json:"alasan_status" binding:"required"` // LULUS | KELUAR | MENGUNDURKAN_DIRI | DIKELUARKAN | NON_AKTIF
	Operator     string `json:"operator"`
}
