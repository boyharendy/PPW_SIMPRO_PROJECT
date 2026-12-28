package usecase

import (
	"encoding/base64"
	"fmt"
	"strings"
)

// Lampiran Modul 1-6 masih disimpan sebagai data URL di kolom TEXT. Jenis dan
// ukuran berkas diperiksa di server supaya tidak hanya bergantung pada browser.
const MaxEvidenceBytes = 2 << 20 // 2 MB, sama dengan batas di frontend

var allowedEvidenceTypes = map[string]bool{
	"":                             true, // beberapa browser tidak mengisi jenis berkas
	"application/octet-stream":     true,
	"application/pdf":              true,
	"image/png":                    true,
	"image/jpeg":                   true,
	"application/zip":              true,
	"application/x-zip-compressed": true,
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document": true,
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":       true,
}

// checkEvidence memeriksa lampiran (boleh kosong). Yang diterima hanya data URL
// base64 dengan jenis yang diizinkan dan ukuran paling besar 2 MB, atau tautan
// http(s). Jenis seperti HTML/SVG/JavaScript ditolak agar tidak bisa dibuka
// sebagai halaman di browser pengguna lain.
func checkEvidence(url *string, label string) error {
	if url == nil {
		return nil
	}
	v := strings.TrimSpace(*url)
	if v == "" {
		return nil
	}
	lower := strings.ToLower(v)
	if strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "http://") {
		return nil
	}
	meta, payload, ok := strings.Cut(strings.TrimPrefix(v, "data:"), ",")
	if !strings.HasPrefix(lower, "data:") || !ok || !strings.HasSuffix(strings.ToLower(meta), ";base64") {
		return fmt.Errorf("%s harus berupa berkas yang diunggah", label)
	}
	mime, _, _ := strings.Cut(strings.ToLower(meta), ";")
	if !allowedEvidenceTypes[strings.TrimSpace(mime)] {
		return fmt.Errorf("jenis berkas %s tidak diizinkan; gunakan PDF, JPG, PNG, DOCX, XLSX, atau ZIP", label)
	}
	if base64.StdEncoding.DecodedLen(len(payload)) > MaxEvidenceBytes+2 {
		return fmt.Errorf("ukuran berkas %s melebihi 2 MB", label)
	}
	decoded, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return fmt.Errorf("berkas %s rusak atau tidak dapat dibaca", label)
	}
	if len(decoded) > MaxEvidenceBytes {
		return fmt.Errorf("ukuran berkas %s melebihi 2 MB", label)
	}
	return nil
}
