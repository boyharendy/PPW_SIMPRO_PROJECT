package model

import "time"

type PerwalianAttentionStudent struct {
	NIM                 string  `json:"nim"`
	Nama                string  `json:"nama"`
	Isu                 string  `json:"isu"`
	PersentaseKehadiran float64 `json:"persentase_kehadiran"`
	Catatan             string  `json:"catatan"`
}

type DosenWaliStudentNote struct {
	NIM            string `json:"nim"`
	Nama           string `json:"nama"`
	Catatan        string `json:"catatan"`
	StatusAkademik string `json:"status_akademik"`
	Hadir          bool   `json:"hadir"`
}

type ClassPerwalianReport struct {
	ID                     string                      `json:"id"`
	Kelas                  string                      `json:"kelas"`
	Angkatan               int                         `json:"angkatan"`
	Semester               string                      `json:"semester"`
	TahunAkademik          string                      `json:"tahun_akademik"`
	KetuaKelasNIM          string                      `json:"ketua_kelas_nim"`
	KetuaKelasNama         string                      `json:"ketua_kelas_nama"`
	DosenWaliID            *string                     `json:"dosen_wali_id,omitempty"`
	DosenWaliNama          string                      `json:"dosen_wali_nama"`
	KondisiUmum            string                      `json:"kondisi_umum"`
	KendalaAkademik        string                      `json:"kendala_akademik"`
	KendalaNonAkademik     string                      `json:"kendala_non_akademik"`
	AspirasiMahasiswa      string                      `json:"aspirasi_mahasiswa"`
	MahasiswaPerhatian     []PerwalianAttentionStudent `json:"mahasiswa_perhatian"`
	Status                 string                      `json:"status"` // BELUM | DRAF | TERKIRIM | TERVERIFIKASI
	CatatanVerifikasiDosen *string                     `json:"catatan_verifikasi_dosen,omitempty"`
	DiverifikasiAt         *time.Time                  `json:"diverifikasi_at,omitempty"`
	// Pengingat terakhir dari Kaprodi/Dosen Wali selama laporan belum terverifikasi.
	PengingatTerakhirAt *time.Time `json:"pengingat_terakhir_at,omitempty"`
	PengingatOleh       *string    `json:"pengingat_oleh,omitempty"`
	JumlahPengingat     int        `json:"jumlah_pengingat"`
	CreatedAt           time.Time  `json:"created_at"`
	UpdatedAt           time.Time  `json:"updated_at"`
}

type AdvisorSessionNote struct {
	ID                  string                 `json:"id"`
	DosenWaliID         *string                `json:"dosen_wali_id,omitempty"`
	DosenWaliNama       string                 `json:"dosen_wali_nama"`
	Kelas               string                 `json:"kelas"`
	Angkatan            int                    `json:"angkatan"`
	Semester            string                 `json:"semester"`
	TahunAkademik       string                 `json:"tahun_akademik"`
	Sesi                string                 `json:"sesi"` // AWAL_SEMESTER | TENGAH_SEMESTER | AKHIR_SEMESTER
	TanggalSesi         string                 `json:"tanggal_sesi"`
	TotalMahasiswa      int                    `json:"total_mahasiswa"`
	HadirMahasiswa      int                    `json:"hadir_mahasiswa"`
	TopikBahasan        string                 `json:"topik_bahasan"`
	CatatanPerMahasiswa []DosenWaliStudentNote `json:"catatan_per_mahasiswa"`
	Rekomendasi         string                 `json:"rekomendasi"`
	RencanaTindakLanjut string                 `json:"rencana_tindak_lanjut"`
	Status              string                 `json:"status"` // DRAF | SELESAI
	CreatedAt           time.Time              `json:"created_at"`
	UpdatedAt           time.Time              `json:"updated_at"`
}

type VerifyPerwalianRequest struct {
	Keputusan string `json:"keputusan"` // TERVERIFIKASI (default) | REVISI
	Catatan   string `json:"catatan"`
}

type AssignDosenWaliRequest struct {
	DosenWaliID   string `json:"dosen_wali_id" binding:"required"`
	DosenWaliNama string `json:"dosen_wali_nama"`
}

type PerwalianRecap struct {
	TotalLaporanKelas   int      `json:"total_laporan_kelas"`
	Terverifikasi       int      `json:"terverifikasi"`
	MenungguVerifikasi  int      `json:"menunggu_verifikasi"`
	PerluRevisi         int      `json:"perlu_revisi"`
	BelumMengisi        int      `json:"belum_mengisi"`
	TotalSesiBimbingan  int      `json:"total_sesi_bimbingan"`
	SesiSelesai         int      `json:"sesi_selesai"`
	IsuBerulang         []string `json:"isu_berulang"`
}
