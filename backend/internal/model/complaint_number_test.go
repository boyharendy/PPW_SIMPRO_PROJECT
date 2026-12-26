package model

import (
	"regexp"
	"testing"
	"time"
)

func TestComplaintNumberIsShortAndDated(t *testing.T) {
	day := time.Date(2026, 12, 26, 9, 0, 0, 0, time.UTC)
	first, second := NewComplaintNumber(day), NewComplaintNumber(day)
	if !regexp.MustCompile(`^LAP-20261226-[0-9A-F]{6}$`).MatchString(first) {
		t.Fatalf("format nomor tidak sesuai: %s", first)
	}
	if first == second {
		t.Fatalf("dua laporan mendapat nomor yang sama: %s", first)
	}
}
