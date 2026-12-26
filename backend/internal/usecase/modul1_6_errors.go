package usecase

import (
	"errors"
	"fmt"
)

// Galat bertipe untuk Modul 1–6 agar handler dapat memilih kode HTTP yang tepat.
// Pesan untuk pengguna dibungkus dengan fmt.Errorf("%w: ...").
var (
	ErrAccessDenied = errors.New("akses ditolak")
	ErrNotFound     = errors.New("data tidak ditemukan")
	ErrInvalidState = errors.New("status data tidak mengizinkan perubahan")
)

func accessDenied(msg string) error { return fmt.Errorf("%w: %s", ErrAccessDenied, msg) }
func notFound(msg string) error     { return fmt.Errorf("%w: %s", ErrNotFound, msg) }
func invalidState(msg string) error { return fmt.Errorf("%w: %s", ErrInvalidState, msg) }
