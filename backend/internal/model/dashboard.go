package model

import "time"

type Notification struct {
	ID          string    `json:"id"`
	UserID      string    `json:"user_id"`
	Judul       string    `json:"judul"`
	Pesan       string    `json:"pesan"`
	Tipe        string    `json:"tipe"` // INFO, PERINGATAN, TINDAKAN, SUKSES
	LinkTerkait string    `json:"link_terkait,omitempty"`
	IsRead      bool      `json:"is_read"`
	CreatedAt   time.Time `json:"created_at"`
}

// NotificationFeed adalah isi lonceng untuk satu peran. PeranDimiliki dipakai tampilan untuk
// memuat peran lain milik akun yang sama.
type NotificationFeed struct {
	Peran         Role            `json:"peran"`
	PeranDimiliki []Role          `json:"peran_dimiliki"`
	Notifikasi    []*Notification `json:"notifikasi"`
	TidakLengkap  bool            `json:"tidak_lengkap"`
}

type DashboardStats struct {
	KepuasanMitraAvg            float64 `json:"kepuasan_mitra_avg"`
	TotalRespondenMitra         int     `json:"total_responden_mitra"`
	TotalPublikasiTahunIni      int     `json:"total_publikasi_tahun_ini"`
	PublikasiMenungguVerifikasi int     `json:"publikasi_menunggu_verifikasi"`
	PerjalananDinasAktif        int     `json:"perjalanan_dinas_aktif"`
	TotalAnggaranRka            float64 `json:"total_anggaran_rka"`
	PersentaseSerapanRka        float64 `json:"persentase_serapan_rka"`
	RpsDisahkanCount            int     `json:"rps_disahkan_count"`
	RpsMenungguReviewCount      int     `json:"rps_menunggu_review_count"`
	EvaluasiTerkumpulPersen     float64 `json:"evaluasi_terkumpul_persen"`
	AduanTerbukaCount           int     `json:"aduan_terbuka_count"`
	TotalAduanCount             int     `json:"total_aduan_count"`
	// TahunAnggaranRka adalah tahun asal pagu dan serapan di atas; kosong bila belum ada RKA.
	TahunAnggaranRka string `json:"tahun_anggaran_rka"`
}

// DashboardTask adalah satu pekerjaan yang menunggu pengguna pada peran tertentu.
type DashboardTask struct {
	ID     string    `json:"id"`
	Judul  string    `json:"judul"`
	Pesan  string    `json:"pesan"`
	Tipe   string    `json:"tipe"` // TINDAKAN atau PERINGATAN
	Tautan string    `json:"tautan"`
	Sejak  time.Time `json:"sejak"`
}

// DashboardMetric adalah satu angka ringkas. Nilai kosong berarti datanya tidak dapat dimuat
// atau memang belum ada, supaya tidak terbaca sebagai nol.
type DashboardMetric struct {
	Kunci      string   `json:"kunci"`
	Label      string   `json:"label"`
	Nilai      *float64 `json:"nilai"`
	Satuan     string   `json:"satuan,omitempty"` // PERSEN | SKOR | kosong untuk jumlah
	Keterangan string   `json:"keterangan"`
	Tautan     string   `json:"tautan"`
	// Utama menandai angka yang tampil sebagai kartu besar pada peran aktif.
	Utama bool `json:"utama"`
	// Capaian (0-100) hanya diisi untuk angka yang punya target atau pembagi yang jelas.
	Capaian      *float64 `json:"capaian,omitempty"`
	LabelCapaian string   `json:"label_capaian,omitempty"`
}

// DashboardOverview adalah isi beranda untuk satu peran yang dipegang akun.
type DashboardOverview struct {
	Peran         Role              `json:"peran"`
	PeranDimiliki []Role            `json:"peran_dimiliki"`
	Tugas         []DashboardTask   `json:"tugas"`
	Ringkasan     []DashboardMetric `json:"ringkasan"`
	// TidakLengkap berarti sebagian data gagal dimuat, sehingga daftar tugas bisa kurang.
	TidakLengkap bool `json:"tidak_lengkap"`
}
