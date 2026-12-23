package export

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"sort"
	"strconv"
	"time"

	"simpro-backend/internal/model"
)

// Add UTF-8 BOM so Excel opens CSV with proper encoding automatically
var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

func ExportSurveyRecapCSV(recap *model.SurveyRecap) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN REKAPITULASI KEPUASAN MITRA (KP, PSI, PDLK)"})
	_ = w.Write([]string{"Judul Survei", recap.Judul})
	_ = w.Write([]string{"Tanggal Cetak", time.Now().Format("2006-01-02 15:04:05")})
	_ = w.Write([]string{"Total Undangan Terkirim", strconv.Itoa(recap.TotalUndangan)})
	_ = w.Write([]string{"Total Responden", strconv.Itoa(recap.TotalResponden)})
	_ = w.Write([]string{"Response Rate (%)", fmt.Sprintf("%.2f%%", recap.ResponseRate)})
	_ = w.Write([]string{"Skor Rata-Rata Keseluruhan", fmt.Sprintf("%.2f / 5.0", recap.SkorRataRata)})
	_ = w.Write([]string{""})

	// Skor Per Aspek
	_ = w.Write([]string{"ASPEK PENILAIAN", "SKOR RATA-RATA"})
	for _, aspek := range sortedKeys(recap.SkorPerAspek) {
		_ = w.Write([]string{aspek, fmt.Sprintf("%.2f", recap.SkorPerAspek[aspek])})
	}
	_ = w.Write([]string{""})

	// Skor Per Program
	_ = w.Write([]string{"PROGRAM", "SKOR RATA-RATA"})
	for _, prog := range sortedKeys(recap.SkorPerProgram) {
		_ = w.Write([]string{prog, fmt.Sprintf("%.2f", recap.SkorPerProgram[prog])})
	}
	_ = w.Write([]string{""})

	// Skor Per Mitra
	_ = w.Write([]string{"MITRA", "SKOR RATA-RATA"})
	for _, mitra := range sortedKeys(recap.SkorPerMitra) {
		_ = w.Write([]string{mitra, fmt.Sprintf("%.2f", recap.SkorPerMitra[mitra])})
	}
	_ = w.Write([]string{""})

	// Tren antar periode
	_ = w.Write([]string{"PERIODE", "SKOR RATA-RATA", "RESPONDEN"})
	for _, p := range recap.TrenPeriode {
		_ = w.Write([]string{p.Periode, fmt.Sprintf("%.2f", p.SkorRataRata), strconv.Itoa(p.Responden)})
	}

	w.Flush()
	return buf.Bytes()
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

// ExportRpsRecapCSV: rekap status review RPS.
func ExportRpsRecapCSV(recap *model.RpsRecap) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"LAPORAN REKAPITULASI STATUS REVIEW RPS"})
	_ = w.Write([]string{"Tanggal Cetak", time.Now().Format("2006-01-02 15:04:05")})
	_ = w.Write([]string{"Total Mata Kuliah", strconv.Itoa(recap.TotalMataKuliah)})
	_ = w.Write([]string{"Total Pengajuan", strconv.Itoa(recap.TotalPengajuan)})
	_ = w.Write([]string{"Disetujui / Disahkan", strconv.Itoa(recap.TotalDisetujui)})
	_ = w.Write([]string{"Belum Mengajukan", strconv.Itoa(recap.BelumMengumpulkan)})
	_ = w.Write([]string{"Belum Selesai Revisi", strconv.Itoa(recap.BelumSelesaiRevisi)})
	_ = w.Write([]string{"Persentase Kepatuhan (%)", fmt.Sprintf("%.2f", recap.PersentaseKepatuhan)})
	_ = w.Write([]string{""})
	_ = w.Write([]string{"STATUS", "JUMLAH"})
	for _, s := range sortedKeys(recap.StatusDistribusi) {
		_ = w.Write([]string{s, strconv.Itoa(recap.StatusDistribusi[s])})
	}
	w.Flush()
	return buf.Bytes()
}

// ExportComplaintRecapCSV: rekap aduan HANYA agregat — tanpa narasi atau data individual.
func ExportComplaintRecapCSV(recap *model.ComplaintRecap) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"LAPORAN REKAPITULASI LAYANAN ADUAN MAHASISWA (AGREGAT)"})
	_ = w.Write([]string{"Tanggal Cetak", time.Now().Format("2006-01-02 15:04:05")})
	_ = w.Write([]string{"Total Aduan", strconv.Itoa(recap.TotalAduan)})
	_ = w.Write([]string{"Selesai / Ditutup", strconv.Itoa(recap.TotalSelesai)})
	_ = w.Write([]string{"Tereskalasi ke Kaprodi", strconv.Itoa(recap.TotalTereskalasiKaprodi)})
	_ = w.Write([]string{"Diteruskan ke Satgas", strconv.Itoa(recap.TotalDiteruskanSatgas)})
	_ = w.Write([]string{"Rata-rata Waktu Penyelesaian (hari)", fmt.Sprintf("%.1f", recap.RataRataWaktuPenyelesaianHari)})
	_ = w.Write([]string{"Rata-rata Kepuasan Pelapor (1-5)", fmt.Sprintf("%.2f", recap.RataRataKepuasanPelapor)})
	_ = w.Write([]string{""})
	_ = w.Write([]string{"KATEGORI", "JUMLAH"})
	for _, k := range sortedKeys(recap.KategoriDist) {
		_ = w.Write([]string{k, strconv.Itoa(recap.KategoriDist[k])})
	}
	_ = w.Write([]string{""})
	_ = w.Write([]string{"STATUS", "JUMLAH"})
	for _, s := range sortedKeys(recap.StatusDistribusi) {
		_ = w.Write([]string{s, strconv.Itoa(recap.StatusDistribusi[s])})
	}
	w.Flush()
	return buf.Bytes()
}

func ExportPublicationRecapCSV(pubs []*model.Publication) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN REKAPITULASI PUBLIKASI ILMIAH DOSEN & MAHASISWA"})
	_ = w.Write([]string{"Tanggal Cetak", time.Now().Format("2006-01-02 15:04:05")})
	_ = w.Write([]string{"Total Naskah", strconv.Itoa(len(pubs))})
	_ = w.Write([]string{""})

	_ = w.Write([]string{"NO", "JUDUL PUBLIKASI", "TIPE", "STATUS", "TAHUN", "PERINGKAT", "JUMLAH PENULIS", "VERIFIKASI"})
	for i, p := range pubs {
		_ = w.Write([]string{
			strconv.Itoa(i + 1),
			p.Judul,
			string(p.Tipe),
			string(p.Status),
			strconv.Itoa(p.TahunTerbit),
			p.Peringkat,
			strconv.Itoa(len(p.Authors)),
			p.StatusVerifikasi,
		})
	}

	w.Flush()
	return buf.Bytes()
}

func ExportTripRecapCSV(recap *model.TripRecap) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN REKAPITULASI PERJALANAN DINAS & SPPD PRODI"})
	_ = w.Write([]string{"Tanggal Cetak", time.Now().Format("2006-01-02 15:04:05")})
	_ = w.Write([]string{"Total Perjalanan", strconv.Itoa(recap.TotalPerjalanan)})
	_ = w.Write([]string{"Total Estimasi Biaya (Rp)", fmt.Sprintf("%.2f", recap.TotalEstimasiBiaya)})
	_ = w.Write([]string{"Total Realisasi Biaya (Rp)", fmt.Sprintf("%.2f", recap.TotalRealisasiBiaya)})
	_ = w.Write([]string{"Efisiensi / Deviasi (Rp)", fmt.Sprintf("%.2f", recap.TotalEstimasiBiaya-recap.TotalRealisasiBiaya)})
	_ = w.Write([]string{""})

	_ = w.Write([]string{"STATUS PERJALANAN", "JUMLAH"})
	for status, count := range recap.StatusDistribusi {
		_ = w.Write([]string{status, strconv.Itoa(count)})
	}

	w.Flush()
	return buf.Bytes()
}

func ExportRkaSerapanCSV(serapan *model.RkaSerapan) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN MONITORING SERAPAN ANGGARAN RKA PRODI"})
	_ = w.Write([]string{"Tahun Anggaran", serapan.TahunAnggaran})
	_ = w.Write([]string{"Tanggal Cetak", time.Now().Format("2006-01-02 15:04:05")})
	_ = w.Write([]string{"Total Pagu Anggaran (Rp)", fmt.Sprintf("%.2f", serapan.PaguTotal)})
	_ = w.Write([]string{"Total Serapan Riil (Rp)", fmt.Sprintf("%.2f", serapan.TotalTerpakai)})
	_ = w.Write([]string{"Persentase Serapan", fmt.Sprintf("%.2f%%", serapan.PersentaseSerapan)})
	_ = w.Write([]string{""})

	_ = w.Write([]string{"TRIWULAN", "SERAPAN (%)"})
	for _, tw := range sortedKeys(serapan.SerapanPerTriwulan) {
		_ = w.Write([]string{tw, fmt.Sprintf("%.2f%%", serapan.SerapanPerTriwulan[tw])})
	}
	_ = w.Write([]string{""})

	_ = w.Write([]string{"POS / KATEGORI ANGGARAN", "SERAPAN (%)"})
	for _, pos := range sortedKeys(serapan.SerapanPerPos) {
		_ = w.Write([]string{pos, fmt.Sprintf("%.2f%%", serapan.SerapanPerPos[pos])})
	}

	w.Flush()
	return buf.Bytes()
}

func ExportEvaluationRecapCSV(recap *model.EvaluationRecap) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN REKAPITULASI POST-EVALUASI PERKULIAHAN & CPMK"})
	_ = w.Write([]string{"Tanggal Cetak", time.Now().Format("2006-01-02 15:04:05")})
	_ = w.Write([]string{"Total Evaluasi Kelas", strconv.Itoa(recap.TotalEvaluasi)})
	_ = w.Write([]string{"Persentase Submit Evaluasi", fmt.Sprintf("%.2f%%", recap.PersentaseSubmitted)})
	_ = w.Write([]string{"Rata-Rata Indeks Kepuasan Mahasiswa", fmt.Sprintf("%.2f / 5.0", recap.RataRataKepuasanMhs)})
	_ = w.Write([]string{"Rata-Rata Persentase Kelulusan", fmt.Sprintf("%.2f%%", recap.RataRataKelulusan)})
	_ = w.Write([]string{"Persentase CPMK Tercapai", fmt.Sprintf("%.2f%%", recap.PersentaseCpmkTercapai)})

	w.Flush()
	return buf.Bytes()
}

