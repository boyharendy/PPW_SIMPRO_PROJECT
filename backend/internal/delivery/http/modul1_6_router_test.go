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
		AuthHandler:        handler.NewAuthHandler(tokenAuth{secret: cfg.JWTSecret}),
		HealthHandler:      handler.NewHealthHandler(cfg),
		PerwalianHandler:   handler.NewPerwalianHandler(usecase.NewPerwalianUsecase(perwalianRepo)),
		BeasiswaHandler:    handler.NewBeasiswaHandler(usecase.NewBeasiswaUsecase(beasiswaRepo)),
		PelanggaranHandler: handler.NewPelanggaranHandler(usecase.NewPelanggaranUsecase(pelanggaranRepo)),
		UkmHandler:         handler.NewUkmHandler(usecase.NewUkmUsecase(ukmRepo)),
		HimpunanHandler:    handler.NewHimpunanHandler(usecase.NewHimpunanUsecase(himpunanRepo)),
		SertifikatHandler:  handler.NewSertifikatHandler(usecase.NewSertifikatUsecase(sertifikatRepo)),
		StudentDirectory: repository.NewMemoryStudentDirectory(map[string]string{
			// "u-test" adalah pemilik data contoh di repository memory.
			"u-test":      ownerNIM,
			"u-other":     otherNIM,
			"u-pelanggar": violatorNIM,
			"u-ketua-pw2": "230201012", // ketua kelas pemilik pw-2 (TERKIRIM)
		}),
	})

	return r, cfg.JWTSecret
}

const (
	ownerNIM    = "2211521010" // pemilik pw-1, bea-1, cert-1, mem-1
	otherNIM    = "2299999999" // mahasiswa lain tanpa data
	violatorNIM = "220101088"  // pemilik vio-1 dan sanc-1
)

// tokenAuth membaca pengguna langsung dari token uji, tanpa sesi login.
type tokenAuth struct {
	usecase.AuthUsecase
	secret string
}

func (a tokenAuth) Authenticate(token string) (*model.User, error) {
	claims, err := utils.ValidateToken(token, a.secret)
	if err != nil {
		return nil, err
	}
	return &model.User{ID: claims.UserID, Email: claims.Email, Roles: claims.Roles, ActiveRole: claims.ActiveRole}, nil
}

// Peran di luar fitur kemahasiswaan tidak boleh membaca data pribadi mahasiswa lewat API.
func TestStudentDataHiddenFromUnrelatedRoles(t *testing.T) {
	r, secret := setupModul16Router(t)
	for _, role := range []model.Role{model.RoleGKM, model.RoleKoordKP_PSI_PDLK, model.RolePengelolaAduan, model.RolePetugasKekerasan, model.RoleMitra} {
		token := makeRoleToken(t, secret, role)
		for _, path := range []string{
			"/perwalian/kelas", "/perwalian/sesi", "/perwalian/recap", "/beasiswa/recipients", "/beasiswa/logs", "/beasiswa/recap",
			"/pelanggaran", "/pelanggaran/sanctions", "/pelanggaran/retention-logs", "/ukm/memberships", "/ukm/recap",
			"/himpunan/prokers", "/himpunan/proposals", "/himpunan/lpjs", "/himpunan/analysis", "/sertifikat", "/sertifikat/recap",
		} {
			if w := doJSONReq(r, http.MethodGet, "/api/v1"+path, token, nil); w.Code != http.StatusForbidden {
				t.Errorf("%s GET %s: expected 403, got %d", role, path, w.Code)
			}
		}
	}
}

func makeRoleToken(t *testing.T, secret string, role model.Role) string {
	t.Helper()
	return makeUserToken(t, secret, "u-test", role)
}

func makeUserToken(t *testing.T, secret, userID string, role model.Role) string {
	t.Helper()
	tokens, err := utils.GenerateTokens(&model.User{
		ID:         userID,
		Email:      userID + "@univ.ac.id",
		Roles:      []model.Role{role},
		ActiveRole: role,
	}, secret, 1, 1)
	if err != nil {
		t.Fatalf("failed generating token: %v", err)
	}
	return tokens.AccessToken
}

// decodeData membaca field "data" dari amplop respons API.
func decodeData(t *testing.T, w *httptest.ResponseRecorder, dest interface{}) {
	t.Helper()
	var env struct {
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil {
		t.Fatalf("invalid JSON response: %v (%s)", err, w.Body.String())
	}
	if err := json.Unmarshal(env.Data, dest); err != nil {
		t.Fatalf("invalid data payload: %v (%s)", err, string(env.Data))
	}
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
	kaprodiToken := makeRoleToken(t, secret, model.RoleKaprodi)
	adminToken := makeRoleToken(t, secret, model.RoleAdminProdi)
	mhsToken := makeRoleToken(t, secret, model.RoleMahasiswa)

	// Mahasiswa dan Admin Prodi MUST NOT access Modul 1
	for _, roleTok := range []struct {
		name  string
		token string
	}{
		{"MAHASISWA", mhsToken},
		{"ADMIN_PRODI", adminToken},
	} {
		for _, tc := range []struct {
			method string
			path   string
		}{
			{http.MethodGet, "/api/v1/perwalian/kelas"},
			{http.MethodPost, "/api/v1/perwalian/kelas"},
			{http.MethodGet, "/api/v1/perwalian/sesi"},
			{http.MethodGet, "/api/v1/perwalian/recap"},
		} {
			if w := doJSONReq(r, tc.method, tc.path, roleTok.token, nil); w.Code != http.StatusForbidden {
				t.Fatalf("%s on %s %s expected 403, got %d", roleTok.name, tc.method, tc.path, w.Code)
			}
		}
	}

	// Ketua Kelas & Dosen Wali MUST NOT access recap (khusus Kaprodi)
	if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/recap", ketuaToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("KETUA_KELAS on /perwalian/recap expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/recap", waliToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("DOSEN_WALI on /perwalian/recap expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", ketuaToken, map[string]string{"catatan": "Self"}); w.Code != http.StatusForbidden {
		t.Fatalf("KETUA_KELAS on verify expected 403, got %d", w.Code)
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/kelas", ketuaToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /perwalian/kelas expected 200, got %d", w.Code)
	}

	w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketuaToken, map[string]interface{}{
		// Ketua Kelas pemilik pw-1 (SI-2022-A) melapor untuk kelasnya sendiri, semester berikutnya.
		"kelas":            "SI-2022-A",
		"angkatan":         2022,
		"semester":         "GENAP",
		"tahun_akademik":   "2024/2025",
		"ketua_kelas_nim":  "240201003",
		"ketua_kelas_nama": "Sinta Dewi",
		"dosen_wali_nama":  "Dr. Eng. Hendra Wijaya",
		"kondisi_umum":     "Perkuliahan berjalan baik",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("POST /perwalian/kelas expected 201, got %d: %s", w.Code, w.Body.String())
	}

	// Fail-closed: pw-2 belum punya dosen_wali_id sehingga ditolak untuk Dosen Wali sebelum ditetapkan Kaprodi.
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliToken, map[string]string{"catatan": "Diterima"}); w.Code != http.StatusForbidden {
		t.Fatalf("PATCH verify unassigned expected 403, got %d: %s", w.Code, w.Body.String())
	}
	// Hanya Kaprodi yang boleh menetapkan dosen wali.
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/dosen-wali", waliToken, map[string]string{"dosen_wali_id": "u-test", "dosen_wali_nama": "Dr. Hendra"}); w.Code != http.StatusForbidden {
		t.Fatalf("DOSEN_WALI assign dosen-wali expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/dosen-wali", kaprodiToken, map[string]string{"dosen_wali_id": "u-test", "dosen_wali_nama": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("KAPRODI assign dosen-wali expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliToken, map[string]string{"catatan": "Diterima"}); w.Code != http.StatusOK {
		t.Fatalf("PATCH verify expected 200, got %d: %s", w.Code, w.Body.String())
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/recap", kaprodiToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /perwalian/recap by KAPRODI expected 200, got %d", w.Code)
	}
}

func TestModul2_BeasiswaFlow(t *testing.T) {
	r, secret := setupModul16Router(t)
	mhsToken := makeRoleToken(t, secret, model.RoleMahasiswa)
	verifToken := makeRoleToken(t, secret, model.RoleDosenVerifikator)
	waliToken := makeRoleToken(t, secret, model.RoleDosenWali)
	adminToken := makeRoleToken(t, secret, model.RoleAdminProdi)
	kaprodiToken := makeRoleToken(t, secret, model.RoleKaprodi)

	// Mahasiswa MUST NOT verify work logs, add recipients, or access overall recap
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", mhsToken, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
		t.Fatalf("MAHASISWA on verify expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/beasiswa/recap", mhsToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("MAHASISWA on /beasiswa/recap expected 403, got %d", w.Code)
	}
	// Dosen Wali MUST NOT verify jam karya
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", waliToken, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
		t.Fatalf("DOSEN_WALI on verify jam karya expected 403, got %d", w.Code)
	}
	// Admin Prodi MUST NOT create student work logs or verify or assign verifier
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs", adminToken, map[string]interface{}{"penerima_id": "rec-1", "jumlah_jam": 2}); w.Code != http.StatusForbidden {
		t.Fatalf("ADMIN_PRODI on POST /beasiswa/logs expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/verifikator", adminToken, map[string]string{"dosen_verifikator_id": "u-test"}); w.Code != http.StatusForbidden {
		t.Fatalf("ADMIN_PRODI on assign verifier expected 403, got %d", w.Code)
	}
	// Kaprodi ONLY views recap and assigns verifier (cannot create recipient, change status, or verify logs)
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/recipients", kaprodiToken, map[string]interface{}{"mahasiswa_nim": "2300001", "jenis_beasiswa": "KIP", "kewajiban_jam": 20}); w.Code != http.StatusForbidden {
		t.Fatalf("KAPRODI on POST /beasiswa/recipients expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/status", kaprodiToken, map[string]string{"status": "DICABUT"}); w.Code != http.StatusForbidden {
		t.Fatalf("KAPRODI on PATCH /beasiswa/recipients/:id/status expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", kaprodiToken, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
		t.Fatalf("KAPRODI on verify jam karya expected 403, got %d", w.Code)
	}

	if w := doJSONReq(r, http.MethodGet, "/api/v1/beasiswa/recipients", mhsToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /beasiswa/recipients expected 200, got %d", w.Code)
	}
	// Fail-closed: bea-1 belum punya verifikator, sehingga ditolak sebelum Kaprodi menetapkan.
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", verifToken, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
		t.Fatalf("verify unassigned recipient expected 403, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/verifikator", kaprodiToken, map[string]string{"dosen_verifikator_id": "u-test", "dosen_verifikator_nama": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("KAPRODI assign verifier expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", verifToken, map[string]string{"status": "TERVERIFIKASI", "verifikator_nama": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("POST verify jam karya expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/beasiswa/recap", verifToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /beasiswa/recap expected 200, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodGet, "/api/v1/beasiswa/recap", kaprodiToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /beasiswa/recap by KAPRODI expected 200, got %d", w.Code)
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

// B2 & B4: kasus pelanggaran hanya terlihat dan dapat diverifikasi oleh dosen yang
// ditugaskan (fail-closed), dan log pelaksanaan sanksi hanya dikirim mahasiswa
// pemilik kasus dengan bukti.
func TestModul3_PelanggaranScopedToAssignedLecturer(t *testing.T) {
	r, secret := setupModul16Router(t)
	pencatat := makeUserToken(t, secret, repository.MemoryPelanggaranPencatatID, model.RoleDosen)
	dosenLain := makeUserToken(t, secret, "a0000000-0000-0000-0000-000000000099", model.RoleDosen)
	wali := makeUserToken(t, secret, repository.MemoryPelanggaranDosenID, model.RoleDosenWali)
	waliLain := makeUserToken(t, secret, "a0000000-0000-0000-0000-000000000099", model.RoleDosenWali)
	verifikator := makeUserToken(t, secret, repository.MemoryPelanggaranDosenID, model.RoleDosenVerifikator)
	verifikatorLain := makeUserToken(t, secret, "a0000000-0000-0000-0000-000000000099", model.RoleDosenVerifikator)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)

	count := func(token, path string) int {
		t.Helper()
		w := doJSONReq(r, http.MethodGet, path, token, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s expected 200, got %d: %s", path, w.Code, w.Body.String())
		}
		var items []map[string]interface{}
		decodeData(t, w, &items)
		return len(items)
	}
	for name, tc := range map[string]struct {
		token string
		want  int
	}{
		"pencatat": {pencatat, 1}, "dosen lain": {dosenLain, 0},
		"dosen wali": {wali, 1}, "dosen wali lain": {waliLain, 0},
		"verifikator": {verifikator, 1}, "verifikator lain": {verifikatorLain, 0},
		"kaprodi": {kaprodi, 1},
	} {
		if n := count(tc.token, "/api/v1/pelanggaran"); n != tc.want {
			t.Fatalf("%s: pelanggaran expected %d, got %d", name, tc.want, n)
		}
		if n := count(tc.token, "/api/v1/pelanggaran/sanctions"); n != tc.want {
			t.Fatalf("%s: sanksi expected %d, got %d", name, tc.want, n)
		}
	}

	// Verifikator/dosen wali yang tidak ditugaskan ditolak; yang ditugaskan diterima.
	for _, token := range []string{verifikatorLain, waliLain} {
		if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions/sanc-1/verify", token, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
			t.Fatalf("unassigned verify expected 403, got %d: %s", w.Code, w.Body.String())
		}
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions/sanc-1/verify", verifikator, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusOK {
		t.Fatalf("assigned verify expected 200, got %d: %s", w.Code, w.Body.String())
	}

	// Kasus baru tanpa dosen verifikator hanya dapat ditangani Kaprodi.
	w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran", pencatat, map[string]interface{}{
		"mahasiswa_nim": violatorNIM, "mahasiswa_nama": "Budi Darmawan", "judul_kasus": "Uji", "dasar_keputusan": "SK", "total_jam_sanksi": 4,
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create violation expected 201, got %d: %s", w.Code, w.Body.String())
	}
	var created map[string]interface{}
	decodeData(t, w, &created)
	if created["dosen_pencatat_id"] != repository.MemoryPelanggaranPencatatID {
		t.Fatalf("dosen pencatat harus akun yang login, got %v", created["dosen_pencatat_id"])
	}
	if n := count(verifikator, "/api/v1/pelanggaran"); n != 1 {
		t.Fatalf("verifikator tidak boleh melihat kasus yang belum ditugaskan, got %d", n)
	}

	// B4: log pelaksanaan sanksi hanya dikirim mahasiswa pemilik kasus dan wajib disertai bukti.
	pelanggar := makeUserToken(t, secret, "u-pelanggar", model.RoleMahasiswa)
	body := map[string]interface{}{"violation_id": created["id"], "durasi_jam": 2, "lokasi": "Perpustakaan"}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions", pelanggar, body); w.Code != http.StatusBadRequest {
		t.Fatalf("sanction log without evidence expected 400, got %d: %s", w.Code, w.Body.String())
	}
	body["bukti_url"] = "data:application/pdf;base64,JVBERi0="
	// Kaprodi dan dosen tidak boleh mengisi log sanksi, lalu memverifikasinya sendiri.
	for name, token := range map[string]string{"kaprodi": kaprodi, "pencatat": pencatat, "verifikator": verifikator, "dosen wali": wali, "dosen lain": dosenLain} {
		if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions", token, body); w.Code != http.StatusForbidden {
			t.Fatalf("%s sanction log expected 403, got %d: %s", name, w.Code, w.Body.String())
		}
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions", pelanggar, body); w.Code != http.StatusCreated {
		t.Fatalf("owner sanction log with evidence expected 201, got %d: %s", w.Code, w.Body.String())
	}
}

func TestModul4_UkmFlow(t *testing.T) {
	r, secret := setupModul16Router(t)
	adminToken := makeRoleToken(t, secret, model.RoleAdminProdi)
	pembinaToken := makeUserToken(t, secret, repository.MemoryUkmPembinaID, model.RoleDosenPembina)
	otherPembina := makeUserToken(t, secret, "u-dosen-lain", model.RoleDosenPembina)

	if w := doJSONReq(r, http.MethodGet, "/api/v1/ukm/directories", adminToken, nil); w.Code != http.StatusOK {
		t.Fatalf("GET /ukm/directories expected 200, got %d", w.Code)
	}
	// Pembina lain tidak melihat & tidak boleh memutus pengajuan UKM yang bukan binaannya.
	for token, want := range map[string]int{otherPembina: 0, pembinaToken: 1} {
		w := doJSONReq(r, http.MethodGet, "/api/v1/ukm/memberships", token, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("GET /ukm/memberships expected 200, got %d", w.Code)
		}
		var items []map[string]interface{}
		decodeData(t, w, &items)
		if len(items) != want {
			t.Fatalf("pembina memberships expected %d, got %d", want, len(items))
		}
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships/mem-1/verify", otherPembina, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusForbidden {
		t.Fatalf("other pembina verify expected 403, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPut, "/api/v1/ukm/directories/ukm-1", otherPembina, map[string]string{"nama_ukm": "Diambil alih"}); w.Code != http.StatusForbidden {
		t.Fatalf("other pembina update directory expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships/mem-1/verify", pembinaToken, map[string]string{"status": "DITOLAK"}); w.Code != http.StatusBadRequest {
		t.Fatalf("reject without catatan expected 400, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships/mem-1/verify", pembinaToken, map[string]string{"status": "TERVERIFIKASI", "diverifikasi_oleh": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("Verify UKM membership expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships/mem-1/verify", pembinaToken, map[string]string{"status": "DITOLAK", "catatan": "ubah keputusan"}); w.Code != http.StatusConflict {
		t.Fatalf("re-verify expected 409, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships/tidak-ada/verify", pembinaToken, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusNotFound {
		t.Fatalf("verify missing membership expected 404, got %d", w.Code)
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

// Mahasiswa hanya boleh melihat dan mengubah data miliknya sendiri, apa pun
// filter yang dikirim di query string atau body.
func TestModul1_6_StudentDataIsScopedToOwnNIM(t *testing.T) {
	r, secret := setupModul16Router(t)
	owner := makeUserToken(t, secret, "u-test", model.RoleMahasiswa)
	other := makeUserToken(t, secret, "u-other", model.RoleMahasiswa)
	violator := makeUserToken(t, secret, "u-pelanggar", model.RoleMahasiswa)
	noNIM := makeUserToken(t, secret, "u-tanpa-nim", model.RoleMahasiswa)

	countItems := func(token, path string) int {
		t.Helper()
		w := doJSONReq(r, http.MethodGet, path, token, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s expected 200, got %d: %s", path, w.Code, w.Body.String())
		}
		var items []map[string]interface{}
		decodeData(t, w, &items)
		return len(items)
	}

	// Query ?nim= milik orang lain tidak boleh membuka data mereka.
	if n := countItems(other, "/api/v1/pelanggaran?nim="+violatorNIM); n != 0 {
		t.Fatalf("other student saw %d violations of %s", n, violatorNIM)
	}
	if n := countItems(violator, "/api/v1/pelanggaran"); n != 1 {
		t.Fatalf("violator expected to see own 1 violation, got %d", n)
	}
	if n := countItems(other, "/api/v1/pelanggaran/sanctions"); n != 0 {
		t.Fatalf("other student saw %d sanction logs", n)
	}
	if n := countItems(other, "/api/v1/beasiswa/recipients"); n != 0 {
		t.Fatalf("other student saw %d scholarship recipients", n)
	}
	if n := countItems(owner, "/api/v1/beasiswa/recipients"); n != 1 {
		t.Fatalf("owner expected 1 scholarship recipient, got %d", n)
	}
	if n := countItems(other, "/api/v1/beasiswa/logs?mahasiswa_nim="+ownerNIM); n != 0 {
		t.Fatalf("other student saw %d work logs of owner", n)
	}
	if n := countItems(other, "/api/v1/sertifikat?nim="+ownerNIM); n != 0 {
		t.Fatalf("other student saw %d certificates of owner", n)
	}
	if n := countItems(other, "/api/v1/ukm/memberships?nim="+ownerNIM); n != 0 {
		t.Fatalf("other student saw %d UKM memberships of owner", n)
	}

	// Menulis atas nama mahasiswa lain ditolak.
	if w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/sanctions", other, map[string]interface{}{
		"violation_id": "vio-1", "durasi_jam": 2, "lokasi": "Perpustakaan", "bukti_url": "data:application/pdf;base64,JVBERi0=",
	}); w.Code != http.StatusForbidden {
		t.Fatalf("sanction log for someone else's violation expected 403, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs", other, map[string]interface{}{
		"penerima_id": "bea-1", "jumlah_jam": 2, "tanggal_kegiatan": "2024-11-01",
	}); w.Code != http.StatusForbidden {
		t.Fatalf("work log for someone else's scholarship expected 403, got %d: %s", w.Code, w.Body.String())
	}

	// NIM di body diabaikan: identitas diambil dari data penerima.
	w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs", owner, map[string]interface{}{
		"penerima_id": "bea-1", "jumlah_jam": 3, "tanggal_kegiatan": "2024-11-02",
		"mahasiswa_nim": otherNIM, "mahasiswa_nama": "Nama Palsu",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("owner work log expected 201, got %d: %s", w.Code, w.Body.String())
	}
	var created model.WorkLog
	decodeData(t, w, &created)
	if created.MahasiswaNIM != ownerNIM {
		t.Fatalf("work log NIM must come from recipient, got %q", created.MahasiswaNIM)
	}

	// Akun mahasiswa tanpa NIM ditolak (fail closed), bukan diberi semua data.
	if w := doJSONReq(r, http.MethodGet, "/api/v1/sertifikat", noNIM, nil); w.Code != http.StatusForbidden {
		t.Fatalf("student without NIM expected 403, got %d", w.Code)
	}
	// Direktori UKM tetap terbuka walau akun belum punya NIM.
	if w := doJSONReq(r, http.MethodGet, "/api/v1/ukm/directories", noNIM, nil); w.Code != http.StatusOK {
		t.Fatalf("UKM directory expected 200 for any student, got %d", w.Code)
	}
}

func TestModul1_KetuaKelasOnlySeesAndEditsOwnReports(t *testing.T) {
	r, secret := setupModul16Router(t)
	ketua := makeUserToken(t, secret, "u-test", model.RoleKetuaKelas)
	ketuaLain := makeUserToken(t, secret, "u-other", model.RoleKetuaKelas)
	wali := makeRoleToken(t, secret, model.RoleDosenWali)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)

	w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/kelas", ketua, nil)
	var reports []model.ClassPerwalianReport
	decodeData(t, w, &reports)
	if len(reports) != 1 || reports[0].KetuaKelasNIM != ownerNIM {
		t.Fatalf("ketua kelas expected only own report, got %+v", reports)
	}

	// Laporan yang sudah diverifikasi (pw-1) tidak bisa diubah.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/perwalian/kelas/pw-1", ketua, map[string]interface{}{
		"kelas": "SI-2022-A", "status": "TERKIRIM",
	}); w.Code != http.StatusConflict {
		t.Fatalf("editing verified report expected 409, got %d: %s", w.Code, w.Body.String())
	}

	// Buat draf, lalu ubah dan kirim.
	// Ketua Kelas pemilik pw-1 (SI-2022-A) tidak boleh melapor untuk kelas lain.
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketua, map[string]interface{}{
		"kelas": "SI-2024-A", "semester": "GENAP", "tahun_akademik": "2024/2025", "status": "DRAF",
	}); w.Code != http.StatusBadRequest {
		t.Fatalf("report for another class expected 400, got %d: %s", w.Code, w.Body.String())
	}
	w = doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketua, map[string]interface{}{
		"id": "pw-client", "kelas": "SI-2022-A", "angkatan": 2022, "status": "DRAF",
		"semester": "GENAP", "tahun_akademik": "2024/2025",
		"ketua_kelas_nim": otherNIM,
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create draft expected 201, got %d: %s", w.Code, w.Body.String())
	}
	var draft model.ClassPerwalianReport
	decodeData(t, w, &draft)
	if draft.ID == "pw-client" || draft.KetuaKelasNIM != ownerNIM || draft.Status != "DRAF" {
		t.Fatalf("draft must get server ID, own NIM and DRAF status, got %+v", draft)
	}
	// Mengganti kelas draf ke kelas lain juga ditolak.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/perwalian/kelas/"+draft.ID, ketua, map[string]interface{}{
		"kelas": "SI-2024-A", "status": "DRAF",
	}); w.Code != http.StatusBadRequest {
		t.Fatalf("moving draft to another class expected 400, got %d: %s", w.Code, w.Body.String())
	}

	// Draf belum bisa diverifikasi Dosen Wali.
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/"+draft.ID+"/verify", wali, nil); w.Code != http.StatusConflict {
		t.Fatalf("verifying draft expected 409, got %d", w.Code)
	}
	// Ketua kelas lain tidak boleh mengubah draf ini.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/perwalian/kelas/"+draft.ID, ketuaLain, map[string]interface{}{
		"kelas": "SI-2022-A", "status": "TERKIRIM",
	}); w.Code != http.StatusForbidden {
		t.Fatalf("other ketua kelas editing report expected 403, got %d", w.Code)
	}
	// Status TERVERIFIKASI tidak boleh ditulis sendiri oleh ketua kelas.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/perwalian/kelas/"+draft.ID, ketua, map[string]interface{}{
		"kelas": "SI-2022-A", "status": "TERVERIFIKASI",
	}); w.Code != http.StatusBadRequest {
		t.Fatalf("self-verifying expected 400, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPut, "/api/v1/perwalian/kelas/"+draft.ID, ketua, map[string]interface{}{
		"kelas": "SI-2022-A", "angkatan": 2022, "kondisi_umum": "Diperbarui", "status": "TERKIRIM",
	}); w.Code != http.StatusOK {
		t.Fatalf("submit draft expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/"+draft.ID+"/dosen-wali", kaprodi, map[string]string{"dosen_wali_id": "u-test", "dosen_wali_nama": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("assign dosen wali expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/"+draft.ID+"/verify", wali, map[string]string{"catatan": "OK"}); w.Code != http.StatusOK {
		t.Fatalf("verify submitted report expected 200, got %d: %s", w.Code, w.Body.String())
	}
}

func TestModul2_RecipientStatusAndWorkLogResubmission(t *testing.T) {
	r, secret := setupModul16Router(t)
	admin := makeRoleToken(t, secret, model.RoleAdminProdi)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)
	owner := makeUserToken(t, secret, "u-test", model.RoleMahasiswa)
	other := makeUserToken(t, secret, "u-other", model.RoleMahasiswa)
	verif := makeRoleToken(t, secret, model.RoleDosenVerifikator)

	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/verifikator", kaprodi, map[string]string{"dosen_verifikator_id": "u-test", "dosen_verifikator_nama": "Dr. Hendra"}); w.Code != http.StatusOK {
		t.Fatalf("assign verifier expected 200, got %d: %s", w.Code, w.Body.String())
	}

	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/status", owner, map[string]string{"status": "SELESAI"}); w.Code != http.StatusForbidden {
		t.Fatalf("student changing recipient status expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/status", admin, map[string]string{"status": "ASAL"}); w.Code != http.StatusBadRequest {
		t.Fatalf("invalid recipient status expected 400, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/tidak-ada/status", admin, map[string]string{"status": "AKTIF"}); w.Code != http.StatusNotFound {
		t.Fatalf("unknown recipient expected 404, got %d", w.Code)
	}

	// Log ditolak lalu diperbaiki dan diajukan ulang oleh pemiliknya.
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", verif, map[string]string{"status": "DITOLAK", "catatan_verifikator": "Bukti kurang"}); w.Code != http.StatusOK {
		t.Fatalf("reject work log expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs/jk-1/verify", verif, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusConflict {
		t.Fatalf("re-verifying rejected log expected 409, got %d", w.Code)
	}
	resubmit := map[string]interface{}{"tanggal_kegiatan": "2024-10-28", "kategori": "ADMINISTRASI_PRODI", "deskripsi_kegiatan": "Perbaikan", "jumlah_jam": 4}
	if w := doJSONReq(r, http.MethodPut, "/api/v1/beasiswa/logs/jk-1", other, resubmit); w.Code != http.StatusForbidden {
		t.Fatalf("other student resubmitting log expected 403, got %d", w.Code)
	}
	w := doJSONReq(r, http.MethodPut, "/api/v1/beasiswa/logs/jk-1", owner, resubmit)
	if w.Code != http.StatusOK {
		t.Fatalf("owner resubmit expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var log model.WorkLog
	decodeData(t, w, &log)
	if log.Status != "MENUNGGU" || log.CatatanVerifikator != nil {
		t.Fatalf("resubmitted log must be MENUNGGU without old notes, got %+v", log)
	}

	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/status", admin, map[string]string{"status": "DICABUT"}); w.Code != http.StatusOK {
		t.Fatalf("admin revoking scholarship expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/logs", owner, map[string]interface{}{"penerima_id": "bea-1", "jumlah_jam": 1}); w.Code != http.StatusConflict {
		t.Fatalf("work log on revoked scholarship expected 409, got %d", w.Code)
	}
}

func TestModul3_ClientSuppliedIDsAreIgnored(t *testing.T) {
	r, secret := setupModul16Router(t)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)

	w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran", kaprodi, map[string]interface{}{
		"id":                "vio-client-123",
		"mahasiswa_nim":     "220101099",
		"mahasiswa_nama":    "Mahasiswa Uji",
		"judul_kasus":       "Uji",
		"dasar_keputusan":   "BA-01",
		"total_jam_sanksi":  10,
		"dosen_wali_id":     "u-dosen1",
		"dosen_pencatat_id": "u-kaprodi",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create violation expected 201, got %d: %s", w.Code, w.Body.String())
	}
	var v model.StudentViolation
	decodeData(t, w, &v)
	if v.ID == "vio-client-123" || v.ID == "" {
		t.Fatalf("violation must get a server generated ID, got %q", v.ID)
	}
	if v.DosenWaliID != nil || v.DosenPencatatID != nil {
		t.Fatalf("non-UUID references must be dropped, got wali=%v pencatat=%v", v.DosenWaliID, v.DosenPencatatID)
	}
}

func TestModul6_CertificateEditDeleteAndVerifierRoles(t *testing.T) {
	r, secret := setupModul16Router(t)
	owner := makeUserToken(t, secret, "u-test", model.RoleMahasiswa)
	other := makeUserToken(t, secret, "u-other", model.RoleMahasiswa)
	dosenWali := makeRoleToken(t, secret, model.RoleDosenWali)

	draftBody := map[string]interface{}{
		"mahasiswa_nim": otherNIM, "mahasiswa_nama": "Rizky", "kategori": "BAHASA",
		"jenis_sertifikasi": "IELTS", "nomor_sertifikat": "IE-1", "tanggal_terbit": "2024-05-01",
		"angkatan": 2023, "status": "DRAF",
	}
	w := doJSONReq(r, http.MethodPost, "/api/v1/sertifikat", owner, draftBody)
	if w.Code != http.StatusCreated {
		t.Fatalf("create draft certificate expected 201, got %d: %s", w.Code, w.Body.String())
	}
	var draft model.StudentCertificate
	decodeData(t, w, &draft)
	if draft.MahasiswaNIM != ownerNIM || draft.Status != "DRAF" {
		t.Fatalf("draft must belong to the logged-in student, got %+v", draft)
	}

	if w := doJSONReq(r, http.MethodDelete, "/api/v1/sertifikat/"+draft.ID, other, nil); w.Code != http.StatusForbidden {
		t.Fatalf("other student deleting draft expected 403, got %d", w.Code)
	}
	draftBody["status"] = "MENUNGGU"
	if w := doJSONReq(r, http.MethodPut, "/api/v1/sertifikat/"+draft.ID, owner, draftBody); w.Code != http.StatusBadRequest {
		t.Fatalf("submitting certificate without file expected 400, got %d: %s", w.Code, w.Body.String())
	}
	draftBody["berkas_url"] = "data:application/pdf;base64,JVBERi0xLjQK"
	draftBody["berkas_nama"] = "ielts.pdf"
	if w := doJSONReq(r, http.MethodPut, "/api/v1/sertifikat/"+draft.ID, owner, draftBody); w.Code != http.StatusOK {
		t.Fatalf("submit draft certificate expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodDelete, "/api/v1/sertifikat/"+draft.ID, owner, nil); w.Code != http.StatusConflict {
		t.Fatalf("deleting submitted certificate expected 409, got %d", w.Code)
	}

	// Dosen Wali termasuk verifikator (SKPL FR-23 s.d. FR-25).
	if w := doJSONReq(r, http.MethodPost, "/api/v1/sertifikat/"+draft.ID+"/verify", dosenWali, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusOK {
		t.Fatalf("dosen wali verifying certificate expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPut, "/api/v1/sertifikat/"+draft.ID, owner, draftBody); w.Code != http.StatusConflict {
		t.Fatalf("editing verified certificate expected 409, got %d", w.Code)
	}
}

func TestModul5_HimpunanRevisionRoundTrip(t *testing.T) {
	r, secret := setupModul16Router(t)
	pengurusToken := makeRoleToken(t, secret, model.RolePengurusHimpunan)
	kaprodiToken := makeRoleToken(t, secret, model.RoleKaprodi)
	mahasiswaToken := makeRoleToken(t, secret, model.RoleMahasiswa)

	// Proposal masih DIAJUKAN: belum boleh direvisi.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/himpunan/proposals/prop-1/revise", pengurusToken, map[string]interface{}{
		"total_anggaran_proposal": 1000000,
	}); w.Code != http.StatusConflict {
		t.Fatalf("revise DIAJUKAN proposal expected 409, got %d: %s", w.Code, w.Body.String())
	}

	// Kaprodi meminta revisi.
	if w := doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals/prop-1/verify", kaprodiToken, map[string]string{
		"action": "REVISE", "catatan": "Rinci ulang pos konsumsi",
	}); w.Code != http.StatusOK {
		t.Fatalf("kaprodi REVISE expected 200, got %d: %s", w.Code, w.Body.String())
	}

	// Mahasiswa biasa tidak boleh merevisi.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/himpunan/proposals/prop-1/revise", mahasiswaToken, map[string]interface{}{}); w.Code != http.StatusForbidden {
		t.Fatalf("MAHASISWA revise expected 403, got %d", w.Code)
	}

	w := doJSONReq(r, http.MethodPut, "/api/v1/himpunan/proposals/prop-1/revise", pengurusToken, map[string]interface{}{
		"total_anggaran_proposal": 1250000,
		"catatan_pengurus":        "Pos konsumsi sudah dirinci",
		"aktor_nama":              "Ketua Himpunan",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("pengurus revise expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var revised model.HimpunanProposal
	decodeData(t, w, &revised)
	if revised.Status != "DIAJUKAN" || revised.TotalAnggaranProposal != 1250000 {
		t.Fatalf("revised proposal = status %q total %v, want DIAJUKAN 1250000", revised.Status, revised.TotalAnggaranProposal)
	}
	last := revised.AuditTrail[len(revised.AuditTrail)-1]
	if last.Aksi != "REVISI_PENGAJUAN" || last.StatusSebelum != "PERLU_REVISI" {
		t.Fatalf("unexpected audit entry %+v", last)
	}

	// Revisi kedua tanpa permintaan Kaprodi ditolak.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/himpunan/proposals/prop-1/revise", pengurusToken, map[string]interface{}{}); w.Code != http.StatusConflict {
		t.Fatalf("second revise expected 409, got %d", w.Code)
	}

	// LPJ: alur yang sama.
	if w := doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs/lpj-1/verify", kaprodiToken, map[string]string{"action": "REVISE", "catatan": "Lampirkan kuitansi"}); w.Code != http.StatusOK {
		t.Fatalf("kaprodi REVISE lpj expected 200, got %d", w.Code)
	}
	w = doJSONReq(r, http.MethodPut, "/api/v1/himpunan/lpjs/lpj-1/revise", pengurusToken, map[string]interface{}{
		"total_biaya_realisasi": 900000, "total_dana_diterima": 1000000, "bukti_kuitansi_count": 4,
	})
	if w.Code != http.StatusOK {
		t.Fatalf("pengurus revise lpj expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var revisedLpj model.HimpunanLpj
	decodeData(t, w, &revisedLpj)
	if revisedLpj.Status != "DIAJUKAN" || revisedLpj.BuktiKuitansiCount != 4 {
		t.Fatalf("revised lpj = %+v", revisedLpj)
	}

	if w := doJSONReq(r, http.MethodPut, "/api/v1/himpunan/lpjs/tidak-ada/revise", pengurusToken, map[string]interface{}{}); w.Code != http.StatusNotFound {
		t.Fatalf("revise missing lpj expected 404, got %d", w.Code)
	}
}

// Pemisahan tugas & kepemilikan per aktor (perbaikan review alur).
func TestModul1_6_RoleSeparationAndRevision(t *testing.T) {
	r, secret := setupModul16Router(t)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)
	verifikator := makeRoleToken(t, secret, model.RoleDosenVerifikator)
	ketua := makeUserToken(t, secret, "u-ketua-pw2", model.RoleKetuaKelas)
	waliA := makeUserToken(t, secret, "u-wali-a", model.RoleDosenWali)
	waliB := makeUserToken(t, secret, "u-wali-b", model.RoleDosenWali)

	// Kaprodi hanya mengesahkan; tidak mengajukan proker/proposal/LPJ sendiri.
	for _, path := range []string{"/api/v1/himpunan/prokers", "/api/v1/himpunan/proposals", "/api/v1/himpunan/lpjs"} {
		if w := doJSONReq(r, http.MethodPost, path, kaprodi, map[string]interface{}{}); w.Code != http.StatusForbidden {
			t.Fatalf("KAPRODI POST %s expected 403, got %d", path, w.Code)
		}
	}
	// Verifikator & Kaprodi tidak boleh mengubah isi sertifikat mahasiswa.
	for _, token := range []string{kaprodi, verifikator} {
		if w := doJSONReq(r, http.MethodPut, "/api/v1/sertifikat/cert-1", token, map[string]interface{}{"jenis_sertifikasi": "X"}); w.Code != http.StatusForbidden {
			t.Fatalf("non-mahasiswa PUT sertifikat expected 403, got %d", w.Code)
		}
	}

	// Ketua Kelas tidak boleh mengubah laporan yang sedang ditinjau.
	body := map[string]interface{}{"kelas": "SI-2023-B", "angkatan": 2023, "kondisi_umum": "Diperbarui", "status": "TERKIRIM"}
	if w := doJSONReq(r, http.MethodPut, "/api/v1/perwalian/kelas/pw-2", ketua, body); w.Code != http.StatusConflict {
		t.Fatalf("edit TERKIRIM report expected 409, got %d: %s", w.Code, w.Body.String())
	}
	// Kaprodi menetapkan Dosen Wali A untuk pw-2 (fail-closed: belum bisa diputuskan sebelum ditetapkan).
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliA, map[string]string{"keputusan": "REVISI", "catatan": "Belum ditugaskan"}); w.Code != http.StatusForbidden {
		t.Fatalf("unassigned report verify expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/dosen-wali", kaprodi, map[string]string{"dosen_wali_id": "u-wali-a", "dosen_wali_nama": "Dosen Wali A"}); w.Code != http.StatusOK {
		t.Fatalf("assign waliA to pw-2 expected 200, got %d: %s", w.Code, w.Body.String())
	}
	// Revisi wajib disertai catatan.
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliA, map[string]string{"keputusan": "REVISI"}); w.Code != http.StatusBadRequest {
		t.Fatalf("REVISI without catatan expected 400, got %d", w.Code)
	}
	// Dosen Wali A mengembalikan laporan.
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliA, map[string]string{"keputusan": "REVISI", "catatan": "Lengkapi data kehadiran"}); w.Code != http.StatusOK {
		t.Fatalf("REVISI expected 200, got %d: %s", w.Code, w.Body.String())
	}
	// Ketua Kelas memperbaiki dan mengirim ulang.
	if w := doJSONReq(r, http.MethodPut, "/api/v1/perwalian/kelas/pw-2", ketua, body); w.Code != http.StatusOK {
		t.Fatalf("resubmit after REVISI expected 200, got %d: %s", w.Code, w.Body.String())
	}
	// Dosen Wali B tidak melihat dan tidak boleh memutus laporan milik A.
	w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/kelas", waliB, nil)
	var items []map[string]interface{}
	decodeData(t, w, &items)
	for _, it := range items {
		if it["id"] == "pw-2" {
			t.Fatalf("dosen wali B must not see pw-2 handled by A")
		}
		if it["status"] == "DRAF" || it["status"] == "BELUM" {
			t.Fatalf("dosen wali must not see draft reports")
		}
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliB, map[string]string{"catatan": "ok"}); w.Code != http.StatusForbidden {
		t.Fatalf("other dosen wali verify expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/verify", waliA, map[string]string{"catatan": "Sudah lengkap"}); w.Code != http.StatusOK {
		t.Fatalf("verify by owner expected 200, got %d: %s", w.Code, w.Body.String())
	}
}

func TestModul1_6_AdvisorSessionsScopedToDosenWali(t *testing.T) {
	r, secret := setupModul16Router(t)
	// ID berbentuk UUID agar tersimpan sebagai pemilik sesi (seperti akun Supabase).
	waliA := makeUserToken(t, secret, "11111111-1111-4111-8111-111111111111", model.RoleDosenWali)
	waliB := makeUserToken(t, secret, "22222222-2222-4222-8222-222222222222", model.RoleDosenWali)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)

	// Kaprodi menugaskan waliA sebagai Dosen Wali SI-2023-B (pw-2).
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/dosen-wali", kaprodi, map[string]string{
		"dosen_wali_id": "11111111-1111-4111-8111-111111111111", "dosen_wali_nama": "Wali A",
	}); w.Code != http.StatusOK {
		t.Fatalf("assign dosen wali expected 200, got %d: %s", w.Code, w.Body.String())
	}

	// ID berbentuk UUID lain dikirim client harus diabaikan; sesi selalu milik waliA.
	body := map[string]interface{}{
		"kelas":         "SI-2023-B",
		"topik_bahasan": "Rencana studi semester depan",
		"status":        "SELESAI",
		"dosen_wali_id": "22222222-2222-4222-8222-222222222222",
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/sesi", waliA, body); w.Code != http.StatusCreated {
		t.Fatalf("create session expected 201, got %d: %s", w.Code, w.Body.String())
	}
	// Sesi hanya untuk kelas binaan: kelas lain dan kelas milik wali lain ditolak.
	other := map[string]interface{}{"kelas": "SI-2023-C", "topik_bahasan": "Uji", "status": "SELESAI"}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/sesi", waliA, other); w.Code != http.StatusForbidden {
		t.Fatalf("session for unassigned class expected 403, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/sesi", waliB, body); w.Code != http.StatusForbidden {
		t.Fatalf("session for class of another dosen wali expected 403, got %d: %s", w.Code, w.Body.String())
	}
	hasClass := func(token string) bool {
		w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/sesi", token, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("list sessions expected 200, got %d", w.Code)
		}
		var items []map[string]interface{}
		decodeData(t, w, &items)
		for _, it := range items {
			if it["kelas"] == "SI-2023-B" {
				return true
			}
		}
		return false
	}
	if !hasClass(waliA) {
		t.Fatalf("owner dosen wali must see own session")
	}
	if hasClass(waliB) {
		t.Fatalf("other dosen wali must not see session notes of A")
	}
	if !hasClass(kaprodi) {
		t.Fatalf("kaprodi must see all sessions for the recap")
	}
}

// C7: pengingat perwalian tersimpan di server, hanya untuk laporan yang belum
// terverifikasi, dan Dosen Wali hanya boleh mengingatkan kelas yang ditugaskan.
func TestModul1_ReminderStoredOnServer(t *testing.T) {
	r, secret := setupModul16Router(t)
	kaprodi := makeUserToken(t, secret, "u-kaprodi", model.RoleKaprodi)
	waliID := "44444444-4444-4444-8444-444444444444"
	wali := makeUserToken(t, secret, waliID, model.RoleDosenWali)
	waliLain := makeUserToken(t, secret, "55555555-5555-4555-8555-555555555555", model.RoleDosenWali)
	ketua := makeRoleToken(t, secret, model.RoleKetuaKelas)

	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas/pw-1/pengingat", kaprodi, nil); w.Code != http.StatusConflict {
		t.Fatalf("reminder for verified report expected 409, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas/pw-2/pengingat", ketua, nil); w.Code != http.StatusForbidden {
		t.Fatalf("ketua kelas reminder expected 403, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas/tidak-ada/pengingat", kaprodi, nil); w.Code != http.StatusNotFound {
		t.Fatalf("reminder for missing report expected 404, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/dosen-wali", kaprodi, map[string]string{"dosen_wali_id": waliID}); w.Code != http.StatusOK {
		t.Fatalf("assign dosen wali expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas/pw-2/pengingat", waliLain, nil); w.Code != http.StatusForbidden {
		t.Fatalf("unassigned dosen wali reminder expected 403, got %d: %s", w.Code, w.Body.String())
	}
	for i, token := range []string{wali, kaprodi} {
		w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas/pw-2/pengingat", token, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("reminder %d expected 200, got %d: %s", i+1, w.Code, w.Body.String())
		}
		var rep map[string]interface{}
		decodeData(t, w, &rep)
		if rep["jumlah_pengingat"] != float64(i+1) || rep["pengingat_terakhir_at"] == nil || rep["pengingat_oleh"] == "" {
			t.Fatalf("reminder %d not stored: %v", i+1, rep)
		}
	}
	// Tersimpan di server: terbaca ulang lewat daftar laporan.
	w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/kelas", kaprodi, nil)
	var reports []map[string]interface{}
	decodeData(t, w, &reports)
	for _, rep := range reports {
		if rep["id"] == "pw-2" && rep["jumlah_pengingat"] != float64(2) {
			t.Fatalf("pw-2 jumlah_pengingat expected 2, got %v", rep["jumlah_pengingat"])
		}
	}
}

func TestModul1_InheritDosenWaliAndAuditActor(t *testing.T) {
	cfg := &config.Config{
		ServerPort:         "8080",
		ServerEnv:          "test",
		APIPrefix:          "/api/v1",
		FrontendURL:        "http://localhost:3000",
		JWTSecret:          "modul16_audit_secret",
		JWTExpirationHours: 24,
		JWTRefreshDays:     7,
	}
	perwalianRepo := repository.NewMemoryPerwalianRepository()
	beasiswaRepo := repository.NewMemoryBeasiswaRepository()
	var audits []*model.AuditLog
	r := deliveryHttp.SetupRouter(deliveryHttp.RouterParams{
		Config:                  cfg,
		AuthHandler:             handler.NewAuthHandler(tokenAuth{secret: cfg.JWTSecret}),
		HealthHandler:           handler.NewHealthHandler(cfg),
		PerwalianHandler:        handler.NewPerwalianHandler(usecase.NewPerwalianUsecase(perwalianRepo)),
		BeasiswaHandler:         handler.NewBeasiswaHandler(usecase.NewBeasiswaUsecase(beasiswaRepo)),
		StudentAffairsAuditSink: func(l *model.AuditLog) error { audits = append(audits, l); return nil },
		StudentDirectory: repository.NewMemoryStudentDirectory(map[string]string{
			"u-ketua": "230201012", // ketua kelas pemilik pw-2 (SI-2023-B)
		}),
	})

	kaprodi := makeUserToken(t, cfg.JWTSecret, "u-kaprodi", model.RoleKaprodi)
	ketua := makeUserToken(t, cfg.JWTSecret, "u-ketua", model.RoleKetuaKelas)
	waliID := "33333333-3333-4333-8333-333333333333"

	// Laporan terverifikasi (pw-1): Dosen Wali pemverifikasinya tidak boleh diganti.
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-1/dosen-wali", kaprodi, map[string]string{
		"dosen_wali_id": waliID,
	}); w.Code != http.StatusConflict {
		t.Fatalf("assign dosen wali on verified report expected 409, got %d: %s", w.Code, w.Body.String())
	}

	// Kaprodi menetapkan dosen wali pada pw-2 (SI-2023-B, GANJIL 2024/2025, TERKIRIM).
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/dosen-wali", kaprodi, map[string]string{
		"dosen_wali_id":   waliID,
		"dosen_wali_nama": "Dr. Wali Resmi",
	}); w.Code != http.StatusOK {
		t.Fatalf("assign dosen wali expected 200, got %d: %s", w.Code, w.Body.String())
	}

	// Laporan baru kelas yang sama semester GENAP mewarisi dosen_wali_id (abaikan input client).
	w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketua, map[string]interface{}{
		"kelas":           "SI-2023-B",
		"angkatan":        2023,
		"semester":        "GENAP",
		"tahun_akademik":  "2024/2025",
		"dosen_wali_id":   "99999999-9999-4999-8999-999999999999",
		"dosen_wali_nama": "Nama Palsu",
		"status":          "DRAF",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create inherited report expected 201, got %d: %s", w.Code, w.Body.String())
	}
	var created model.ClassPerwalianReport
	decodeData(t, w, &created)
	if created.DosenWaliID == nil || *created.DosenWaliID != waliID || created.DosenWaliNama != "Dr. Wali Resmi" {
		t.Fatalf("expected inherited dosen wali %s, got id=%v nama=%q", waliID, created.DosenWaliID, created.DosenWaliNama)
	}

	// Audit sink harus mencatat actor_id dan peran dari akun login.
	foundAssign := false
	for _, a := range audits {
		if a.Tabel == "perwalian" && a.Aksi == "PENETAPAN_DOSEN_WALI" && a.UserID == "u-kaprodi" && a.DataBaru["peran"] == "KAPRODI" {
			foundAssign = true
		}
	}
	if !foundAssign {
		t.Fatalf("expected audit log PENETAPAN_DOSEN_WALI with actor u-kaprodi and role KAPRODI, got %+v", audits)
	}

	// Penetapan verifikator juga tercatat di audit log.
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/beasiswa/recipients/bea-1/verifikator", kaprodi, map[string]string{
		"dosen_verifikator_id":   waliID,
		"dosen_verifikator_nama": "Dr. Verifikator",
	}); w.Code != http.StatusOK {
		t.Fatalf("assign verifier expected 200, got %d: %s", w.Code, w.Body.String())
	}
	foundVerif := false
	for _, a := range audits {
		if a.Tabel == "beasiswa" && a.Aksi == "PENETAPAN_VERIFIKATOR" && a.UserID == "u-kaprodi" && a.DataBaru["peran"] == "KAPRODI" {
			foundVerif = true
		}
	}
	if !foundVerif {
		t.Fatalf("expected audit log PENETAPAN_VERIFIKATOR with actor u-kaprodi and role KAPRODI, got %+v", audits)
	}
}
