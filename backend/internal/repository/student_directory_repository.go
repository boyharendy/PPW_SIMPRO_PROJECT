package repository

import (
	"fmt"
	"strings"
	"sync"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
)

// StudentDirectory memetakan akun yang login ke NIM (kolom profiles.nomor_induk).
// Dipakai untuk membatasi mahasiswa agar hanya melihat dan mengubah datanya sendiri.
type StudentDirectory interface {
	FindNomorIndukByUserID(userID string) (string, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseStudentDirectory struct {
	client *database.SupabaseClient
}

func NewSupabaseStudentDirectory(client *database.SupabaseClient) StudentDirectory {
	return &supabaseStudentDirectory{client: client}
}

func (d *supabaseStudentDirectory) FindNomorIndukByUserID(userID string) (string, error) {
	// profiles.id bertipe UUID; ID lain pasti tidak terdaftar sehingga tidak perlu query.
	if _, err := uuid.Parse(strings.TrimSpace(userID)); err != nil {
		return "", nil
	}
	var rows []struct {
		NomorInduk *string `json:"nomor_induk"`
	}
	params := map[string]string{
		"select": "nomor_induk",
		"id":     fmt.Sprintf("eq.%s", userID),
		"limit":  "1",
	}
	if err := d.client.Select("profiles", params, &rows); err != nil {
		return "", fmt.Errorf("gagal membaca NIM pengguna: %w", err)
	}
	if len(rows) == 0 || rows[0].NomorInduk == nil {
		return "", nil
	}
	return strings.TrimSpace(*rows[0].NomorInduk), nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memoryStudentDirectory struct {
	mu   sync.RWMutex
	nims map[string]string
}

// NewMemoryStudentDirectory membuat direktori in-memory dari pasangan userID -> NIM.
func NewMemoryStudentDirectory(seed map[string]string) StudentDirectory {
	nims := make(map[string]string, len(seed))
	for id, nim := range seed {
		nims[id] = nim
	}
	return &memoryStudentDirectory{nims: nims}
}

func (d *memoryStudentDirectory) FindNomorIndukByUserID(userID string) (string, error) {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return d.nims[userID], nil
}
