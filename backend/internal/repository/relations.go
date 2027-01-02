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
	if len(ids) == 0 {
		return nil, nil
	}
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

// insertBatch menyisipkan banyak baris sekaligus (maksimal relationChunk per panggilan)
// agar penyimpanan anak tidak memicu N roundtrip HTTP berurutan ke Supabase.
func insertBatch[T any](client database.Store, table string, rows []T) error {
	for start := 0; start < len(rows); start += relationChunk {
		end := min(start+relationChunk, len(rows))
		if err := client.Insert(table, rows[start:end], nil); err != nil {
			return err
		}
	}
	return nil
}

// deleteByIDs menghapus sekumpulan baris berdasarkan daftar ID dalam satu panggilan per chunk.
func deleteByIDs(client database.Store, table string, ids []string) error {
	for start := 0; start < len(ids); start += relationChunk {
		end := min(start+relationChunk, len(ids))
		if err := client.Delete(table, map[string]string{
			"id": "in.(" + strings.Join(ids[start:end], ",") + ")",
		}); err != nil {
			return err
		}
	}
	return nil
}
