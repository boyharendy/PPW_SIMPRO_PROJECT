package middleware

import (
	"strings"
	"testing"
	"time"
)

func TestRateLimiterBlocksAfterLimitAndResets(t *testing.T) {
	now := time.Date(2026, 12, 21, 8, 0, 0, 0, time.UTC)
	l := newRateLimiter(3, time.Minute, func() time.Time { return now })

	for i := 0; i < 3; i++ {
		if !l.allow("10.0.0.1") {
			t.Fatalf("permintaan ke-%d seharusnya diizinkan", i+1)
		}
	}
	if l.allow("10.0.0.1") {
		t.Fatal("permintaan di atas batas seharusnya ditolak")
	}
	if !l.allow("10.0.0.2") {
		t.Fatal("klien lain tidak boleh ikut terblokir")
	}

	now = now.Add(time.Minute)
	if !l.allow("10.0.0.1") {
		t.Fatal("kuota seharusnya pulih setelah jendela berakhir")
	}
}

func TestRateLimiterNeverKeepsRawIP(t *testing.T) {
	l := newRateLimiter(5, time.Minute, time.Now)
	l.allow("192.168.10.77")
	for k := range l.clients {
		if strings.Contains(k, "192.168.10.77") {
			t.Fatal("alamat IP tidak boleh disimpan apa adanya")
		}
	}
}
