package export

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"simpro-backend/internal/model"
)

// Add UTF-8 BOM so Excel opens CSV with proper encoding automatically
var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

const noData = "Belum ada data"

func printedAt() string { return time.Now().In(model.WIB).Format("02-01-2006 15:04") + " WIB" }

func averageOr(value float64, format string, available bool) string {
	if !available {
		return noData
	}
	return fmt.Sprintf(format, value)
}

// Kode yang ejaannya tidak cukup diubah menjadi huruf judul.
var labels = map[string]string{
	"HKI":                   "HKI",
	"DISAHKAN_KAPRODI":      "Disahkan Kaprodi",
	"DISETUJUI_GKM":         "Disetujui GKM",
	"PERUNDUNGAN_KEKERASAN": "Perundungan / Kekerasan Seksual",
	"TIDAK_PERLU":           "Tidak Perlu Verifikasi",
	"MENUNGGU":              "Menunggu Verifikasi",
	"NON_PERINGKAT":         "Non-Peringkat",
	"HONOR":                 "Honorarium",
}

var enumCode = regexp.MustCompile(`^[A-Z]+(_[A-Z0-9]+)*$`)

// label mengubah kode data (mis. DALAM_REVIEW) menjadi tulisan yang dibaca pengguna laporan.
func label(code string) string {
	if text, ok := labels[code]; ok {
		return text
	}
	if !enumCode.MatchString(code) {
		return code
	}
	words := strings.Split(strings.ToLower(code), "_")
	for i, word := range words {
		words[i] = strings.ToUpper(word[:1]) + word[1:]
	}
	return strings.Join(words, " ")
}

func ExportSurveyRecapCSV(recap *model.SurveyRecap) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN REKAPITULASI KEPUASAN MITRA (KP, PSI, PDLK)"})
	_ = w.Write([]string{"Judul Survei", recap.Judul})
	_ = w.Write([]string{"Tanggal Cetak", printedAt()})
	_ = w.Write([]string{"Total Undangan Terkirim", strconv.Itoa(recap.TotalUndangan)})
	_ = w.Write([]string{"Total Responden", strconv.Itoa(recap.TotalResponden)})
	rate := noData
	if recap.TotalUndangan > 0 {
		rate = fmt.Sprintf("%.2f%% (%d dari %d undangan)", recap.ResponseRate, recap.UndanganTerisi, recap.TotalUndangan)
	}
	_ = w.Write([]string{"Tingkat Respons Undangan", rate})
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
	_ = w.Write([]string{"Tanggal Cetak", printedAt()})
	_ = w.Write([]string{"Total Mata Kuliah", strconv.Itoa(recap.TotalMataKuliah)})
	_ = w.Write([]string{"Total Pengajuan", strconv.Itoa(recap.TotalPengajuan)})
	_ = w.Write([]string{"Disetujui / Disahkan", strconv.Itoa(recap.TotalDisetujui)})
	_ = w.Write([]string{"Draf Belum Diajukan", strconv.Itoa(recap.BelumMengumpulkan)})
	_ = w.Write([]string{"Belum Selesai Revisi", strconv.Itoa(recap.BelumSelesaiRevisi)})
	_ = w.Write([]string{"Persentase Kepatuhan (%)", fmt.Sprintf("%.2f", recap.PersentaseKepatuhan)})
	_ = w.Write([]string{""})
	_ = w.Write([]string{"STATUS", "JUMLAH"})
	for _, s := range sortedKeys(recap.StatusDistribusi) {
		_ = w.Write([]string{label(s), strconv.Itoa(recap.StatusDistribusi[s])})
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
	_ = w.Write([]string{"Tanggal Cetak", printedAt()})
	_ = w.Write([]string{"Total Aduan", strconv.Itoa(recap.TotalAduan)})
	_ = w.Write([]string{"Selesai / Ditutup", strconv.Itoa(recap.TotalSelesai)})
	_ = w.Write([]string{"Tereskalasi ke Kaprodi", strconv.Itoa(recap.TotalTereskalasiKaprodi)})
	_ = w.Write([]string{"Diteruskan ke Satgas", strconv.Itoa(recap.TotalDiteruskanSatgas)})
	_ = w.Write([]string{"Rata-rata Waktu Penyelesaian (hari)", averageOr(recap.RataRataWaktuPenyelesaianHari, "%.1f", recap.TotalSelesai > 0)})
	_ = w.Write([]string{"Rata-rata Kepuasan Pelapor (1-5)", averageOr(recap.RataRataKepuasanPelapor, "%.2f", recap.RataRataKepuasanPelapor > 0)})
	_ = w.Write([]string{""})
	_ = w.Write([]string{"KATEGORI", "JUMLAH"})
	for _, k := range sortedKeys(recap.KategoriDist) {
		_ = w.Write([]string{label(k), strconv.Itoa(recap.KategoriDist[k])})
	}
	_ = w.Write([]string{""})
	_ = w.Write([]string{"STATUS", "JUMLAH"})
	for _, s := range sortedKeys(recap.StatusDistribusi) {
		_ = w.Write([]string{label(s), strconv.Itoa(recap.StatusDistribusi[s])})
	}
	w.Flush()
	return buf.Bytes()
}

// recapPublications hanya memuat karya yang sah masuk rekap: tidak ditolak, dan karya mahasiswa
// harus sudah diverifikasi dosen. Aturannya sama dengan halaman rekap.
func recapPublications(pubs []*model.Publication) []*model.Publication {
	var valid []*model.Publication
	for _, p := range pubs {
		if p.Status == model.PubStatusDitolak || p.StatusVerifikasi == "DITOLAK" || p.StatusVerifikasi == "MENUNGGU" {
			continue
		}
		if strings.EqualFold(p.TipePencatat, "MAHASISWA") && p.StatusVerifikasi != "TERVERIFIKASI" {
			continue
		}
		valid = append(valid, p)
	}
	return valid
}

func ExportPublicationRecapCSV(pubs []*model.Publication) []byte {
	pubs = recapPublications(pubs)
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN REKAPITULASI PUBLIKASI ILMIAH DOSEN & MAHASISWA"})
	_ = w.Write([]string{"Tanggal Cetak", printedAt()})
	_ = w.Write([]string{"Total Naskah", strconv.Itoa(len(pubs))})
	_ = w.Write([]string{""})

	_ = w.Write([]string{"NO", "JUDUL PUBLIKASI", "TIPE", "STATUS", "TAHUN", "PERINGKAT", "JUMLAH PENULIS", "VERIFIKASI"})
	for i, p := range pubs {
		_ = w.Write([]string{
			strconv.Itoa(i + 1),
			p.Judul,
			label(string(p.Tipe)),
			label(string(p.Status)),
			strconv.Itoa(p.TahunTerbit),
			label(p.Peringkat),
			strconv.Itoa(len(p.Authors)),
			label(p.StatusVerifikasi),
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
	_ = w.Write([]string{"Tanggal Cetak", printedAt()})
	_ = w.Write([]string{"Total Perjalanan", strconv.Itoa(recap.TotalPerjalanan)})
	_ = w.Write([]string{"Total Estimasi Biaya (Rp)", fmt.Sprintf("%.0f", recap.TotalEstimasiBiaya)})
	_ = w.Write([]string{"Total Realisasi Biaya (Rp)", fmt.Sprintf("%.0f", recap.TotalRealisasiBiaya)})
	_ = w.Write([]string{"Selisih Estimasi dan Realisasi (Rp)", fmt.Sprintf("%.0f", recap.EstimasiTerealisasi-recap.TotalRealisasiBiaya)})
	_ = w.Write([]string{""})

	_ = w.Write([]string{"STATUS PERJALANAN", "JUMLAH"})
	for _, status := range sortedKeys(recap.StatusDistribusi) {
		_ = w.Write([]string{label(status), strconv.Itoa(recap.StatusDistribusi[status])})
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
	_ = w.Write([]string{"Tanggal Cetak", printedAt()})
	_ = w.Write([]string{"Total Pagu Anggaran (Rp)", fmt.Sprintf("%.0f", serapan.PaguTotal)})
	_ = w.Write([]string{"Total Serapan Riil (Rp)", fmt.Sprintf("%.0f", serapan.TotalTerpakai)})
	_ = w.Write([]string{"Persentase Serapan", fmt.Sprintf("%.2f%%", serapan.PersentaseSerapan)})
	_ = w.Write([]string{""})

	_ = w.Write([]string{"TRIWULAN RENCANA", "SERAPAN (%)"})
	for _, tw := range sortedKeys(serapan.SerapanPerTriwulan) {
		_ = w.Write([]string{tw, fmt.Sprintf("%.2f%%", serapan.SerapanPerTriwulan[tw])})
	}
	_ = w.Write([]string{""})

	_ = w.Write([]string{"POS / KATEGORI ANGGARAN", "SERAPAN (%)"})
	for _, pos := range sortedKeys(serapan.SerapanPerPos) {
		_ = w.Write([]string{label(pos), fmt.Sprintf("%.2f%%", serapan.SerapanPerPos[pos])})
	}

	w.Flush()
	return buf.Bytes()
}

func ExportEvaluationRecapCSV(recap *model.EvaluationRecap) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	w := csv.NewWriter(&buf)

	_ = w.Write([]string{"LAPORAN REKAPITULASI POST-EVALUASI PERKULIAHAN & CPMK"})
	_ = w.Write([]string{"Tanggal Cetak", printedAt()})
	_ = w.Write([]string{"Total Evaluasi Kelas", strconv.Itoa(recap.TotalEvaluasi)})
	_ = w.Write([]string{"Persentase Submit Evaluasi", fmt.Sprintf("%.2f%%", recap.PersentaseSubmitted)})
	_ = w.Write([]string{"Rata-Rata Indeks Kepuasan Mahasiswa", averageOr(recap.RataRataKepuasanMhs, "%.2f / 5.0", recap.RataRataKepuasanMhs > 0)})
	_ = w.Write([]string{"Rata-Rata Persentase Kelulusan", fmt.Sprintf("%.2f%%", recap.RataRataKelulusan)})
	_ = w.Write([]string{"Persentase CPMK Tercapai", fmt.Sprintf("%.2f%%", recap.PersentaseCpmkTercapai)})

	w.Flush()
	return buf.Bytes()
}

