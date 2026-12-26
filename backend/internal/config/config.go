package config

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	// DBMode: auto (PostgreSQL langsung bila terjangkau, selain itu HTTPS), direct, atau https.
	DBMode             string
	RedisURL           string
	PermitSecret       string
	TicketPepper       string
	ServerHost         string
	ServerPort         string
	ServerEnv          string
	LocalStore         string
	APIPrefix          string
	FrontendURL        string
	JWTSecret          string
	JWTExpirationHours int
	JWTRefreshDays     int
	DatabaseURL        string
	DBHost             string
	DBPort             string
	DBUser             string
	DBPassword         string
	DBName             string
	DBSSLMode          string
	SupabaseURL        string
	SupabaseAnonKey    string
	SupabaseServiceKey string
	// SMTP dipakai mengirim kode dan pemberitahuan ke Gmail pengguna; kosong berarti belum aktif.
	SMTPAddress  string
	SMTPUser     string
	SMTPPassword string
	// TrustedProxies: IP/CIDR proxy yang boleh menentukan IP klien lewat X-Forwarded-For.
	// Kosong berarti header itu diabaikan dan IP koneksi langsung yang dipakai.
	TrustedProxies []string
}

func LoadConfig() *Config {
	// Muat konfigurasi server privat dari backend/.env
	_ = godotenv.Load(".env")
	_ = godotenv.Load("backend/.env")

	port := getEnv("SERVER_PORT", "8080")
	env := getEnv("SERVER_ENV", "production")
	prefix := getEnv("API_PREFIX", "/api/v1")
	frontendURL := getEnv("FRONTEND_URL", "http://localhost:3000")
	jwtSecret := getEnv("JWT_SECRET", "")

	jwtExpHours, _ := strconv.Atoi(getEnv("JWT_EXPIRATION_HOURS", "24"))
	if jwtExpHours <= 0 {
		jwtExpHours = 24
	}

	jwtRefreshDays, _ := strconv.Atoi(getEnv("JWT_REFRESH_EXPIRATION_DAYS", "7"))
	if jwtRefreshDays <= 0 {
		jwtRefreshDays = 7
	}

	dbURL := getEnv("DATABASE_URL", "")
	dbHost := getEnv("DB_HOST", "localhost")
	dbPort := getEnv("DB_PORT", "5432")
	dbUser := getEnv("DB_USER", "postgres")
	dbPass := getEnv("DB_PASSWORD", "")
	dbName := getEnv("DB_NAME", "postgres")
	dbSSL := getEnv("DB_SSLMODE", "require")

	supabaseURL := getEnv("SUPABASE_URL", "")
	supabaseAnonKey := getEnv("SUPABASE_ANON_KEY", "")
	supabaseServiceKey := getEnv("SUPABASE_SERVICE_ROLE_KEY", "")

	return &Config{
		DBMode:     strings.ToLower(getEnv("SIMPRO_DB_MODE", "auto")),
		LocalStore: strings.ToLower(strings.TrimSpace(os.Getenv("SIMPRO_LOCAL_STORE"))),
		ServerHost: os.Getenv("SERVER_HOST"),
		ServerPort: port,
		RedisURL:   os.Getenv("REDIS_URL"), PermitSecret: os.Getenv("PERMIT_SECRET"),
		TicketPepper:       os.Getenv("TICKET_PEPPER"),
		ServerEnv:          env,
		APIPrefix:          prefix,
		FrontendURL:        frontendURL,
		JWTSecret:          jwtSecret,
		JWTExpirationHours: jwtExpHours,
		JWTRefreshDays:     jwtRefreshDays,
		DatabaseURL:        dbURL,
		DBHost:             dbHost,
		DBPort:             dbPort,
		DBUser:             dbUser,
		DBPassword:         dbPass,
		DBName:             dbName,
		DBSSLMode:          dbSSL,
		SupabaseURL:        supabaseURL,
		SupabaseAnonKey:    supabaseAnonKey,
		SupabaseServiceKey: supabaseServiceKey,
		SMTPAddress:        getEnv("SMTP_ADDRESS", "smtp.gmail.com:587"),
		SMTPUser:           strings.TrimSpace(os.Getenv("SMTP_USER")),
		SMTPPassword:       os.Getenv("SMTP_PASSWORD"),
		TrustedProxies:     splitList(os.Getenv("TRUSTED_PROXIES")),
	}
}

func getEnv(key, fallback string) string {
	if val, ok := os.LookupEnv(key); ok {
		return val
	}
	return fallback
}

func splitList(raw string) []string {
	var out []string
	for _, item := range strings.Split(raw, ",") {
		if item = strings.TrimSpace(item); item != "" {
			out = append(out, item)
		}
	}
	return out
}

func validProxies(proxies []string) error {
	for _, p := range proxies {
		if net.ParseIP(p) != nil {
			continue
		}
		if _, _, err := net.ParseCIDR(p); err != nil {
			return fmt.Errorf("TRUSTED_PROXIES berisi alamat tidak valid: %q", p)
		}
	}
	return nil
}

func (c *Config) Local() bool { return c.ServerEnv == "development" || c.ServerEnv == "test" }

// LocalSupabase berarti mode pengembangan yang menyimpan data ke Supabase bersama.
// Mode ini hanya melayani komputer yang menjalankannya.
func (c *Config) LocalSupabase() bool {
	return c.ServerEnv == "development" && c.LocalStore == "supabase"
}

// keepLocal memastikan backend mode LocalSupabase hanya mendengarkan alamat loopback.
func (c *Config) keepLocal() error {
	if c.ServerHost == "" {
		c.ServerHost = "127.0.0.1"
	}
	if ip := net.ParseIP(c.ServerHost); c.ServerHost != "localhost" && (ip == nil || !ip.IsLoopback()) {
		return errors.New("SIMPRO_LOCAL_STORE=supabase tidak memakai login, jadi SERVER_HOST harus 127.0.0.1")
	}
	if c.JWTSecret == "" {
		var key [32]byte
		if _, err := rand.Read(key[:]); err != nil {
			return err
		}
		c.JWTSecret = hex.EncodeToString(key[:])
	}
	return nil
}

func (c *Config) Validate() error {
	if err := validProxies(c.TrustedProxies); err != nil {
		return err
	}
	if c.LocalStore != "" && c.LocalStore != "memory" && c.LocalStore != "supabase" {
		return errors.New("SIMPRO_LOCAL_STORE harus memory atau supabase")
	}
	if c.LocalSupabase() {
		if err := c.keepLocal(); err != nil {
			return err
		}
	} else if c.Local() {
		for _, value := range []*string{&c.JWTSecret, &c.PermitSecret, &c.TicketPepper} {
			if *value == "" {
				var key [32]byte
				if _, err := rand.Read(key[:]); err != nil {
					return err
				}
				*value = hex.EncodeToString(key[:])
			}
		}
		return nil
	}
	if !c.LocalSupabase() && c.ServerEnv != "production" && c.ServerEnv != "staging" {
		return errors.New("SERVER_ENV tidak dikenal")
	}
	if c.DBMode == "" {
		c.DBMode = "auto"
	}
	if c.DBMode != "auto" && c.DBMode != "direct" && c.DBMode != "https" {
		return errors.New("SIMPRO_DB_MODE harus auto, direct, atau https")
	}
	// DATABASE_URL dan REDIS_URL opsional: tanpa keduanya backend memakai REST API
	// Supabase (HTTPS) dan kuota anonim di memori proses.
	u, err := url.Parse(c.SupabaseURL)
	if err != nil || u.Scheme != "https" || u.Host == "" || c.SupabaseAnonKey == "" || c.SupabaseServiceKey == "" ||
		c.DBMode == "direct" && c.DatabaseURL == "" {
		return errors.New("konfigurasi Supabase Auth, Storage dan database wajib diisi")
	}
	if c.SupabaseAnonKey == c.SupabaseServiceKey || strings.Contains(c.SupabaseServiceKey, "your-service-role") || strings.Contains(c.DatabaseURL, "[YOUR-PASSWORD]") {
		return errors.New("isi kredensial layanan yang sebenarnya")
	}
	if len(c.PermitSecret) < 32 || len(c.TicketPepper) < 32 || c.PermitSecret == c.TicketPepper || strings.Contains(c.PermitSecret, "change-me") || strings.Contains(c.TicketPepper, "change-me") {
		return errors.New("PERMIT_SECRET dan TICKET_PEPPER wajib berupa dua kunci acak terpisah minimal 32 byte")
	}
	return nil
}
