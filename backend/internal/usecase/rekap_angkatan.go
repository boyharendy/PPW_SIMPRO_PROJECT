package usecase

import (
	"math"
	"sort"
	"strings"

	"simpro-backend/internal/repository"
)

// angkatanMahasiswaAktif memetakan NIM setiap mahasiswa aktif ke angkatannya,
// sebagai dasar rekap per angkatan (UKM, sertifikat). Angkatan diambil dari
// profil akun; bila profil belum mencatatnya, dipakai angkatan yang tercatat di
// data modul (cadangan). Mahasiswa yang angkatannya belum diketahui sama sekali
// belum dapat dihitung. Tanpa sumber akun hasilnya kosong, sehingga rekap tidak
// pernah memakai angka contoh.
func angkatanMahasiswaAktif(dir repository.MahasiswaDirectory, cadangan map[string]int) (map[string]int, error) {
	out := map[string]int{}
	if dir == nil {
		return out, nil
	}
	list, err := dir.ListMahasiswa()
	if err != nil {
		return nil, err
	}
	for _, p := range list {
		if p == nil || p.NonAktif() {
			continue
		}
		nim := strings.TrimSpace(p.NIM)
		if nim == "" {
			continue
		}
		angkatan := cadangan[nim]
		if p.Angkatan != nil && *p.Angkatan > 0 {
			angkatan = *p.Angkatan
		}
		if angkatan > 0 {
			out[nim] = angkatan
		}
	}
	return out, nil
}

// jumlahPerAngkatan menghitung banyak mahasiswa per angkatan dari peta NIM->angkatan.
func jumlahPerAngkatan(populasi map[string]int) map[int]int {
	total := map[int]int{}
	for _, a := range populasi {
		total[a]++
	}
	return total
}

// urutAngkatan mengembalikan daftar angkatan terurut naik.
func urutAngkatan(total map[int]int) []int {
	keys := make([]int, 0, len(total))
	for a := range total {
		keys = append(keys, a)
	}
	sort.Ints(keys)
	return keys
}

// persen membulatkan bagian/total ke dua angka desimal (0 bila total kosong).
func persen(bagian, total int) float64 {
	if total <= 0 {
		return 0
	}
	return math.Round(float64(bagian)*10000/float64(total)) / 100
}
