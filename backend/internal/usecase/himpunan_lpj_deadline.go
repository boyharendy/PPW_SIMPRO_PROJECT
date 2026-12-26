package usecase

import (
	"errors"
	"strings"
	"time"

	"simpro-backend/internal/model"
)

// lpjGraceDays: LPJ wajib dikumpulkan paling lambat 14 hari setelah kegiatan
// selesai (BPMN: boundary event "Tenggat LPJ terlampaui").
const lpjGraceDays = 14

// hasFile memastikan pengajuan menyertakan berkas (data URL atau tautan).
func hasFile(url *string) bool {
	return url != nil && strings.TrimSpace(*url) != ""
}

// lpjNow dapat diganti di test agar perhitungan keterlambatan deterministik.
var lpjNow = time.Now

// applyLpjDeadline menghitung tanggal pengumpulan, tenggat, dan hari
// keterlambatan di server sehingga nilai kiriman klien tidak dipercaya.
func applyLpjDeadline(l *model.HimpunanLpj) error {
	raw := strings.TrimSpace(l.TanggalPelaksanaanSelesai)
	if len(raw) > 10 {
		raw = raw[:10]
	}
	selesai, err := time.Parse("2006-01-02", raw)
	if err != nil {
		return errors.New("tanggal selesai pelaksanaan kegiatan wajib diisi (format YYYY-MM-DD)")
	}
	now := lpjNow()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if selesai.After(today) {
		return errors.New("LPJ hanya dapat diunggah setelah kegiatan selesai dilaksanakan")
	}
	tenggat := selesai.AddDate(0, 0, lpjGraceDays)
	l.TanggalPelaksanaanSelesai = raw
	l.TanggalPengumpulan = today.Format("2006-01-02")
	l.TenggatPengumpulan = tenggat.Format("2006-01-02")
	l.HariKeterlambatan = 0
	if today.After(tenggat) {
		l.HariKeterlambatan = int(today.Sub(tenggat).Hours() / 24)
	}
	return nil
}
