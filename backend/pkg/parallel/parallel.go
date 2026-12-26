// Package parallel menjalankan beberapa pembacaan data sekaligus.
package parallel

import "sync"

// maxJobs membatasi pekerjaan yang berjalan bersamaan supaya database tidak dibanjiri permintaan.
const maxJobs = 8

// Run menjalankan semua pekerjaan dan menunggu sampai selesai. Bila concurrent false,
// pekerjaan dijalankan berurutan: satu transaksi PostgreSQL tidak boleh dipakai bersamaan.
func Run(concurrent bool, jobs ...func()) {
	if !concurrent || len(jobs) < 2 {
		for _, job := range jobs {
			job()
		}
		return
	}
	var (
		wg     sync.WaitGroup
		once   sync.Once
		failed any
	)
	slots := make(chan struct{}, maxJobs)
	for _, job := range jobs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			slots <- struct{}{}
			defer func() { <-slots }()
			defer func() {
				if p := recover(); p != nil {
					once.Do(func() { failed = p })
				}
			}()
			job()
		}()
	}
	wg.Wait()
	// Panic di goroutine akan mematikan server, jadi diteruskan ke pemanggil yang dijaga middleware.
	if failed != nil {
		panic(failed)
	}
}
