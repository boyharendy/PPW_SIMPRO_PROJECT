package model

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// AcademicPeriodAt memberi tahun akademik dan semester pada suatu tanggal.
// Tahun akademik dimulai Agustus: Agustus–Januari Ganjil, Februari–Juli Genap.
func AcademicPeriodAt(t time.Time) (tahun, semester string) {
	start := t.Year()
	if t.Month() < time.August {
		start--
	}
	semester = "GANJIL"
	if t.Month() >= time.February && t.Month() < time.August {
		semester = "GENAP"
	}
	return AcademicYearFrom(start), semester
}

// AcademicYearFrom menulis tahun akademik dari tahun awalnya, mis. 2026 menjadi "2026/2027".
func AcademicYearFrom(start int) string { return fmt.Sprintf("%d/%d", start, start+1) }

// Complete merapikan isian periode: tahun harus berurutan, dan tanggal yang kosong diisi rentang semesternya.
func (p *AcademicPeriod) Complete() error {
	p.TahunAkademik = strings.TrimSpace(p.TahunAkademik)
	if p.TahunAkademik == "" {
		return errors.New("tahun akademik wajib diisi")
	}
	awal, akhir, _ := strings.Cut(p.TahunAkademik, "/")
	start, err := strconv.Atoi(awal)
	end, err2 := strconv.Atoi(akhir)
	if err != nil || err2 != nil || start < 2000 || start > 2100 || end != start+1 {
		return errors.New("tahun akademik harus berurutan, misalnya " + AcademicYearFrom(time.Now().Year()))
	}
	p.Semester = strings.ToUpper(strings.TrimSpace(p.Semester))
	mulai, selesai := fmt.Sprintf("%d-08-01", start), fmt.Sprintf("%d-01-31", end)
	switch p.Semester {
	case "", "GANJIL":
		p.Semester = "GANJIL"
	case "GENAP":
		mulai, selesai = fmt.Sprintf("%d-02-01", end), fmt.Sprintf("%d-07-31", end)
	default:
		return errors.New("semester harus Ganjil atau Genap")
	}
	if p.TanggalMulai == "" {
		p.TanggalMulai = mulai
	}
	if p.TanggalSelesai == "" {
		p.TanggalSelesai = selesai
	}
	from, err := time.Parse("2006-01-02", p.TanggalMulai)
	to, err2 := time.Parse("2006-01-02", p.TanggalSelesai)
	if err != nil || err2 != nil {
		return errors.New("tanggal mulai dan selesai periode tidak valid")
	}
	if !to.After(from) {
		return errors.New("tanggal selesai periode harus setelah tanggal mulai")
	}
	return nil
}
