package export

// Pembuat dokumen ekspor: Excel (.xlsx) dan PDF sungguhan dari baris laporan yang sama
// dengan versi CSV, tanpa pustaka pihak ketiga.
//   - XLSX: paket Office Open XML minimal (zip berisi XML lembar kerja + gaya).
//   - PDF : PDF 1.4 dengan font standar Helvetica, A4 lanskap, tabel teks berhalaman.

import (
	"archive/zip"
	"bytes"
	"encoding/csv"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Format yang didukung endpoint rekap melalui parameter ?format=.
const (
	FormatCSV  = "csv"
	FormatXLSX = "xlsx"
	FormatPDF  = "pdf"
)

// Rendered adalah hasil ekspor siap dikirim ke klien.
type Rendered struct {
	Data        []byte
	ContentType string
	Filename    string
}

// RenderReport mengubah laporan berformat CSV menjadi format yang diminta.
// Baris pertama dianggap judul; baris yang seluruh selnya huruf kapital dianggap kepala tabel.
func RenderReport(format, baseName string, csvData []byte) (Rendered, error) {
	switch strings.ToLower(format) {
	case FormatXLSX:
		rows, err := parseCSV(csvData)
		if err != nil {
			return Rendered{}, err
		}
		data, err := buildXLSX(rows)
		return Rendered{data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", baseName + ".xlsx"}, err
	case FormatPDF:
		rows, err := parseCSV(csvData)
		if err != nil {
			return Rendered{}, err
		}
		return Rendered{buildPDF(rows), "application/pdf", baseName + ".pdf"}, nil
	default:
		return Rendered{csvData, "text/csv; charset=utf-8", baseName + ".csv"}, nil
	}
}

// IsExportFormat menandai permintaan ekspor berkas (bukan respons JSON).
func IsExportFormat(format string) bool {
	switch strings.ToLower(format) {
	case FormatCSV, FormatXLSX, FormatPDF:
		return true
	}
	return false
}

func parseCSV(data []byte) ([][]string, error) {
	data = bytes.TrimPrefix(data, utf8BOM)
	r := csv.NewReader(bytes.NewReader(data))
	r.FieldsPerRecord = -1
	rows, err := r.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("gagal membaca data laporan: %w", err)
	}
	return rows, nil
}

func isHeaderRow(i int, row []string) bool {
	if i == 0 {
		return true
	}
	nonEmpty := 0
	for _, c := range row {
		c = strings.TrimSpace(c)
		if c == "" {
			continue
		}
		nonEmpty++
		if c != strings.ToUpper(c) || strings.ToUpper(c) == strings.ToLower(c) {
			return false
		}
	}
	return nonEmpty > 0
}

func isBlankRow(row []string) bool {
	for _, c := range row {
		if strings.TrimSpace(c) != "" {
			return false
		}
	}
	return true
}

// ---------------------------------------------------------------- XLSX

func xmlEscape(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r == '&':
			b.WriteString("&amp;")
		case r == '<':
			b.WriteString("&lt;")
		case r == '>':
			b.WriteString("&gt;")
		case r == '"':
			b.WriteString("&quot;")
		case r == '\t' || r == '\n' || r == '\r' || r >= 0x20:
			b.WriteRune(r)
		}
	}
	return b.String()
}

func columnName(i int) string {
	name := ""
	for i >= 0 {
		name = string(rune('A'+i%26)) + name
		i = i/26 - 1
	}
	return name
}

// numericCell mengembalikan nilai angka murni (mis. "12", "4.50") agar bisa dihitung di Excel.
func numericCell(s string) (string, bool) {
	s = strings.TrimSpace(s)
	if s == "" || strings.HasPrefix(s, "0") && len(s) > 1 && !strings.HasPrefix(s, "0.") {
		return "", false // pertahankan kode berawalan nol sebagai teks
	}
	if _, err := strconv.ParseFloat(s, 64); err != nil {
		return "", false
	}
	return s, true
}

func buildXLSX(rows [][]string) ([]byte, error) {
	maxCols := 1
	widths := map[int]int{}
	for _, row := range rows {
		if len(row) > maxCols {
			maxCols = len(row)
		}
		for j, c := range row {
			if n := utf8.RuneCountInString(c); n > widths[j] {
				widths[j] = n
			}
		}
	}

	var sheet strings.Builder
	sheet.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`)
	sheet.WriteString(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`)
	sheet.WriteString(`<cols>`)
	for j := 0; j < maxCols; j++ {
		w := widths[j] + 2
		if j == 0 && len(rows) > 0 && widths[0] == utf8.RuneCountInString(rows[0][0]) {
			w = 28 // judul laporan jangan melebarkan kolom pertama
		}
		w = int(math.Max(10, math.Min(60, float64(w))))
		fmt.Fprintf(&sheet, `<col min="%d" max="%d" width="%d" customWidth="1"/>`, j+1, j+1, w)
	}
	sheet.WriteString(`</cols><sheetData>`)
	for i, row := range rows {
		fmt.Fprintf(&sheet, `<row r="%d">`, i+1)
		style := 0
		if i == 0 {
			style = 1 // judul
		} else if isHeaderRow(i, row) {
			style = 2 // kepala tabel
		}
		for j, c := range row {
			ref := fmt.Sprintf("%s%d", columnName(j), i+1)
			if num, ok := numericCell(c); ok && style == 0 {
				fmt.Fprintf(&sheet, `<c r="%s"><v>%s</v></c>`, ref, num)
				continue
			}
			if c == "" {
				continue
			}
			fmt.Fprintf(&sheet, `<c r="%s" t="inlineStr" s="%d"><is><t xml:space="preserve">%s</t></is></c>`, ref, style, xmlEscape(c))
		}
		sheet.WriteString(`</row>`)
	}
	sheet.WriteString(`</sheetData></worksheet>`)

	files := []struct{ name, body string }{
		{"[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`},
		{"_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
		{"xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Rekap" sheetId="1" r:id="rId1"/></sheets></workbook>`},
		{"xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`},
		{"xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`},
		{"xl/worksheets/sheet1.xml", sheet.String()},
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, f := range files {
		w, err := zw.Create(f.name)
		if err != nil {
			return nil, err
		}
		if _, err := w.Write([]byte(f.body)); err != nil {
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// ---------------------------------------------------------------- PDF

// pdfText mengubah teks UTF-8 ke WinAnsi (font standar PDF) dan meng-escape karakter khusus.
func pdfText(s string) string {
	replacer := strings.NewReplacer("–", "-", "—", "-", "‘", "'", "’", "'", "“", "\"", "”", "\"", "…", "...", "•", "-", "→", "->")
	s = replacer.Replace(s)
	var b strings.Builder
	for _, r := range s {
		switch {
		case r == '(' || r == ')' || r == '\\':
			b.WriteByte('\\')
			b.WriteRune(r)
		case r < 0x20:
			b.WriteByte(' ')
		case r < 0x80:
			b.WriteRune(r)
		case r <= 0xFF:
			fmt.Fprintf(&b, "\\%03o", r)
		default:
			b.WriteByte('?')
		}
	}
	return b.String()
}

// Perkiraan lebar karakter Helvetica (rata-rata) untuk memotong teks yang terlalu panjang.
func fitText(s string, maxWidth, size float64) string {
	limit := int(maxWidth / (size * 0.5))
	if limit < 4 {
		limit = 4
	}
	if utf8.RuneCountInString(s) <= limit {
		return s
	}
	r := []rune(s)
	return string(r[:limit-3]) + "..."
}

func buildPDF(rows [][]string) []byte {
	const (
		pageW, pageH = 842.0, 595.0 // A4 lanskap
		margin       = 40.0
		lineH        = 16.0
		bodySize     = 9.0
	)
	usable := pageW - 2*margin
	if len(rows) == 0 {
		rows = [][]string{{"Laporan SIMPRO"}}
	}

	// Lebar kolom proporsional terhadap isi terpanjang (dibatasi).
	maxCols := 1
	for _, r := range rows[1:] {
		if len(r) > maxCols {
			maxCols = len(r)
		}
	}
	weights := make([]float64, maxCols)
	for _, r := range rows[1:] {
		for j, c := range r {
			w := math.Min(40, math.Max(6, float64(utf8.RuneCountInString(c))))
			if w > weights[j] {
				weights[j] = w
			}
		}
	}
	total := 0.0
	for _, w := range weights {
		if w == 0 {
			w = 6
		}
		total += w
	}
	colX := make([]float64, maxCols)
	colW := make([]float64, maxCols)
	x := margin
	for j := range weights {
		w := weights[j]
		if w == 0 {
			w = 6
		}
		colW[j] = usable * w / total
		colX[j] = x
		x += colW[j]
	}

	var pages []string
	var cur strings.Builder
	y := pageH - margin
	pageNo := 0
	newPage := func() {
		if pageNo > 0 {
			pages = append(pages, cur.String())
			cur.Reset()
		}
		pageNo++
		y = pageH - margin
	}
	text := func(font string, size, x, y float64, s string) {
		fmt.Fprintf(&cur, "BT /%s %.1f Tf %.2f %.2f Td (%s) Tj ET\n", font, size, x, y, pdfText(s))
	}

	newPage()
	title := ""
	if len(rows) > 0 && len(rows[0]) > 0 {
		title = rows[0][0]
	}
	text("F2", 14, margin, y, title)
	y -= 18
	text("F1", 8, margin, y, "Dicetak dari SIMPRO pada "+time.Now().Format("02-01-2006 15:04"))
	y -= 10
	fmt.Fprintf(&cur, "0.80 0.84 0.88 RG 0.8 w %.2f %.2f m %.2f %.2f l S\n", margin, y, pageW-margin, y)
	y -= lineH

	for i, row := range rows[1:] {
		if isBlankRow(row) {
			y -= lineH / 2
			continue
		}
		if y < margin+lineH {
			newPage()
		}
		header := isHeaderRow(i+1, row)
		if header {
			fmt.Fprintf(&cur, "0.89 0.91 0.94 rg %.2f %.2f %.2f %.2f re f 0 g\n", margin, y-4, usable, lineH)
		}
		font := "F1"
		if header {
			font = "F2"
		}
		for j, c := range row {
			if j >= maxCols || strings.TrimSpace(c) == "" {
				continue
			}
			text(font, bodySize, colX[j]+3, y, fitText(c, colW[j]-6, bodySize))
		}
		y -= lineH
	}
	pages = append(pages, cur.String())

	// Susun objek PDF: 1 katalog, 2 pages, 3-4 font, lalu pasangan (page, content) per halaman.
	var objs []string
	objs = append(objs, "<< /Type /Catalog /Pages 2 0 R >>")
	kids := make([]string, len(pages))
	for i := range pages {
		kids[i] = fmt.Sprintf("%d 0 R", 5+2*i)
	}
	objs = append(objs, fmt.Sprintf("<< /Type /Pages /Kids [%s] /Count %d >>", strings.Join(kids, " "), len(pages)))
	objs = append(objs, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
	objs = append(objs, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
	for i, content := range pages {
		footer := fmt.Sprintf("BT /F1 8 Tf %.2f %.2f Td (%s) Tj ET\n", pageW-margin-60, 20.0, pdfText(fmt.Sprintf("Halaman %d dari %d", i+1, len(pages))))
		stream := content + footer
		objs = append(objs, fmt.Sprintf("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.0f %.0f] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>", pageW, pageH, 6+2*i))
		objs = append(objs, fmt.Sprintf("<< /Length %d >>\nstream\n%sendstream", len(stream), stream))
	}

	var buf bytes.Buffer
	buf.WriteString("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")
	offsets := make([]int, len(objs))
	for i, o := range objs {
		offsets[i] = buf.Len()
		fmt.Fprintf(&buf, "%d 0 obj\n%s\nendobj\n", i+1, o)
	}
	xref := buf.Len()
	fmt.Fprintf(&buf, "xref\n0 %d\n0000000000 65535 f \n", len(objs)+1)
	for _, off := range offsets {
		fmt.Fprintf(&buf, "%010d 00000 n \n", off)
	}
	fmt.Fprintf(&buf, "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(objs)+1, xref)
	return buf.Bytes()
}
