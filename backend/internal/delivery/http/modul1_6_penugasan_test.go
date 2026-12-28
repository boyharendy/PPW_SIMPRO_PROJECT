package http_test

import (
	"net/http"
	"strings"
	"testing"

	"simpro-backend/internal/config"
	deliveryHttp "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

const (
	personaKaprodi = "a0000000-0000-0000-0000-000000000001" // Kaprodi & Dosen, tanpa peran dosen khusus
	personaHendra  = "a0000000-0000-0000-0000-000000000004" // Dosen Wali, Verifikator, Pembina
	personaRina    = "a0000000-0000-0000-0000-000000000006" // Dosen Verifikator saja
)

// Router modul 1-6 dengan direktori peran dari akun persona mode memori.
func setupPenugasanRouter(t *testing.T) (http.Handler, string) {
	t.Helper()
	cfg := &config.Config{ServerPort: "8080", ServerEnv: "test", APIPrefix: "/api/v1", FrontendURL: "http://localhost:3000",
		JWTSecret: "penugasan_test_secret", JWTExpirationHours: 24, JWTRefreshDays: 7}
	dosen := repository.NewUserRepositoryRoleDirectory(repository.NewMemoryUserRepository())
	r := deliveryHttp.SetupRouter(deliveryHttp.RouterParams{
		Config:             cfg,
		AuthHandler:        handler.NewAuthHandler(tokenAuth{secret: cfg.JWTSecret}),
		HealthHandler:      handler.NewHealthHandler(cfg),
		PerwalianHandler:   handler.NewPerwalianHandler(usecase.NewPerwalianUsecase(repository.NewMemoryPerwalianRepository(), usecase.AccountSources{Dosen: dosen})),
		BeasiswaHandler:    handler.NewBeasiswaHandler(usecase.NewBeasiswaUsecase(repository.NewMemoryBeasiswaRepository(), usecase.AccountSources{Dosen: dosen})),
		PelanggaranHandler: handler.NewPelanggaranHandler(usecase.NewPelanggaranUsecase(repository.NewMemoryPelanggaranRepository(), usecase.AccountSources{Dosen: dosen})),
		UkmHandler:         handler.NewUkmHandler(usecase.NewUkmUsecase(repository.NewMemoryUkmRepository(), usecase.AccountSources{Dosen: dosen})),
		StudentDirectory:   repository.NewMemoryStudentDirectory(map[string]string{"u-pelanggar": violatorNIM}),
	})
	return r, cfg.JWTSecret
}

func optionIDs(t *testing.T, r http.Handler, token, path string) map[string]bool {
	t.Helper()
	w := doJSONReq(r, http.MethodGet, path, token, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("GET %s expected 200, got %d: %s", path, w.Code, w.Body.String())
	}
	var items []struct {
		ID   string `json:"id"`
		Nama string `json:"nama"`
	}
	decodeData(t, w, &items)
	ids := map[string]bool{}
	for _, it := range items {
		if it.Nama == "" {
			t.Fatalf("GET %s: pilihan dosen tanpa nama: %+v", path, it)
		}
		ids[it.ID] = true
	}
	return ids
}

// Pilihan dosen di setiap modul hanya berisi akun yang memegang perannya.
func TestModul16_PilihanDosenHanyaPemegangPeran(t *testing.T) {
	r, secret := setupPenugasanRouter(t)
	kaprodi := makeUserToken(t, secret, personaKaprodi, model.RoleKaprodi)
	admin := makeRoleToken(t, secret, model.RoleAdminProdi)
	dosen := makeUserToken(t, secret, personaKaprodi, model.RoleDosen)

	cases := []struct {
		token, path string
		want        []string
		notWant     []string
	}{
		{kaprodi, "/api/v1/perwalian/dosen-wali", []string{personaHendra}, []string{personaRina, personaKaprodi}},
		{admin, "/api/v1/beasiswa/verifikator", []string{personaHendra, personaRina}, []string{personaKaprodi}},
		{admin, "/api/v1/ukm/pembina", []string{personaHendra}, []string{personaRina, personaKaprodi}},
		{dosen, "/api/v1/pelanggaran/dosen?peran=DOSEN_VERIFIKATOR", []string{personaHendra, personaRina}, []string{personaKaprodi}},
		{dosen, "/api/v1/pelanggaran/dosen?peran=DOSEN_WALI", []string{personaHendra}, []string{personaRina, personaKaprodi}},
	}
	for _, tc := range cases {
		ids := optionIDs(t, r, tc.token, tc.path)
		for _, id := range tc.want {
			if !ids[id] {
				t.Fatalf("%s harus memuat %s, got %v", tc.path, id, ids)
			}
		}
		for _, id := range tc.notWant {
			if ids[id] {
				t.Fatalf("%s tidak boleh memuat %s (tanpa peran), got %v", tc.path, id, ids)
			}
		}
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/pelanggaran/dosen?peran=DOSEN", dosen, nil); w.Code != http.StatusBadRequest {
		t.Fatalf("peran tidak valid expected 400, got %d", w.Code)
	}
	mahasiswa := makeRoleToken(t, secret, model.RoleMahasiswa)
	for _, path := range []string{"/api/v1/perwalian/dosen-wali", "/api/v1/beasiswa/verifikator", "/api/v1/ukm/pembina", "/api/v1/pelanggaran/dosen?peran=DOSEN_WALI"} {
		if w := doJSONReq(r, http.MethodGet, path, mahasiswa, nil); w.Code != http.StatusForbidden {
			t.Fatalf("mahasiswa GET %s expected 403, got %d", path, w.Code)
		}
	}
}

// Penunjukan dosen tanpa peran ditolak dengan pesan jelas, dan Kaprodi bisa
// mengganti penanggung jawab kasus pelanggaran.
func TestModul16_PenugasanDosenKasusPelanggaran(t *testing.T) {
	r, secret := setupPenugasanRouter(t)
	kaprodi := makeUserToken(t, secret, personaKaprodi, model.RoleKaprodi)
	pencatat := makeUserToken(t, secret, personaKaprodi, model.RoleDosen)
	hendraVerifikator := makeUserToken(t, secret, personaHendra, model.RoleDosenVerifikator)
	rinaVerifikator := makeUserToken(t, secret, personaRina, model.RoleDosenVerifikator)

	// Dosen wali tanpa peran DOSEN_WALI ditolak saat kasus dicatat.
	w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran", pencatat, map[string]interface{}{
		"mahasiswa_nim": "220101099", "mahasiswa_nama": "Uji", "judul_kasus": "Uji", "dasar_keputusan": "SK", "total_jam_sanksi": 4,
		"dosen_verifikator_id": personaRina, "dosen_wali_id": personaRina,
	})
	if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "belum punya peran Dosen Wali") {
		t.Fatalf("dosen wali tanpa peran expected 400 dengan pesan jelas, got %d: %s", w.Code, w.Body.String())
	}

	// Hanya Kaprodi yang boleh mengganti penugasan.
	body := map[string]interface{}{"dosen_verifikator_id": personaRina, "dosen_wali_id": ""}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/pelanggaran/vio-1/penugasan", pencatat, body); w.Code != http.StatusForbidden {
		t.Fatalf("dosen mengganti penugasan expected 403, got %d: %s", w.Code, w.Body.String())
	}
	tanpaPeran := map[string]interface{}{"dosen_verifikator_id": personaKaprodi}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/pelanggaran/vio-1/penugasan", kaprodi, tanpaPeran); w.Code != http.StatusBadRequest ||
		!strings.Contains(w.Body.String(), "belum punya peran Dosen Verifikator") {
		t.Fatalf("verifikator tanpa peran expected 400 dengan pesan jelas, got %d: %s", w.Code, w.Body.String())
	}
	w = doJSONReq(r, http.MethodPatch, "/api/v1/pelanggaran/vio-1/penugasan", kaprodi, body)
	if w.Code != http.StatusOK {
		t.Fatalf("kaprodi mengganti penugasan expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var updated model.StudentViolation
	decodeData(t, w, &updated)
	if updated.DosenVerifikatorID == nil || *updated.DosenVerifikatorID != personaRina || updated.DosenVerifikatorNama != "Dr. Rina Fitriani, M.Kom." {
		t.Fatalf("verifikator baru harus Rina dengan nama profil, got %v / %q", updated.DosenVerifikatorID, updated.DosenVerifikatorNama)
	}
	if updated.DosenWaliID != nil {
		t.Fatalf("dosen wali harus dikosongkan, got %v", *updated.DosenWaliID)
	}

	// Akses kasus mengikuti penugasan baru.
	verify := map[string]string{"status": "TERVERIFIKASI"}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions/sanc-1/verify", hendraVerifikator, verify); w.Code != http.StatusForbidden {
		t.Fatalf("verifikator lama expected 403, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions/sanc-1/verify", rinaVerifikator, verify); w.Code != http.StatusOK {
		t.Fatalf("verifikator baru expected 200, got %d: %s", w.Code, w.Body.String())
	}
}
