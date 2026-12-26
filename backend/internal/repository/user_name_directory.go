package repository

import (
	"fmt"
	"strings"

	"github.com/google/uuid"
)

// UserNameDirectory membaca nama lengkap akun yang login (profiles.nama_lengkap)
// untuk jejak audit: siapa yang memverifikasi atau mengesahkan. Nama tidak
// diambil dari isian form agar tidak bisa dipalsukan.
type UserNameDirectory interface {
	FindNamaByUserID(userID string) (string, error)
}

func (d *supabaseStudentDirectory) FindNamaByUserID(userID string) (string, error) {
	if _, err := uuid.Parse(strings.TrimSpace(userID)); err != nil {
		return "", nil
	}
	var rows []struct {
		NamaLengkap *string `json:"nama_lengkap"`
	}
	params := map[string]string{
		"select": "nama_lengkap",
		"id":     fmt.Sprintf("eq.%s", userID),
		"limit":  "1",
	}
	if err := d.client.Select("profiles", params, &rows); err != nil {
		return "", fmt.Errorf("gagal membaca nama pengguna: %w", err)
	}
	if len(rows) == 0 || rows[0].NamaLengkap == nil {
		return "", nil
	}
	return strings.TrimSpace(*rows[0].NamaLengkap), nil
}

// Mode memori tidak menyimpan nama; handler memakai email akun sebagai gantinya.
func (d *memoryStudentDirectory) FindNamaByUserID(string) (string, error) {
	return "", nil
}
