package parallel_test

import (
	"slices"
	"sync/atomic"
	"testing"

	"simpro-backend/pkg/parallel"
)

func TestRunInOrderWhenNotConcurrent(t *testing.T) {
	var got []int
	parallel.Run(false, func() { got = append(got, 1) }, func() { got = append(got, 2) }, func() { got = append(got, 3) })
	if !slices.Equal(got, []int{1, 2, 3}) {
		t.Fatalf("urutan = %v", got)
	}
}

func TestRunFinishesEveryJobAndPassesPanicOn(t *testing.T) {
	var done atomic.Int32
	jobs := []func(){func() { panic("rusak") }}
	for range 20 {
		jobs = append(jobs, func() { done.Add(1) })
	}
	defer func() {
		if recover() != "rusak" || done.Load() != 20 {
			t.Fatalf("panic harus sampai ke pemanggil setelah semua selesai, selesai = %d", done.Load())
		}
	}()
	parallel.Run(true, jobs...)
}
