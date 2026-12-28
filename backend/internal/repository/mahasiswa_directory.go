package repository

import (
	"fmt"
	"sort"
	"strings"

	"simpro-backend/internal/database"
)

// MahasiswaProfile adalah ringkasan profil pemilik NIM (tabel profiles) untuk
// memastikan data kemahasiswaan ditautkan ke mahasiswa yang benar.
type MahasiswaProfile struct {
	ID             string
	NIM            string
	Nama           string
	Angkatan       *int
	StatusAkademik string
	IsActive       bool
	// IsMahasiswa: akun bertipe mahasiswa (tipe_akun 'mahasiswa' atau tipe_pengguna 'MAHASISWA').
	IsMahasiswa bool
}

// NonAktif mengikuti aturan trigger UU PDP (purge_inactive_student_violations_uu_pdp):
// status akademik LULUS, MENGUNDURKAN_DIRI, DIKELUARKAN, atau akun dinonaktifkan.
func (p *MahasiswaProfile) NonAktif() bool {
	switch strings.ToUpper(strings.TrimSpace(p.StatusAkademik)) {
	case "LULUS", "MENGUNDURKAN_DIRI", "DIKELUARKAN":
		return true
	}
	return !p.IsActive
}

// StatusLabel mengembalikan status akademik untuk pesan ke pengguna.
func (p *MahasiswaProfile) StatusLabel() string {
	if s := strings.ToUpper(strings.TrimSpace(p.StatusAkademik)); s != "" {
		return s
	}
	if p.IsActive {
		return "AKTIF"
	}
	return "NONAKTIF"
}

// MahasiswaDirectory membaca profil berdasarkan NIM (kolom profiles.nomor_induk).
type MahasiswaDirectory interface {
	// FindByNIM mengembalikan profil pemilik NIM, atau nil bila NIM tidak terdaftar.
	FindByNIM(nim string) (*MahasiswaProfile, error)
	// ListMahasiswa mengembalikan semua akun bertipe mahasiswa (aktif maupun
	// tidak), misalnya untuk menghitung jumlah mahasiswa per angkatan di rekap.
	ListMahasiswa() ([]*MahasiswaProfile, error)
}

// ============================================================
// Supabase Implementation (service_role)
// ============================================================

type supabaseMahasiswaDirectory struct {
	client *database.SupabaseClient
}

func NewSupabaseMahasiswaDirectory(client *database.SupabaseClient) MahasiswaDirectory {
	return &supabaseMahasiswaDirectory{client: client}
}

const profileColumns = "id,nomor_induk,nama_lengkap,tipe_pengguna,tipe_akun,angkatan,status_akademik,is_active"

type profileRow struct {
	ID             string  `json:"id"`
	NomorInduk     *string `json:"nomor_induk"`
	NamaLengkap    *string `json:"nama_lengkap"`
	TipePengguna   *string `json:"tipe_pengguna"`
	TipeAkun       *string `json:"tipe_akun"`
	Angkatan       *int    `json:"angkatan"`
	StatusAkademik *string `json:"status_akademik"`
	IsActive       *bool   `json:"is_active"`
}

func (r profileRow) toProfile() *MahasiswaProfile {
	text := func(s *string) string {
		if s == nil {
			return ""
		}
		return strings.TrimSpace(*s)
	}
	return &MahasiswaProfile{
		ID:             r.ID,
		NIM:            text(r.NomorInduk),
		Nama:           text(r.NamaLengkap),
		Angkatan:       r.Angkatan,
		StatusAkademik: text(r.StatusAkademik),
		IsActive:       r.IsActive == nil || *r.IsActive,
		IsMahasiswa:    strings.EqualFold(text(r.TipeAkun), "mahasiswa") || strings.EqualFold(text(r.TipePengguna), "MAHASISWA"),
	}
}

func (d *supabaseMahasiswaDirectory) FindByNIM(nim string) (*MahasiswaProfile, error) {
	nim = strings.TrimSpace(nim)
	if nim == "" {
		return nil, nil
	}
	var rows []profileRow
	if err := d.client.Select("profiles", map[string]string{
		"select":      profileColumns,
		"nomor_induk": fmt.Sprintf("eq.%s", nim),
		"limit":       "1",
	}, &rows); err != nil {
		return nil, fmt.Errorf("gagal membaca profil mahasiswa: %w", err)
	}
	if len(rows) == 0 {
		return nil, nil
	}
	return rows[0].toProfile(), nil
}

func (d *supabaseMahasiswaDirectory) ListMahasiswa() ([]*MahasiswaProfile, error) {
	var rows []profileRow
	if err := d.client.Select("profiles", map[string]string{
		"select":      profileColumns,
		"nomor_induk": "not.is.null",
		"order":       "nomor_induk.asc",
	}, &rows); err != nil {
		return nil, fmt.Errorf("gagal membaca daftar mahasiswa: %w", err)
	}
	list := make([]*MahasiswaProfile, 0, len(rows))
	for _, r := range rows {
		if p := r.toProfile(); p.IsMahasiswa && p.NIM != "" {
			list = append(list, p)
		}
	}
	return list, nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memoryMahasiswaDirectory struct {
	byNIM map[string]MahasiswaProfile
}

// NewMemoryMahasiswaDirectory membuat direktori in-memory dari daftar profil.
func NewMemoryMahasiswaDirectory(profiles ...MahasiswaProfile) MahasiswaDirectory {
	byNIM := make(map[string]MahasiswaProfile, len(profiles))
	for _, p := range profiles {
		byNIM[strings.TrimSpace(p.NIM)] = p
	}
	return &memoryMahasiswaDirectory{byNIM: byNIM}
}

func (d *memoryMahasiswaDirectory) FindByNIM(nim string) (*MahasiswaProfile, error) {
	p, ok := d.byNIM[strings.TrimSpace(nim)]
	if !ok {
		return nil, nil
	}
	return &p, nil
}

func (d *memoryMahasiswaDirectory) ListMahasiswa() ([]*MahasiswaProfile, error) {
	list := make([]*MahasiswaProfile, 0, len(d.byNIM))
	for _, p := range d.byNIM {
		if p.IsMahasiswa {
			p := p
			list = append(list, &p)
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].NIM < list[j].NIM })
	return list, nil
}

// MemoryMahasiswaSeed adalah profil mahasiswa pemilik data contoh di repositori
// memori (beasiswa, pelanggaran, perwalian), agar mode lokal memakai aturan yang
// sama dengan Supabase.
func MemoryMahasiswaSeed() []MahasiswaProfile {
	angkatan := func(v int) *int { return &v }
	return []MahasiswaProfile{
		{ID: "a0000000-0000-0000-0000-000000000005", NIM: "2211521010", Nama: "Rian Pratama", Angkatan: angkatan(2022), StatusAkademik: "AKTIF", IsActive: true, IsMahasiswa: true},
		{NIM: "220101088", Nama: "Budi Darmawan", Angkatan: angkatan(2022), StatusAkademik: "AKTIF", IsActive: true, IsMahasiswa: true},
		{NIM: "230201012", Nama: "Anisa Putri Maharani", Angkatan: angkatan(2023), StatusAkademik: "AKTIF", IsActive: true, IsMahasiswa: true},
	}
}
