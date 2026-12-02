package http_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"simpro-backend/internal/config"
	deliveryHttp "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/utils"
)

func setupModul16Router(t *testing.T) (http.Handler, string) {
	t.Helper()
	cfg := &config.Config{
		ServerPort:         "8080",
		ServerEnv:          "test",
		APIPrefix:          "/api/v1",
		FrontendURL:        "http://localhost:3000",
		JWTSecret:          "modul16_test_secret",
		JWTExpirationHours: 24,
		JWTRefreshDays:     7,
	}

	perwalianRepo := repository.NewMemoryPerwalianRepository()
	beasiswaRepo := repository.NewMemoryBeasiswaRepository()
	pelanggaranRepo := repository.NewMemoryPelanggaranRepository()
	ukmRepo := repository.NewMemoryUkmRepository()
	himpunanRepo := repository.NewMemoryHimpunanRepository()
	sertifikatRepo := repository.NewMemorySertifikatRepository()

	r := deliveryHttp.SetupRouter(deliveryHttp.RouterParams{
		Config:             cfg,
		HealthHandler:      handler.NewHealthHandler(cfg),
		PerwalianHandler:   handler.NewPerwalianHandler(usecase.NewPerwalianUsecase(perwalianRepo)),
		BeasiswaHandler:    handler.NewBeasiswaHandler(usecase.NewBeasiswaUsecase(beasiswaRepo)),
		PelanggaranHandler: handler.NewPelanggaranHandler(usecase.NewPelanggaranUsecase(pelanggaranRepo)),
		UkmHandler:         handler.NewUkmHandler(usecase.NewUkmUsecase(ukmRepo)),
		HimpunanHandler:    handler.NewHimpunanHandler(usecase.NewHimpunanUsecase(himpunanRepo)),
		SertifikatHandler:  handler.NewSertifikatHandler(usecase.NewSertifikatUsecase(sertifikatRepo)),
	})

	return r, cfg.JWTSecret
}

func makeRoleToken(t *testing.T, secret string, role model.Role) string {
	t.Helper()
	tokens, err := utils.GenerateTokens(&model.User{
		ID:         "u-test",
		Email:      "test@univ.ac.id",
		Roles:      []model.Role{role},
		ActiveRole: role,
	}, secret, 1, 1)
	if err != nil {
		t.Fatalf("failed generating token: %v", err)
	}
	return tokens.AccessToken
}

func doJSONReq(r http.Handler, method, path, token string, body interface{}) *httptest.ResponseRecorder {
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req, _ := http.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestModul1_PerwalianFlow(t *testing.T) {
	r, secret := setupModul16Router(t)
	ketuaToken := makeRoleToken(t, secret, model.RoleKetuaKelas)
	waliToken := makeRoleToken(t, secret, model.RoleDosenWali)
	mhsToken := makeRoleToken(t, secret, model.RoleMahasiswa)

	// Mahasiswa MUST NOT access or submit Laporan Perwalian
	for _, tc := range []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/v1/perwalian/kelas"},
		{http.MethodPost, "/api/v1/perwalian/kelas"},
		{http.MethodGet, "/api/v1/perwalian/sesi"},
		{http.MethodGet, "/api/v1/perwalian/recap"},
	} {
		if w := doJSONReq(r, tc.method, tc.path, mhsToken, nil); w.Code != http.StatusForbidden {
			t.Fatalf("MAHASISWA on %s %s expected 403, got %d", tc.method, tc.path, w.Code)
		}
	}

	// Ketua Kelas MUST NOT access recap or verify class reports
	if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/recap", ketuaToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("KETUA_KELAS on /perwalian/recap expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", ketuaToken, map[string]string{"catatan": "Self"}); w.Code != http.StatusForbidden {
		t.Fatalf("KETUA_KELAS on verify expected 403, got %d", w.Code)
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/kelas", ketuaToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /perwalian/kelas expected 200, got %d", w.Code)
	}

	w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketuaToken, map[string]interface{}{
		"kelas":            "SI-2024-A",
		"angkatan":         2024,
		"ketua_kelas_nim":  "240201003",
		"ketua_kelas_nama": "Sinta Dewi",
		"dosen_wali_nama":  "Dr. Eng. Hendra Wijaya",
		"kondisi_umum":     "Perkuliahan berjalan baik",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("POST /perwalian/kelas expected 201, got %d: %s", w.Code, w.Body.String())
	}

	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliToken, map[string]string{"catatan": "Diterima"}); w.Code != http.StatusOK {
		t.Fatalf("PATCH verify expected 200, got %d: %s", w.Code, w.Body.String())
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/recap", waliToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /perwalian/recap expected 200, got %d", w.Code)
	}
}

func TestModul2_BeasiswaFlow(t *testing.T) {
	r, secret := setupModul16Router(t)
	mhsToken := makeRoleToken(t, secret, model.RoleMahasiswa)
	verifToken := makeRoleToken(t, secret, model.RoleDosenVerifikator)
	waliToken := makeRoleToken(t, secret, model.RoleDosenWali)
	adminToken := makeRoleToken(t, secret, model.RoleAdminProdi)

	// Mahasiswa MUST NOT verify work logs, add recipients, or access overall recap
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", mhsToken, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
		t.Fatalf("MAHASISWA on verify expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/beasiswa/recap", mhsToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("MAHASISWA on /beasiswa/recap expected 403, got %d", w.Code)
	}
	// Dosen Wali MUST NOT verify jam karya (reserved for Dosen Verifikator / Kaprodi)
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", waliToken, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
		t.Fatalf("DOSEN_WALI on verify jam karya expected 403, got %d", w.Code)
	}
	// Admin Prodi MUST NOT create student work logs
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs", adminToken, map[string]interface{}{"penerima_id": "rec-1", "jumlah_jam": 2}); w.Code != http.StatusForbidden {
		t.Fatalf("ADMIN_PRODI on POST /beasiswa/logs expected 403, got %d", w.Code)
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/beasiswa/recipients", mhsToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /beasiswa/recipients expected 200, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", verifToken, map[string]string{"status": "TERVERIFIKASI", "verifikator_nama": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("POST verify jam karya expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/beasiswa/recap", verifToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /beasiswa/recap expected 200, got %d", w.Code)
	}
}

func TestModul3_PelanggaranGuardrailsAndUUPDP(t *testing.T) {
	r, secret := setupModul16Router(t)
	adminToken := makeRoleToken(t, secret, model.RoleAdminProdi)
	kaprodiToken := makeRoleToken(t, secret, model.RoleKaprodi)
	mhsToken := makeRoleToken(t, secret, model.RoleMahasiswa)

	// FR-12 & NF-03: Admin Prodi MUST get 403 Forbidden across Modul 3
	for _, path := range []string{"/api/v1/pelanggaran", "/api/v1/pelanggaran/sanctions", "/api/v1/pelanggaran/retention-logs"} {
		w := doJSONReq(r, http.MethodGet, path, adminToken, nil)
		if w.Code != http.StatusForbidden {
			t.Fatalf("FR-12 violation: ADMIN_PRODI on %s expected 403, got %d", path, w.Code)
		}
	}

	// Mahasiswa cannot view retention logs (403)
	if w := doJSONReq(r, http.MethodGet, "/api/v1/pelanggaran/retention-logs", mhsToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("Mahasiswa on /retention-logs expected 403, got %d", w.Code)
	}

	// Kaprodi verifies sanction log (vio-1 had 12/20 hours; sanc-1 adds 8 -> 20/20 = SELESAI)
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions/sanc-1/verify", kaprodiToken, map[string]string{
		"status":           "TERVERIFIKASI",
		"verifikator_nama": "Dr. Ahmad Fauzi, M.T.",
	}); w.Code != http.StatusOK {
		t.Fatalf("Verify sanction expected 200, got %d: %s", w.Code, w.Body.String())
	}

	// UU PDP purge
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/retention-purge", kaprodiToken, map[string]string{
		"mahasiswa_nim": "220101088",
		"alasan_status": "LULUS",
	}); w.Code != http.StatusOK {
		t.Fatalf("UU PDP retention purge expected 200, got %d: %s", w.Code, w.Body.String())
	}
}

func TestModul4_UkmFlow(t *testing.T) {
	r, secret := setupModul16Router(t)
	adminToken := makeRoleToken(t, secret, model.RoleAdminProdi)
	pembinaToken := makeRoleToken(t, secret, model.RoleDosenPembina)

	if w := doJSONReq(r, http.MethodGet, "/api/v1/ukm/directories", adminToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /ukm/directories expected 200, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships/mem-1/verify", pembinaToken, map[string]string{"status": "TERVERIFIKASI", "diverifikasi_oleh": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("Verify UKM membership expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/ukm/recap", adminToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /ukm/recap expected 200, got %d", w.Code)
	}
}

func TestModul5_HimpunanKaprodiMergedApproval(t *testing.T) {
	r, secret := setupModul16Router(t)
	pengurusToken := makeRoleToken(t, secret, model.RolePengurusHimpunan)
	pembinaUkmToken := makeRoleToken(t, secret, model.RoleDosenPembina)
	kaprodiToken := makeRoleToken(t, secret, model.RoleKaprodi)

	// Dosen Pembina UKM cannot approve Himpunan proposals/LPJs (only KAPRODI)
	if w := doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals/prop-1/verify", pembinaUkmToken, map[string]string{"action": "APPROVE"}); w.Code != http.StatusForbidden {
		t.Fatalf("DOSEN_PEMBINA on himpunan verify expected 403, got %d", w.Code)
	}

	// Pengurus Himpunan cannot self-approve
	if w := doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals/prop-1/verify", pengurusToken, map[string]string{"action": "APPROVE"}); w.Code != http.StatusForbidden {
		t.Fatalf("PENGURUS_HIMPUNAN on verify expected 403, got %d", w.Code)
	}

	// Kaprodi approves proposal directly to DISETUJUI
	w := doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals/prop-1/verify", kaprodiToken, map[string]string{
		"action":       "APPROVE",
		"catatan":      "Disetujui langsung oleh Kaprodi",
		"kaprodi_nama": "Dr. Ahmad Fauzi, M.T.",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("Kaprodi verify proposal expected 200, got %d: %s", w.Code, w.Body.String())
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/himpunan/analysis", kaprodiToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /himpunan/analysis expected 200, got %d", w.Code)
	}
}

func TestModul6_SertifikatFlow(t *testing.T) {
	r, secret := setupModul16Router(t)
	mhsToken := makeRoleToken(t, secret, model.RoleMahasiswa)
	verifToken := makeRoleToken(t, secret, model.RoleDosenVerifikator)

	if w := doJSONReq(r, http.MethodGet, "/api/v1/sertifikat", mhsToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /sertifikat expected 200, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/sertifikat/cert-1/verify", verifToken, map[string]string{
		"status":           "TERVERIFIKASI",
		"verifikator_nama": "Dr. Eng. Hendra Wijaya, M.Sc.",
	}); w.Code != http.StatusOK {
		t.Fatalf("POST verify sertifikat expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/sertifikat/recap", verifToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /sertifikat/recap expected 200, got %d", w.Code)
	}
}
