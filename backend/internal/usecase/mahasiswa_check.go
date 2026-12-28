package usecase

import (
	"fmt"
	"strings"
	"unicode"

	"simpro-backend/internal/repository"
)

// AccountSources adalah sumber data akun untuk pemeriksaan di fitur kemahasiswaan.
// Keduanya opsional: tanpa direktori (pengujian unit), pemeriksaan terkait dilewati.
type AccountSources struct {
	// Dosen membaca peran akun untuk penunjukan Dosen Wali, Verifikator, dan Pembina.
	Dosen repository.DosenRoleDirectory
	// Mahasiswa membaca profil pemilik NIM.
	Mahasiswa repository.MahasiswaDirectory
}

func firstAccountSources(sources []AccountSources) AccountSources {
	var out AccountSources
	for _, s := range sources {
		if out.Dosen == nil {
			out.Dosen = s.Dosen
		}
		if out.Mahasiswa == nil {
			out.Mahasiswa = s.Mahasiswa
		}
	}
	return out
}

// sameNama membandingkan nama tanpa memedulikan huruf besar, spasi, atau tanda baca,
// misalnya "rian  pratama" sama dengan "Rian Pratama".
func sameNama(a, b string) bool {
	norm := func(s string) string {
		var sb strings.Builder
		for _, r := range strings.ToLower(s) {
			if unicode.IsLetter(r) || unicode.IsDigit(r) {
				sb.WriteRune(r)
			}
		}
		return sb.String()
	}
	return norm(a) != "" && norm(a) == norm(b)
}

// findMahasiswaAktif memastikan NIM milik akun mahasiswa yang terdaftar dan masih
// aktif, lalu mengembalikan profilnya. akibat menjelaskan apa yang tertolak bila
// mahasiswanya sudah tidak aktif. Tanpa direktori (pengujian unit), pemeriksaan
// dilewati dan profil nil.
func findMahasiswaAktif(dir repository.MahasiswaDirectory, nim, akibat string) (*repository.MahasiswaProfile, error) {
	if dir == nil {
		return nil, nil
	}
	nim = strings.TrimSpace(nim)
	profile, err := dir.FindByNIM(nim)
	if err != nil {
		return nil, fmt.Errorf("gagal memeriksa NIM mahasiswa: %w", err)
	}
	if profile == nil || !profile.IsMahasiswa {
		return nil, fmt.Errorf("NIM %s tidak terdaftar sebagai akun mahasiswa. Periksa kembali NIM-nya", nim)
	}
	if profile.NonAktif() {
		return nil, fmt.Errorf("mahasiswa NIM %s sudah tidak aktif (%s), %s", nim, profile.StatusLabel(), akibat)
	}
	return profile, nil
}

// requireMahasiswa seperti findMahasiswaAktif, ditambah nama harus sesuai isian
// form. Dipakai saat staf mengetik NIM: nama ikut dicek agar NIM yang salah ketik
// tetapi kebetulan milik mahasiswa lain tidak lolos diam-diam.
func requireMahasiswa(dir repository.MahasiswaDirectory, nim, nama, akibat string) (*repository.MahasiswaProfile, error) {
	profile, err := findMahasiswaAktif(dir, nim, akibat)
	if err != nil || profile == nil {
		return nil, err
	}
	nim = strings.TrimSpace(nim)
	if profile.Nama != "" && !sameNama(profile.Nama, nama) {
		return nil, fmt.Errorf("nama tidak sesuai dengan akun NIM %s (tercatat: %s). Periksa kembali NIM atau nama mahasiswa", nim, profile.Nama)
	}
	return profile, nil
}
