package config

import (
	"strings"
	"testing"
)

func TestSecureModes(t *testing.T) {
	for _, mode := range []string{"production", "staging", "unknown"} {
		if (&Config{ServerEnv: mode}).Validate() == nil {
			t.Fatalf("incomplete %s configuration accepted", mode)
		}
	}
	c := Config{ServerEnv: "test"}
	if err := c.Validate(); err != nil || c.PermitSecret == c.JWTSecret || c.PermitSecret == c.TicketPepper {
		t.Fatal("local ephemeral keys")
	}
	c = Config{ServerEnv: "production", SupabaseURL: "https://campus.example.test", SupabaseAnonKey: "public", SupabaseServiceKey: "private", RedisURL: "rediss://quota", DatabaseURL: "postgres://simpro_runtime@db/app", PermitSecret: strings.Repeat("p", 32), TicketPepper: strings.Repeat("t", 32)}
	if err := c.Validate(); err != nil {
		t.Fatal(err)
	}
	c.TicketPepper = c.PermitSecret
	if c.Validate() == nil {
		t.Fatal("shared keys accepted")
	}
}

func TestHTTPSModeNeedsNoDirectDatabase(t *testing.T) {
	c := Config{ServerEnv: "staging", SupabaseURL: "https://campus.example.test", SupabaseAnonKey: "public", SupabaseServiceKey: "private", PermitSecret: strings.Repeat("p", 32), TicketPepper: strings.Repeat("t", 32)}
	if err := c.Validate(); err != nil || c.DBMode != "auto" {
		t.Fatalf("HTTPS-only staging rejected: %v", err)
	}
	c.DBMode = "direct"
	if c.Validate() == nil {
		t.Fatal("direct mode without DATABASE_URL accepted")
	}
	c.DBMode = "postgres"
	if c.Validate() == nil {
		t.Fatal("unknown database mode accepted")
	}
}

func TestTrustedProxiesMustBeValid(t *testing.T) {
	c := Config{ServerEnv: "test", TrustedProxies: []string{"10.0.0.0/8", "127.0.0.1"}}
	if err := c.Validate(); err != nil {
		t.Fatalf("valid proxies rejected: %v", err)
	}
	c.TrustedProxies = []string{"render-proxy"}
	if c.Validate() == nil {
		t.Fatal("invalid proxy accepted")
	}
	if got := splitList(" 10.0.0.1 , ,192.168.0.0/16"); len(got) != 2 || got[0] != "10.0.0.1" {
		t.Fatalf("unexpected split: %v", got)
	}
}

func TestLocalSupabaseStaysOnThisMachine(t *testing.T) {
	base := Config{ServerEnv: "development", LocalStore: "supabase", SupabaseURL: "https://campus.example.test", SupabaseAnonKey: "public", SupabaseServiceKey: "private", PermitSecret: strings.Repeat("p", 32), TicketPepper: strings.Repeat("t", 32)}
	c := base
	if err := c.Validate(); err != nil || !c.LocalSupabase() || c.ServerHost != "127.0.0.1" || c.JWTSecret == "" {
		t.Fatalf("mode demo lokal: %v %q", err, c.ServerHost)
	}
	c = base
	c.ServerHost = "0.0.0.0"
	if c.Validate() == nil {
		t.Fatal("alamat jaringan diterima tanpa login")
	}
	c = base
	c.SupabaseServiceKey = ""
	if c.Validate() == nil {
		t.Fatal("kunci Supabase kosong diterima")
	}
	c = base
	c.ServerEnv = "production"
	if err := c.Validate(); err != nil || c.LocalSupabase() {
		t.Fatal("produksi tidak boleh memakai mode tanpa login")
	}
	c = Config{ServerEnv: "development", LocalStore: "lain"}
	if c.Validate() == nil {
		t.Fatal("penyimpanan tidak dikenal diterima")
	}
}
