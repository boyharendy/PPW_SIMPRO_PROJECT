package model

import "time"

type StudentCertificate struct {
	ID                           string     `json:"id"`
	MahasiswaID                  *string    `json:"mahasiswa_id,omitempty"`
	MahasiswaNIM                 string     `json:"mahasiswa_nim"`
	MahasiswaNama                string     `json:"mahasiswa_nama"`
	Angkatan                     int        `json:"angkatan"`
	Kategori                     string     `json:"kategori"` // BAHASA | PROFESI_KOMPETENSI
	JenisSertifikasi             string     `json:"jenis_sertifikasi"`
	LembagaPenerbit              string     `json:"lembaga_penerbit"`
	NomorSertifikat              string     `json:"nomor_sertifikat"`
	SkorLevel                    string     `json:"skor_level"`
	NilaiNumerik                 *float64   `json:"nilai_numerik,omitempty"`
	TanggalTerbit                string     `json:"tanggal_terbit"`
	TanggalKedaluwarsa           *string    `json:"tanggal_kedaluwarsa,omitempty"`
	IsSeumurHidup                bool       `json:"is_seumur_hidup"`
	BerkasURL                    *string    `json:"berkas_url,omitempty"`
	BerkasNama                   *string    `json:"berkas_nama,omitempty"`
	BerkasUkuran                 *int       `json:"berkas_ukuran,omitempty"`
	Status                       string     `json:"status"` // DRAF | MENUNGGU | TERVERIFIKASI | DITOLAK
	AlasanPenolakan              *string    `json:"alasan_penolakan,omitempty"`
	CatatanPerbaikan             *string    `json:"catatan_perbaikan,omitempty"`
	DiverifikasiOlehID           *string    `json:"diverifikasi_oleh_id,omitempty"`
	DiverifikasiOleh             *string    `json:"diverifikasi_oleh,omitempty"`
	DiverifikasiAt               *time.Time `json:"diverifikasi_at,omitempty"`
	NotifikasiKedaluwarsaTerkirim bool      `json:"notifikasi_kedaluwarsa_terkirim"`
	TanggalNotifikasiKedaluwarsa *time.Time `json:"tanggal_notifikasi_kedaluwarsa,omitempty"`
	// Dihitung server dari tanggal kedaluwarsa setiap kali dibaca (tidak disimpan),
	// supaya selalu mengikuti tanggal hari ini.
	IsKedaluwarsa                bool       `json:"is_kedaluwarsa"`
	IsSegeraKedaluwarsa          bool       `json:"is_segera_kedaluwarsa"`
	CreatedAt                    time.Time  `json:"created_at"`
	UpdatedAt                    time.Time  `json:"updated_at"`
}

type CertificateBatchStat struct {
	ID                           string    `json:"id"`
	Angkatan                     int       `json:"angkatan"`
	TotalMahasiswa               int       `json:"total_mahasiswa"`
	MahasiswaMemilikiSertifikat  int       `json:"mahasiswa_memiliki_sertifikat"`
	TotalSertifikatTerverifikasi int       `json:"total_sertifikat_terverifikasi"`
	SertifikatBahasa             int       `json:"sertifikat_bahasa"`
	SertifikatProfesi            int       `json:"sertifikat_profesi"`
	PersentaseKepemilikan        float64   `json:"persentase_kepemilikan"`
	UpdatedAt                    time.Time `json:"updated_at"`
}

type CertificateAuditLog struct {
	ID            string    `json:"id"`
	CertificateID string    `json:"certificate_id"`
	Aksi          string    `json:"aksi"`
	AktorID       *string   `json:"aktor_id,omitempty"`
	AktorNama     string    `json:"aktor_nama"`
	AktorRole     string    `json:"aktor_role"`
	StatusLama    *string   `json:"status_lama,omitempty"`
	StatusBaru    *string   `json:"status_baru,omitempty"`
	Catatan       *string   `json:"catatan,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

type VerifyCertificateRequest struct {
	Status          string `json:"status" binding:"required"` // TERVERIFIKASI | DITOLAK
	AlasanPenolakan string `json:"alasan_penolakan"`
	CatatanPerbaikan string `json:"catatan_perbaikan"`
	VerifikatorNama string `json:"verifikator_nama"`
}

type CertificateRecap struct {
	TotalSertifikat      int                     `json:"total_sertifikat"`
	Terverifikasi        int                     `json:"terverifikasi"`
	Menunggu             int                     `json:"menunggu"`
	Ditolak              int                     `json:"ditolak"`
	SegeraKedaluwarsa    int                     `json:"segera_kedaluwarsa"`
	SudahKedaluwarsa     int                     `json:"sudah_kedaluwarsa"`
	BatchStats           []*CertificateBatchStat `json:"batch_stats"`
}
