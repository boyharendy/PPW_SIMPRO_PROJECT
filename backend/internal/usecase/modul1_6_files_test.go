package usecase

import (
	"encoding/base64"
	"strings"
	"testing"
)

func TestCheckEvidence(t *testing.T) {
	str := func(s string) *string { return &s }
	big := "data:application/pdf;base64," + base64.StdEncoding.EncodeToString(make([]byte, MaxEvidenceBytes+1))
	ok := "data:application/pdf;base64," + base64.StdEncoding.EncodeToString(make([]byte, MaxEvidenceBytes))
	for name, tc := range map[string]struct {
		url  *string
		want string // kosong = diterima
	}{
		"kosong":          {nil, ""},
		"spasi":           {str("  "), ""},
		"pdf 2 MB":        {str(ok), ""},
		"jpg":             {str("data:image/jpeg;base64,/9j/"), ""},
		"tanpa jenis":     {str("data:;base64,UEs="), ""},
		"tautan https":    {str("https://contoh.ac.id/bukti.pdf"), ""},
		"lebih dari 2 MB": {str(big), "melebihi 2 MB"},
		"html":            {str("data:text/html;base64,PGgxPg=="), "tidak diizinkan"},
		"svg":             {str("data:image/svg+xml;base64,PHN2Zz4="), "tidak diizinkan"},
		"javascript":      {str("javascript:alert(1)"), "harus berupa berkas"},
		"bukan base64":    {str("data:application/pdf,abc"), "harus berupa berkas"},
		"base64 rusak":    {str("data:application/pdf;base64,@@@@"), "rusak"},
		"jalur lokal":     {str("C:/bukti.pdf"), "harus berupa berkas"},
	} {
		err := checkEvidence(tc.url, "bukti")
		if tc.want == "" && err != nil {
			t.Fatalf("%s: expected accepted, got %v", name, err)
		}
		if tc.want != "" && (err == nil || !strings.Contains(err.Error(), tc.want)) {
			t.Fatalf("%s: expected error containing %q, got %v", name, tc.want, err)
		}
	}
}
