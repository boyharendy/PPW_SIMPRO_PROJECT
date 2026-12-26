package repository

import (
	"fmt"
	"strings"

	"simpro-backend/internal/database"
)

// relationChunk membatasi jumlah ID per permintaan agar alamat REST tidak terlalu panjang.
const relationChunk = 100

// loadRelated mengambil baris anak untuk banyak induk sekaligus, supaya daftar tidak
// menjalankan satu permintaan untuk setiap baris.
func loadRelated[T any](client database.Store, table, key, order string, ids []string) ([]*T, error) {
	var all []*T
	for start := 0; start < len(ids); start += relationChunk {
		end := min(start+relationChunk, len(ids))
		params := map[string]string{key: "in.(" + strings.Join(ids[start:end], ",") + ")"}
		if order != "" {
			params["order"] = order
		}
		var rows []*T
		if err := client.Select(table, params, &rows); err != nil {
			return nil, fmt.Errorf("gagal query %s: %w", table, err)
		}
		all = append(all, rows...)
	}
	return all, nil
}
