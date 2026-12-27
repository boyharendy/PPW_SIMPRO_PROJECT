package model

import "time"

type ScholarshipRecipient struct {
	ID                   string    `json:"id"`
	MahasiswaID          *string   `json:"mahasiswa_id,omitempty"`
	MahasiswaNIM         string    `json:"mahasiswa_nim"`
	MahasiswaNama        string    `json:"mahasiswa_nama"`
	Angkatan             int       `json:"angkatan"`
	ProgramStudi         string    `json:"program_studi"`
	JenisBeasiswa        string    `json:"jenis_beasiswa"`
	PemberiBeasiswa      string    `json:"pemberi_beasiswa"`
	Periode              string    `json:"periode"`
	KewajibanJam         int       `json:"kewajiban_jam"`
	JamTerverifikasi     int       `json:"jam_terverifikasi"`
	JamMenunggu          int       `json:"jam_menunggu"`
	Status               string    `json:"status"` // AKTIF | SELESAI | DICABUT
	DosenVerifikatorID   *string   `json:"dosen_verifikator_id,omitempty"`
	DosenVerifikatorNama string    `json:"dosen_verifikator_nama"`
	IsBerisiko           bool      `json:"is_berisiko"`
	Catatan              *string   `json:"catatan,omitempty"`
	CreatedAt            time.Time `json:"created_at"`
	UpdatedAt            time.Time `json:"updated_at"`
}

type WorkLog struct {
	ID                   string     `json:"id"`
	PenerimaID           string     `json:"penerima_id"`
	MahasiswaNIM         string     `json:"mahasiswa_nim"`
	MahasiswaNama        string     `json:"mahasiswa_nama"`
	TanggalKegiatan      string     `json:"tanggal_kegiatan"`
	Kategori             string     `json:"kategori"` // ASISTENSI_LAB | ADMINISTRASI_PRODI | KEPANITIAAN_ACARA | BANTUAN_RISET | LAINNYA
	DeskripsiKegiatan    string     `json:"deskripsi_kegiatan"`
	JumlahJam            int        `json:"jumlah_jam"`
	BuktiNamaBerkas      *string    `json:"bukti_nama_berkas,omitempty"`
	BuktiURL             *string    `json:"bukti_url,omitempty"`
	Status               string     `json:"status"` // MENUNGGU | TERVERIFIKASI | DITOLAK
	DosenVerifikatorID   *string    `json:"dosen_verifikator_id,omitempty"`
	DosenVerifikatorNama *string    `json:"dosen_verifikator_nama,omitempty"`
	CatatanVerifikator   *string    `json:"catatan_verifikator,omitempty"`
	DiverifikasiAt       *time.Time `json:"diverifikasi_at,omitempty"`
	CreatedAt            time.Time  `json:"created_at"`
	UpdatedAt            time.Time  `json:"updated_at"`
}

type VerifyWorkLogRequest struct {
	Status             string `json:"status" binding:"required"` // TERVERIFIKASI | DITOLAK
	CatatanVerifikator string `json:"catatan_verifikator"`
	VerifikatorNama    string `json:"verifikator_nama"`
}

type AssignVerifierRequest struct {
	DosenVerifikatorID   string `json:"dosen_verifikator_id" binding:"required"`
	DosenVerifikatorNama string `json:"dosen_verifikator_nama"`
}

type BeasiswaRecap struct {
	TotalPenerima         int `json:"total_penerima"`
	Aktif                 int `json:"aktif"`
	Selesai               int `json:"selesai"`
	Berisiko              int `json:"berisiko"`
	TotalJamTerverifikasi int `json:"total_jam_terverifikasi"`
	LogMenunggu           int `json:"log_menunggu"`
}
