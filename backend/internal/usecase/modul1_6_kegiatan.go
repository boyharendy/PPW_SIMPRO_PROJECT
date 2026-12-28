package usecase

import (
	"fmt"
	"strings"
	"time"
)

// maxJamPerKegiatan: satu catatan jam karya atau sanksi sosial berisi satu
// kegiatan dalam satu hari, jadi durasinya tidak mungkin lebih dari 24 jam.
const maxJamPerKegiatan = 24

// cekJamKegiatan menolak durasi kegiatan di atas 24 jam (durasi kosong/nol sudah
// ditolak aturan wajib isi masing-masing).
func cekJamKegiatan(jam int, label string) error {
	if jam > maxJamPerKegiatan {
		return fmt.Errorf("%s satu kegiatan paling banyak %d jam", label, maxJamPerKegiatan)
	}
	return nil
}

// cekTanggalKegiatan: tanggal kegiatan (YYYY-MM-DD) harus tanggal yang sah dan
// tidak melewati hari ini (WIB), karena yang dicatat adalah kegiatan yang sudah
// dilakukan. Tanggal kosong ditangani aturan wajib isi masing-masing.
func cekTanggalKegiatan(raw, label string, now time.Time) error {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	if len(raw) > 10 {
		raw = raw[:10]
	}
	t, err := time.Parse("2006-01-02", raw)
	if err != nil {
		return fmt.Errorf("%s tidak valid, gunakan format YYYY-MM-DD", label)
	}
	if t.After(tanggalHariIni(now)) {
		return fmt.Errorf("%s tidak boleh melewati hari ini", label)
	}
	return nil
}
