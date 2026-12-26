package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"simpro-backend/internal/config"
	"simpro-backend/internal/database"
)

// priorityOrder memastikan file skema dasar selalu dieksekusi sebelum tabel modul,
// karena secara alfabetis "20261103_add_*" muncul sebelum "20261103_init_*".
var priorityOrder = map[string]int{
	"20261103_init_simpro_schema.sql":       1,
	"20261104_modul1_laporan_perwalian.sql": 2,
	"20261104_modul2_beasiswa_jam_karya.sql": 3,
	"20261104_add_pelanggaran_module3.sql":  4,
	"20261104_add_ukm_module4.sql":          5,
	"20261103_add_himpunan_module5.sql":     6,
	"20261103_add_sertifikat_module6.sql":   7,
	"20261201_rbac_modul1_6_guardrails.sql": 8,
}

func main() {
	dirFlag := flag.String("dir", "", "Path ke folder supabase/migrations (otomatis dideteksi bila kosong)")
	fileFlag := flag.String("file", "", "Jalankan satu file migrasi tertentu saja (mis. 20261201_rbac_modul1_6_guardrails.sql)")
	forceFlag := flag.Bool("force", false, "Eksekusi ulang meskipun sudah tercatat di simpro_schema_migrations")
	dryRunFlag := flag.Bool("dry-run", false, "Hanya tampilkan urutan file migrasi tanpa mengeksekusi ke database")
	flag.Parse()

	migrationsDir, err := resolveMigrationsDir(*dirFlag)
	if err != nil {
		log.Fatalf("❌ Gagal menemukan folder migrasi: %v", err)
	}

	files, err := collectMigrationFiles(migrationsDir, *fileFlag)
	if err != nil {
		log.Fatalf("❌ Gagal membaca daftar file SQL di %s: %v", migrationsDir, err)
	}
	if len(files) == 0 {
		log.Fatalf("❌ Tidak ada file migrasi .sql yang ditemukan di %s", migrationsDir)
	}

	if *dryRunFlag {
		log.Printf("📋 Urutan eksekusi migrasi (%s):", migrationsDir)
		for i, f := range files {
			log.Printf("  %d. %s", i+1, filepath.Base(f))
		}
		return
	}

	cfg := config.LoadConfig()
	dsn := resolveDatabaseURL(cfg)
	if dsn == "" {
		log.Fatal("❌ DATABASE_URL atau konfigurasi DB_* pada backend/.env belum diisi")
	}

	ctx := context.Background()
	pool, err := database.NewPostgresPool(ctx, dsn)
	if err != nil {
		log.Fatalf("❌ Gagal terhubung ke Supabase PostgreSQL: %v", err)
	}
	defer pool.Close()

	// Buat tabel pelacakan migrasi agar eksekusi ulang aman
	if err := ensureMigrationTable(ctx, pool); err != nil {
		log.Fatalf("❌ Gagal menyiapkan tabel pelacakan migrasi: %v", err)
	}

	for _, filePath := range files {
		name := filepath.Base(filePath)

		if !*forceFlag {
			applied, err := isMigrationApplied(ctx, pool, name)
			if err != nil {
				log.Fatalf("❌ Gagal memeriksa status migrasi %s: %v", name, err)
			}
			if applied {
				log.Printf("⏭️  Lewati %s (sudah pernah dijalankan)", name)
				continue
			}
		}

		sqlBytes, err := os.ReadFile(filePath)
		if err != nil {
			log.Fatalf("❌ Gagal membaca file %s: %v", filePath, err)
		}
		sqlText := strings.TrimSpace(string(sqlBytes))
		if sqlText == "" {
			continue
		}

		log.Printf("🚀 Menjalankan migrasi: %s ...", name)
		execCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
		_, err = pool.Exec(execCtx, sqlText)
		cancel()
		if err != nil {
			log.Fatalf("❌ Gagal mengeksekusi %s: %v\n💡 Tips: Jika file modul lama sudah pernah dijalankan manual lewat Supabase Dashboard, jalankan file baru saja dengan:\n   go run ./cmd/migrate -file 20261201_rbac_modul1_6_guardrails.sql", name, err)
		}

		if err := markMigrationApplied(ctx, pool, name); err != nil {
			log.Fatalf("❌ Migrasi %s berhasil dieksekusi, tetapi gagal mencatat riwayatnya: %v", name, err)
		}
		log.Printf("✅ Selesai: %s", name)
	}

	log.Println("🎉 Seluruh proses migrasi SQL ke Supabase selesai!")
}

func resolveMigrationsDir(customDir string) (string, error) {
	if strings.TrimSpace(customDir) != "" {
		info, err := os.Stat(customDir)
		if err != nil || !info.IsDir() {
			return "", fmt.Errorf("direktori tidak valid: %s", customDir)
		}
		return customDir, nil
	}

	candidates := []string{
		filepath.Join("..", "supabase", "migrations"),
		filepath.Join("supabase", "migrations"),
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && info.IsDir() {
			return c, nil
		}
	}
	return "", fmt.Errorf("folder supabase/migrations tidak ditemukan dari working directory saat ini")
}

func collectMigrationFiles(dir, singleFile string) ([]string, error) {
	if strings.TrimSpace(singleFile) != "" {
		target := filepath.Join(dir, filepath.Base(singleFile))
		if _, err := os.Stat(target); err != nil {
			return nil, fmt.Errorf("file tidak ditemukan: %s", target)
		}
		return []string{target}, nil
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}

	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(strings.ToLower(e.Name()), ".sql") {
			files = append(files, filepath.Join(dir, e.Name()))
		}
	}

	sort.Slice(files, func(i, j int) bool {
		ni := filepath.Base(files[i])
		nj := filepath.Base(files[j])
		pi, oki := priorityOrder[ni]
		pj, okj := priorityOrder[nj]
		if oki && okj {
			return pi < pj
		}
		if oki {
			return true
		}
		if okj {
			return false
		}
		return ni < nj
	})

	return files, nil
}

func resolveDatabaseURL(cfg *config.Config) string {
	if strings.TrimSpace(cfg.DatabaseURL) != "" {
		return cfg.DatabaseURL
	}
	if cfg.DBHost == "" || cfg.DBPassword == "" {
		return ""
	}
	return fmt.Sprintf(
		"postgresql://%s:%s@%s:%s/%s?sslmode=%s",
		cfg.DBUser, cfg.DBPassword, cfg.DBHost, cfg.DBPort, cfg.DBName, cfg.DBSSLMode,
	)
}

func ensureMigrationTable(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS simpro_schema_migrations (
			filename   TEXT PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);
	`)
	return err
}

func isMigrationApplied(ctx context.Context, pool *pgxpool.Pool, filename string) (bool, error) {
	var exists bool
	err := pool.QueryRow(
		ctx,
		`SELECT EXISTS (SELECT 1 FROM simpro_schema_migrations WHERE filename = $1)`,
		filename,
	).Scan(&exists)
	return exists, err
}

func markMigrationApplied(ctx context.Context, pool *pgxpool.Pool, filename string) error {
	_, err := pool.Exec(
		ctx,
		`INSERT INTO simpro_schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO UPDATE SET applied_at = NOW()`,
		filename,
	)
	return err
}
