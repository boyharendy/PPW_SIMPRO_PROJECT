package model

import "time"

type UkmDirectory struct {
	ID                 string    `json:"id"`
	KodeUkm            string    `json:"kode_ukm"`
	NamaUkm            string    `json:"nama_ukm"`
	Kategori           string    `json:"kategori"` // OLAHRAGA | SENI | KEAGAMAAN | PENALARAN | SOSIAL | KHUSUS
	DosenPembinaID     *string   `json:"dosen_pembina_id,omitempty"`
	DosenPembinaNama   string    `json:"dosen_pembina_nama"`
	KetuaNIM           string    `json:"ketua_nim"`
	KetuaNama          string    `json:"ketua_nama"`
	KontakEmail        *string   `json:"kontak_email,omitempty"`
	KontakTelepon      *string   `json:"kontak_telepon,omitempty"`
	KontakInstagram    *string   `json:"kontak_instagram,omitempty"`
	Deskripsi          *string   `json:"deskripsi,omitempty"`
	JadwalRutin        *string   `json:"jadwal_rutin,omitempty"`
	StatusAktif        string    `json:"status_aktif"` // AKTIF | NONAKTIF
	JumlahAnggotaAktif int       `json:"jumlah_anggota_aktif"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
}

type UkmMembership struct {
	ID                  string     `json:"id"`
	UkmID               string     `json:"ukm_id"`
	UkmNama             string     `json:"ukm_nama"`
	MahasiswaNIM        string     `json:"mahasiswa_nim"`
	MahasiswaNama       string     `json:"mahasiswa_nama"`
	Angkatan            int        `json:"angkatan"`
	Jabatan             string     `json:"jabatan"` // KETUA | WAKIL_KETUA | SEKRETARIS | BENDAHARA | KORDINATOR_DIVISI | ANGGOTA
	PeriodeKepengurusan string     `json:"periode_kepengurusan"`
	Status              string     `json:"status"` // MENUNGGU | TERVERIFIKASI | DITOLAK
	DiverifikasiOleh    *string    `json:"diverifikasi_oleh,omitempty"`
	DiverifikasiAt      *time.Time `json:"diverifikasi_at,omitempty"`
	Catatan             *string    `json:"catatan,omitempty"`
	CreatedAt           time.Time  `json:"created_at"`
}

type UkmParticipationStat struct {
	Angkatan               int       `json:"angkatan"`
	TotalMahasiswaAngkatan int       `json:"total_mahasiswa_angkatan"`
	MahasiswaAktifUkm      int       `json:"mahasiswa_aktif_ukm"`
	PersentaseAktif        float64   `json:"persentase_aktif"`
	UpdatedAt              time.Time `json:"updated_at"`
}

type VerifyUkmMembershipRequest struct {
	Status           string `json:"status" binding:"required"` // TERVERIFIKASI | DITOLAK
	Catatan          string `json:"catatan"`
	DiverifikasiOleh string `json:"diverifikasi_oleh"`
}
