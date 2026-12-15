package export

import (
	"archive/zip"
	"bytes"
	"io"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"simpro-backend/internal/model"
)

func sampleCSV() []byte {
	return ExportComplaintRecapCSV(&model.ComplaintRecap{
		TotalAduan:              3,
		TotalSelesai:            1,
		RataRataKepuasanPelapor: 4.5,
		KategoriDist:            map[string]int{"FASILITAS": 2, "AKADEMIK": 1},
		StatusDistribusi:        map[string]int{"SELESAI": 1, "DITERIMA": 2},
	})
}

func TestRenderXLSXValid(t *testing.T) {
	out, err := RenderReport("xlsx", "rekap", sampleCSV())
	if err != nil {
		t.Fatal(err)
	}
	if out.Filename != "rekap.xlsx" || !strings.Contains(out.ContentType, "spreadsheetml") {
		t.Fatalf("metadata salah: %s %s", out.Filename, out.ContentType)
	}
	zr, err := zip.NewReader(bytes.NewReader(out.Data), int64(len(out.Data)))
	if err != nil {
		t.Fatalf("xlsx bukan zip valid: %v", err)
	}
	want := map[string]bool{"[Content_Types].xml": false, "xl/workbook.xml": false, "xl/worksheets/sheet1.xml": false, "xl/styles.xml": false}
	var sheet string
	for _, f := range zr.File {
		if _, ok := want[f.Name]; ok {
			want[f.Name] = true
		}
		if f.Name == "xl/worksheets/sheet1.xml" {
			rc, _ := f.Open()
			b, _ := io.ReadAll(rc)
			rc.Close()
			sheet = string(b)
		}
	}
	for name, found := range want {
		if !found {
			t.Errorf("bagian %s tidak ada", name)
		}
	}
	if !strings.Contains(sheet, "LAPORAN REKAPITULASI LAYANAN ADUAN") || !strings.Contains(sheet, "FASILITAS") {
		t.Errorf("isi lembar kerja tidak memuat data laporan")
	}
	if !strings.Contains(sheet, "<v>2</v>") {
		t.Errorf("angka harus disimpan sebagai sel numerik")
	}
}

func TestRenderPDFValid(t *testing.T) {
	out, err := RenderReport("pdf", "rekap", sampleCSV())
	if err != nil {
		t.Fatal(err)
	}
	if out.ContentType != "application/pdf" || out.Filename != "rekap.pdf" {
		t.Fatalf("metadata salah: %s %s", out.Filename, out.ContentType)
	}
	pdf := string(out.Data)
	if !strings.HasPrefix(pdf, "%PDF-1.4") || !strings.HasSuffix(strings.TrimSpace(pdf), "%%EOF") {
		t.Fatal("struktur PDF tidak lengkap")
	}
	// startxref harus menunjuk tepat ke tabel xref.
	m := regexp.MustCompile(`startxref\n(\d+)\n`).FindStringSubmatch(pdf)
	if m == nil {
		t.Fatal("startxref tidak ditemukan")
	}
	off, _ := strconv.Atoi(m[1])
	if !strings.HasPrefix(pdf[off:], "xref") {
		t.Errorf("offset xref salah")
	}
	// Setiap entri xref menunjuk ke awal objek yang benar.
	entries := regexp.MustCompile(`(\d{10}) 00000 n `).FindAllStringSubmatch(pdf, -1)
	for i, e := range entries {
		o, _ := strconv.Atoi(e[1])
		if !strings.HasPrefix(pdf[o:], strconv.Itoa(i+1)+" 0 obj") {
			t.Errorf("offset objek %d salah", i+1)
		}
	}
	if !strings.Contains(pdf, "FASILITAS") {
		t.Errorf("isi laporan tidak ada di PDF")
	}
}

func TestRenderPDFBanyakHalaman(t *testing.T) {
	var b strings.Builder
	b.WriteString("JUDUL\nKOLOM A,KOLOM B\n")
	for i := 0; i < 120; i++ {
		b.WriteString("baris " + strconv.Itoa(i) + "," + strconv.Itoa(i) + "\n")
	}
	out, err := RenderReport("pdf", "x", []byte(b.String()))
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(out.Data), "/Type /Page /Parent"); n < 2 {
		t.Errorf("120 baris harus terbagi ke beberapa halaman, got %d", n)
	}
}

func TestRenderCSVDefault(t *testing.T) {
	out, _ := RenderReport("csv", "r", []byte("A,B\n"))
	if out.Filename != "r.csv" || !strings.HasPrefix(out.ContentType, "text/csv") {
		t.Errorf("csv default salah: %+v", out)
	}
	if IsExportFormat("json") || !IsExportFormat("XLSX") {
		t.Errorf("IsExportFormat salah")
	}
}
