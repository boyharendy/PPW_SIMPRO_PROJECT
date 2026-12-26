package http_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"simpro-backend/internal/config"
	deliveryHttp "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func setupTestRouter() *deliveryHttp.RouterParams {
	cfg := &config.Config{
		ServerPort:         "8080",
		ServerEnv:          "test",
		APIPrefix:          "/api/v1",
		FrontendURL:        "http://localhost:3000",
		JWTSecret:          "test_jwt_secret_12345",
		JWTExpirationHours: 24,
		JWTRefreshDays:     7,
	}

	memRepo := repository.NewMemoryUserRepository()
	refRepo := repository.NewMemoryReferenceRepository()
	surveyRepo := repository.NewMemorySurveyRepository()
	complaintRepo := repository.NewMemoryComplaintRepository()
	pubRepo := repository.NewMemoryPublicationRepository()
	tripRepo := repository.NewMemoryTripRepository()
	rkaRepo := repository.NewMemoryRkaRepository()
	rpsRepo := repository.NewMemoryRpsRepository()
	evalRepo := repository.NewMemoryEvaluationRepository()

	authUsecase := usecase.NewAuthUsecase(memRepo, cfg)
	userUsecase := usecase.NewUserUsecase(memRepo)
	surveyUsecase := usecase.NewSurveyUsecase(surveyRepo)
	complaintUsecase := usecase.NewComplaintUsecase(complaintRepo)
	pubUsecase := usecase.NewPublicationUsecase(pubRepo)
	tripUsecase := usecase.NewTripUsecase(tripRepo)
	rkaUsecase := usecase.NewRkaUsecase(rkaRepo)
	rpsUsecase := usecase.NewRpsUsecase(rpsRepo)
	evalUsecase := usecase.NewEvaluationUsecase(evalRepo)
	adminRepo := repository.NewMemoryAdminRepository()
	adminUsecase := usecase.NewAdminUsecase(adminRepo, nil)

	return &deliveryHttp.RouterParams{
		Config:             cfg,
		AuthHandler:        handler.NewAuthHandler(authUsecase),
		UserHandler:        handler.NewUserHandler(userUsecase),
		HealthHandler:      handler.NewHealthHandler(cfg),
		ReferenceHandler:   handler.NewReferenceHandler(refRepo),
		SurveyHandler:      handler.NewSurveyHandler(surveyUsecase),
		ComplaintHandler:   handler.NewComplaintHandler(complaintUsecase),
		PublicationHandler: handler.NewPublicationHandler(pubUsecase),
		TripHandler:        handler.NewTripHandler(tripUsecase),
		RkaHandler:         handler.NewRkaHandler(rkaUsecase),
		RpsHandler:         handler.NewRpsHandler(rpsUsecase),
		EvaluationHandler:  handler.NewEvaluationHandler(evalUsecase),
		DashboardHandler:   handler.NewDashboardHandler(surveyRepo, pubRepo, tripRepo, rkaRepo, rpsRepo, evalRepo, complaintRepo),
		AdminHandler:       handler.NewAdminHandler(adminUsecase),
	}
}

func TestRouter_Health(t *testing.T) {
	params := setupTestRouter()
	r := deliveryHttp.SetupRouter(*params)

	req, _ := http.NewRequest(http.MethodGet, "/api/v1/health", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected 200, got %d", w.Code)
	}
}

func TestRouter_Auth_LoginAndProtectedRoutes(t *testing.T) {
	params := setupTestRouter()
	r := deliveryHttp.SetupRouter(*params)

	// 1. Unauthorized access to protected route
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/users", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Errorf("expected 401 unauthorized, got %d", w.Code)
	}

	// 2. Login with valid seed credentials
	loginBody, _ := json.Marshal(map[string]string{
		"username": "kaprodi@universitas.ac.id",
		"password": "password123",
	})
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBuffer(loginBody))
	req.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 login success, got %d: %s", w.Code, w.Body.String())
	}

	var loginResp struct {
		Success bool `json:"success"`
		Data    struct {
			Tokens struct {
				AccessToken string `json:"access_token"`
			} `json:"tokens"`
		} `json:"data"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &loginResp)
	token := loginResp.Data.Tokens.AccessToken
	if token == "" {
		t.Fatalf("expected access token from login, got empty")
	}

	// 3. Access /auth/me with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /auth/me, got %d: %s", w.Code, w.Body.String())
	}

	// 4. Access /users/roles with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/users/roles", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /users/roles, got %d: %s", w.Code, w.Body.String())
	}

	// 5. Access /users list with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/users", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /users, got %d: %s", w.Code, w.Body.String())
	}

	// 6. Access /ref/academic-periods with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/ref/academic-periods", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /ref/academic-periods, got %d: %s", w.Code, w.Body.String())
	}

	// 7. Access /ref/courses with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/ref/courses", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /ref/courses, got %d: %s", w.Code, w.Body.String())
	}

	// 8. Test Public Complaint Submission & Tracking
	student := jsonRequest(t, r, "/api/v1/auth/register", "", map[string]any{"nama_lengkap": "Mahasiswa Uji", "email": "student@example.test", "password": "student-password"}, 201)
	studentAccess := student["data"].(map[string]any)["tokens"].(map[string]any)["access_token"].(string)
	grant := jsonRequest(t, r, "/api/v1/aduan/permit", studentAccess, nil, 200)
	permit := grant["data"].(map[string]any)["permit_token"].(string)
	complaintBody, _ := json.Marshal(map[string]interface{}{
		"kategori":    "FASILITAS",
		"judul":       "Lampu Ruang 301 Mati",
		"isi_aduan":   "Lampu di depan proyektor tidak menyala saat perkuliahan",
		"is_sensitif": false, "permit_token": permit,
	})
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/public/complaints", bytes.NewBuffer(complaintBody))
	req.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201 for public complaint, got %d: %s", w.Code, w.Body.String())
	}

	var pubResp struct {
		Data struct {
			KodeTiket string `json:"kode_tiket"`
		} `json:"data"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &pubResp)
	ticket := pubResp.Data.KodeTiket
	if ticket == "" {
		t.Fatalf("expected non-empty ticket code")
	}

	// Public Track Complaint
	trackBody, _ := json.Marshal(map[string]string{"ticket": ticket})
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/public/complaints/track", bytes.NewReader(trackBody))
	req.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for tracking complaint, got %d: %s", w.Code, w.Body.String())
	}

	// 9. Access /complaints with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/complaints", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /complaints, got %d: %s", w.Code, w.Body.String())
	}

	// 10. Access /surveys with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/surveys", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /surveys, got %d: %s", w.Code, w.Body.String())
	}

	// 11. Access /publications with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/publications", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /publications, got %d: %s", w.Code, w.Body.String())
	}

	// 12. Access /trips with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/trips", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /trips, got %d: %s", w.Code, w.Body.String())
	}

	// 13. Access /rka with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/rka", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /rka, got %d: %s", w.Code, w.Body.String())
	}

	// 14. Access /rps with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/rps", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /rps, got %d: %s", w.Code, w.Body.String())
	}

	// 15. Access /evaluations with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/evaluations", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /evaluations, got %d: %s", w.Code, w.Body.String())
	}

	// 16. Access /dashboard/stats with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/dashboard/stats", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /dashboard/stats, got %d: %s", w.Code, w.Body.String())
	}

	// 17. Access /notifications with Bearer token
	req, _ = http.NewRequest(http.MethodGet, "/api/v1/notifications", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("expected 200 for /notifications, got %d: %s", w.Code, w.Body.String())
	}
}

func TestRouter_RBAC_StudentRestricted(t *testing.T) {
	params := setupTestRouter()
	r := deliveryHttp.SetupRouter(*params)

	// 1. Register a student trying to escalate role to KAPRODI
	regBody, _ := json.Marshal(map[string]interface{}{
		"nama_lengkap": "Budi Mahasiswa",
		"email":        "budi@mahasiswa.ac.id",
		"password":     "password123",
		"roles":        []string{"KAPRODI"}, // Should be ignored; strictly MAHASISWA
	})
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/auth/register", bytes.NewBuffer(regBody))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201 created, got %d: %s", w.Code, w.Body.String())
	}

	var regResp struct {
		Data struct {
			Tokens struct {
				AccessToken string `json:"access_token"`
			} `json:"tokens"`
			User struct {
				ActiveRole string   `json:"active_role"`
				Roles      []string `json:"roles"`
			} `json:"user"`
		} `json:"data"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &regResp)
	mhsToken := regResp.Data.Tokens.AccessToken
	if regResp.Data.User.ActiveRole != "MAHASISWA" {
		t.Errorf("expected active role MAHASISWA, got %s", regResp.Data.User.ActiveRole)
	}

	// 2. Mahasiswa cannot access Kaprodi/Staff-only endpoints (Expect 403)
	forbiddenEndpoints := []struct {
		method string
		url    string
	}{
		{http.MethodGet, "/api/v1/dashboard/stats"},
		{http.MethodPost, "/api/v1/rps/sub-1/ratify"},
		{http.MethodPost, "/api/v1/rps/reviews/review-1/cancel"},
		{http.MethodPost, "/api/v1/trips/trip-1/approve"},
		{http.MethodPost, "/api/v1/admin/user-roles"},
		{http.MethodGet, "/api/v1/admin/audit-logs"},
		{http.MethodGet, "/api/v1/rka"},
		{http.MethodGet, "/api/v1/complaints"},
		{http.MethodGet, "/api/v1/surveys"},
	}

	for _, ep := range forbiddenEndpoints {
		req, _ = http.NewRequest(ep.method, ep.url, nil)
		req.Header.Set("Authorization", "Bearer "+mhsToken)
		w = httptest.NewRecorder()
		r.ServeHTTP(w, req)

		if w.Code != http.StatusForbidden {
			t.Errorf("expected 403 Forbidden for Mahasiswa on %s %s, got %d", ep.method, ep.url, w.Code)
		}
	}

	// 3. Mahasiswa CAN access permit request
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/complaints/permit", nil)
	req.Header.Set("Authorization", "Bearer "+mhsToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code == http.StatusForbidden {
		t.Errorf("Mahasiswa should NOT get 403 on /complaints/permit, got %d", w.Code)
	}
}

func TestRouter_Publication_RBAC_And_StatusUpdate(t *testing.T) {
	params := setupTestRouter()
	r := deliveryHttp.SetupRouter(*params)

	// 1. Login as Kaprodi (active role KAPRODI)
	loginBody, _ := json.Marshal(map[string]string{
		"username": "kaprodi@universitas.ac.id",
		"password": "password123",
	})
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBuffer(loginBody))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	var loginResp struct {
		Data struct {
			Tokens struct {
				AccessToken string `json:"access_token"`
			} `json:"tokens"`
		} `json:"data"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &loginResp)
	kaprodiToken := loginResp.Data.Tokens.AccessToken

	// Kaprodi can monitor publications, reviews, and recap
	for _, url := range []string{"/api/v1/publications", "/api/v1/publications/reviews", "/api/v1/publications/recap"} {
		req, _ = http.NewRequest(http.MethodGet, url, nil)
		req.Header.Set("Authorization", "Bearer "+kaprodiToken)
		w = httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Errorf("expected 200 for Kaprodi GET %s, got %d", url, w.Code)
		}
	}

	// Kaprodi cannot mutate status, verify its contents, or create a publication
	kaprodiForbidden := []struct {
		method string
		url    string
	}{
		{http.MethodPost, "/api/v1/publications"},
		{http.MethodPatch, "/api/v1/publications/pub-1/status"},
		{http.MethodPost, "/api/v1/publications/pub-1/stages"},
		{http.MethodPost, "/api/v1/publications/pub-1/verify"},
	}
	// Akun ini hanya memegang peran Kaprodi; Kaprodi yang juga Dosen boleh melakukannya sebagai Dosen.
	users := repository.NewMemoryUserRepository()
	only, err := users.FindByID("a0000000-0000-0000-0000-000000000001")
	if err != nil {
		t.Fatal(err)
	}
	monitor := *only
	monitor.Roles, monitor.ActiveRole = []model.Role{model.RoleKaprodi}, model.RoleKaprodi
	if _, err = users.Update(monitor.ID, &monitor); err != nil {
		t.Fatal(err)
	}
	soloParams := setupTestRouter()
	soloParams.AuthHandler = handler.NewAuthHandler(usecase.NewAuthUsecase(users, soloParams.Config))
	solo := deliveryHttp.SetupRouter(*soloParams)
	_, session := callProfile(t, solo, http.MethodPost, "/auth/role-session", "", `{"role":"KAPRODI"}`)
	soloToken := session["tokens"].(map[string]any)["access_token"].(string)
	for _, ep := range kaprodiForbidden {
		req, _ = http.NewRequest(ep.method, ep.url, nil)
		req.Header.Set("Authorization", "Bearer "+soloToken)
		w = httptest.NewRecorder()
		solo.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Errorf("expected 403 Forbidden for Kaprodi on %s %s, got %d", ep.method, ep.url, w.Code)
		}
	}

	// 2. Register Mahasiswa and publish + update status + assign internal reviewer
	regBody, _ := json.Marshal(map[string]interface{}{
		"nama_lengkap": "Sari Mahasiswa",
		"email":        "sari@mahasiswa.ac.id",
		"password":     "password123",
	})
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/auth/register", bytes.NewBuffer(regBody))
	req.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	var regResp struct {
		Data struct {
			Tokens struct {
				AccessToken string `json:"access_token"`
			} `json:"tokens"`
		} `json:"data"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &regResp)
	mhsToken := regResp.Data.Tokens.AccessToken

	createBody, _ := json.Marshal(map[string]interface{}{
		"judul":         "Implementasi Audit Sistem",
		"tipe":          "JURNAL",
		"tipe_pencatat": "MAHASISWA",
		"tahun_terbit":  2025,
		"verifikator_id": "dosen-pembimbing-1",
		"authors": []map[string]any{
			{"nama_penulis": "Sari Mahasiswa", "tipe_penulis": "MAHASISWA", "peran": "PENULIS_PERTAMA", "urutan": 1},
			{"user_id": "dosen-pembimbing-1", "nama_penulis": "Dr. Pembimbing", "tipe_penulis": "DOSEN", "peran": "PEMBIMBING", "urutan": 2},
		},
	})
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/publications", bytes.NewBuffer(createBody))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+mhsToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201 for mahasiswa create publication, got %d: %s", w.Code, w.Body.String())
	}
	var pubResp struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &pubResp)

	// Only the designated academic role assigns an independent internal reviewer.
	revBody, _ := json.Marshal(map[string]string{
		"reviewer_id":   "dosen-rev-1",
		"reviewer_nama": "Dr. Reviewer",
	})
	jsonRequest(t, r, "/api/v1/publications/"+pubResp.Data.ID+"/reviews", mhsToken, map[string]string{"reviewer_id": "dosen-rev-1"}, 403)
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/publications/"+pubResp.Data.ID+"/reviews", bytes.NewBuffer(revBody))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+kaprodiToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201 for assigning internal reviewer, got %d: %s", w.Code, w.Body.String())
	}

	// Naskah yang masih direview internal belum boleh diajukan
	statusURL := "/api/v1/publications/" + pubResp.Data.ID + "/status"
	inReview, _ := json.Marshal(map[string]string{"status": "DIAJUKAN", "bukti": "Bukti_Submit.pdf"})
	req, _ = http.NewRequest(http.MethodPatch, statusURL, bytes.NewBuffer(inReview))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+mhsToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 while internal review is running, got %d: %s", w.Code, w.Body.String())
	}
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/publications", bytes.NewBuffer(createBody))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+mhsToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	_ = json.Unmarshal(w.Body.Bytes(), &pubResp)

	// Mahasiswa updates publication status directly to DIAJUKAN
	statusBody, _ := json.Marshal(map[string]string{
		"status":  "DIAJUKAN",
		"catatan": "Sudah submit ke jurnal",
		"bukti":   "Bukti_Submit.pdf",
	})
	req, _ = http.NewRequest(http.MethodPatch, "/api/v1/publications/"+pubResp.Data.ID+"/status", bytes.NewBuffer(statusBody))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+mhsToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for mahasiswa updating status, got %d: %s", w.Code, w.Body.String())
	}

	// Mahasiswa cannot verify their own publication
	req, _ = http.NewRequest(http.MethodPost, "/api/v1/publications/"+pubResp.Data.ID+"/verify", nil)
	req.Header.Set("Authorization", "Bearer "+mhsToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusForbidden {
		t.Errorf("expected 403 Forbidden when mahasiswa verifies publication, got %d", w.Code)
	}
}

func jsonRequest(t *testing.T, r http.Handler, path, token string, data any, want int) map[string]any {
	t.Helper()
	body, err := json.Marshal(data)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != want {
		t.Fatalf("%s status %d, expected %d", path, w.Code, want)
	}
	var result map[string]any
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func TestRouter_RoleSessionAndCrossRoleFlow(t *testing.T) {
	params := setupTestRouter()
	r := deliveryHttp.SetupRouter(*params)

	getRoleToken := func(role string) (string, string) {
		resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": role}, http.StatusOK)
		data, _ := resp["data"].(map[string]any)
		userObj, _ := data["user"].(map[string]any)
		tokensObj, _ := data["tokens"].(map[string]any)
		tok, _ := tokensObj["access_token"].(string)
		uid, _ := userObj["id"].(string)
		if tok == "" || uid == "" {
			t.Fatalf("expected non-empty token and user id for role %s", role)
		}
		return tok, uid
	}

	mhsToken, mhsUID := getRoleToken("MAHASISWA")
	verifToken, verifUID := getRoleToken("DOSEN_VERIFIKATOR")
	kaprodiToken, kaprodiUID := getRoleToken("KAPRODI")
	adminToken, adminUID := getRoleToken("ADMIN_PRODI")

	if mhsUID == verifUID || verifUID == kaprodiUID || adminUID == verifUID {
		t.Fatalf("expected distinct persona IDs across roles, got mhs=%s verif=%s kaprodi=%s admin=%s", mhsUID, verifUID, kaprodiUID, adminUID)
	}

	// Mahasiswa creates & submits publication with Dosen Verifikator (verifUID)
	createdResp := jsonRequest(t, r, "/api/v1/publications", mhsToken, map[string]any{
		"judul":                  "Optimasi Query PostgreSQL Berbasis AI",
		"tipe":                   "JURNAL",
		"jenis":                  "JURNAL",
		"nama_jurnal_konferensi": "Jurnal Sistem Informasi Nasional",
		"peringkat":              "SINTA_2",
		"tahun_terbit":           2025,
		"verifikator_id":         verifUID,
		"authors": []map[string]any{
			{"user_id": mhsUID, "nama_penulis": "Rian Pratama", "tipe_penulis": "MAHASISWA", "peran": "PENULIS_PERTAMA", "urutan": 1},
			{"user_id": verifUID, "nama_penulis": "Ir. Hendra Wijaya, M.Sc.", "tipe_penulis": "DOSEN", "peran": "PEMBIMBING", "urutan": 2},
		},
	}, http.StatusCreated)
	pubData, _ := createdResp["data"].(map[string]any)
	pubID, _ := pubData["id"].(string)

	_ = jsonRequest(t, r, "/api/v1/publications/"+pubID+"/submit", mhsToken, map[string]any{"bukti": "https://jurnal.example.test/submit/1"}, http.StatusOK)

	// Dosen Verifikator sees item in verification-queue and verifies it
	req := httptest.NewRequest(http.MethodGet, "/api/v1/publications/verification-queue", nil)
	req.Header.Set("Authorization", "Bearer "+verifToken)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("verification-queue status %d: %s", w.Code, w.Body.String())
	}

	_ = jsonRequest(t, r, "/api/v1/publications/"+pubID+"/verify", verifToken, map[string]any{
		"status":  "TERVERIFIKASI",
		"catatan": "Bukti submit dan naskah valid.",
	}, http.StatusOK)

	// Kaprodi checks recap
	req = httptest.NewRequest(http.MethodGet, "/api/v1/publications/recap", nil)
	req.Header.Set("Authorization", "Bearer "+kaprodiToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("publications/recap status %d: %s", w.Code, w.Body.String())
	}

	// Admin Prodi can update max_upload_mb, rejected on other settings
	putReqBody, _ := json.Marshal(map[string]string{"value": "15"})
	putReq := httptest.NewRequest(http.MethodPut, "/api/v1/admin/settings/max_upload_mb", bytes.NewReader(putReqBody))
	putReq.Header.Set("Content-Type", "application/json")
	putReq.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, putReq)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 when ADMIN_PRODI updates max_upload_mb, got %d: %s", w.Code, w.Body.String())
	}
}

func TestRouter_AllUIRolesAndLanCORS(t *testing.T) {
	params := setupTestRouter()
	r := deliveryHttp.SetupRouter(*params)

	// 1. Local/LAN CORS allows smartphone/LAN private origins in dev/test mode
	corsReq := httptest.NewRequest(http.MethodOptions, "/api/v1/health", nil)
	corsReq.Header.Set("Origin", "http://192.168.56.1:3000")
	corsReq.Header.Set("Access-Control-Request-Method", "GET")
	corsW := httptest.NewRecorder()
	r.ServeHTTP(corsW, corsReq)
	if got := corsW.Header().Get("Access-Control-Allow-Origin"); got != "http://192.168.56.1:3000" {
		t.Fatalf("expected LAN origin http://192.168.56.1:3000 allowed in local mode, got %q (code=%d)", got, corsW.Code)
	}

	// 2. Every internal role selectable in UI Header/Sidebar succeeds on /auth/role-session + dashboard endpoints
	staffDashboardRoles := []string{
		"KAPRODI", "GKM", "ADMIN_PRODI", "DOSEN", "DOSEN_VERIFIKATOR",
		"DOSEN_WALI", "DOSEN_PEMBINA", "KOORDINATOR_KP_PSI_PDLK",
		"KOORDINATOR_KP", "PENGELOLA_ADUAN", "PETUGAS_KEKERASAN",
	}
	for _, role := range staffDashboardRoles {
		resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": role}, http.StatusOK)
		data, _ := resp["data"].(map[string]any)
		tokensObj, _ := data["tokens"].(map[string]any)
		tok, _ := tokensObj["access_token"].(string)

		req := httptest.NewRequest(http.MethodGet, "/api/v1/dashboard/stats", nil)
		req.Header.Set("Authorization", "Bearer "+tok)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 on /dashboard/stats for role %s, got %d: %s", role, w.Code, w.Body.String())
		}
	}

	// Angka tingkat prodi hanya terkirim ke peran yang berwenang memantaunya.
	tokenFor := func(role string) string {
		resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": role}, http.StatusOK)
		data, _ := resp["data"].(map[string]any)
		tokens, _ := data["tokens"].(map[string]any)
		tok, _ := tokens["access_token"].(string)
		return tok
	}
	year := time.Now().Format("2006")
	jsonRequest(t, r, "/api/v1/rka", tokenFor("ADMIN_PRODI"), map[string]any{"tahun_anggaran": year}, http.StatusCreated)
	grant := jsonRequest(t, r, "/api/v1/aduan/permit", tokenFor("MAHASISWA"), nil, http.StatusOK)
	jsonRequest(t, r, "/api/v1/public/aduan", "", map[string]any{
		"permit_token": grant["data"].(map[string]any)["permit_token"],
		"kategori": "FASILITAS", "judul": "Pendingin ruangan rusak", "isi_aduan": "Pendingin ruangan kelas tidak menyala sejak kemarin.",
	}, http.StatusCreated)
	for role, visible := range map[string][]string{
		"KAPRODI":           {"tahun_anggaran_rka", "total_aduan_count"},
		"ADMIN_PRODI":       {"tahun_anggaran_rka"},
		"PENGELOLA_ADUAN":   {"total_aduan_count"},
		"DOSEN_VERIFIKATOR": nil,
		"DOSEN":             nil,
		"GKM":               nil,
	} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/dashboard/stats", nil)
		req.Header.Set("Authorization", "Bearer "+tokenFor(role))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		var body struct {
			Data map[string]any `json:"data"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{"tahun_anggaran_rka", "total_aduan_count"} {
			filled := body.Data[key] != 0.0 && body.Data[key] != ""
			if want := slices.Contains(visible, key); filled != want {
				t.Errorf("%s untuk %s: terisi=%v, seharusnya %v", key, role, filled, want)
			}
		}
	}

	// 3. Student leadership roles (KETUA_KELAS, PENGURUS_HIMPUNAN) can read student publications on /dashboard without 403
	for _, role := range []string{"MAHASISWA", "KETUA_KELAS", "PENGURUS_HIMPUNAN"} {
		resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": role}, http.StatusOK)
		data, _ := resp["data"].(map[string]any)
		tokensObj, _ := data["tokens"].(map[string]any)
		tok, _ := tokensObj["access_token"].(string)

		req := httptest.NewRequest(http.MethodGet, "/api/v1/publications", nil)
		req.Header.Set("Authorization", "Bearer "+tok)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 on /publications for student role %s, got %d: %s", role, w.Code, w.Body.String())
		}
	}
}

func TestProdiRecapEndpointsClosedToDosen(t *testing.T) {
	r := deliveryHttp.SetupRouter(*setupTestRouter())
	resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": "DOSEN"}, http.StatusOK)
	data, _ := resp["data"].(map[string]any)
	tokensObj, _ := data["tokens"].(map[string]any)
	dosenToken, _ := tokensObj["access_token"].(string)
	// Rekap & ekspor tingkat prodi berisi data dosen lain; Dosen memakai rekap miliknya di frontend.
	for _, url := range []string{"/api/v1/publications/recap", "/api/v1/trips/recap", "/api/v1/rps/recap", "/api/v1/publications/recap?format=csv"} {
		req := httptest.NewRequest(http.MethodGet, url, nil)
		req.Header.Set("Authorization", "Bearer "+dosenToken)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("Dosen %s: want 403, got %d", url, w.Code)
		}
	}
}

func TestAuditLogsKaprodiOnly(t *testing.T) {
	r := deliveryHttp.SetupRouter(*setupTestRouter())
	tokenFor := func(role string) string {
		resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": role}, http.StatusOK)
		data, _ := resp["data"].(map[string]any)
		tokensObj, _ := data["tokens"].(map[string]any)
		tok, _ := tokensObj["access_token"].(string)
		return tok
	}
	for role, want := range map[string]int{"KAPRODI": http.StatusOK, "ADMIN_PRODI": http.StatusForbidden} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/audit-logs", nil)
		req.Header.Set("Authorization", "Bearer "+tokenFor(role))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s audit-logs: want %d, got %d", role, want, w.Code)
		}
	}
}

func TestExportRenderTurnsOwnRecapIntoFiles(t *testing.T) {
	r := deliveryHttp.SetupRouter(*setupTestRouter())
	resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": "DOSEN"}, http.StatusOK)
	data, _ := resp["data"].(map[string]any)
	tokensObj, _ := data["tokens"].(map[string]any)
	token, _ := tokensObj["access_token"].(string)

	post := func(tok string, body any) *httptest.ResponseRecorder {
		raw, _ := json.Marshal(body)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/exports/render", bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		if tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}
	rows := [][]string{{"Rekap RPS Saya"}, {"KODE MK", "STATUS"}, {"SI201", "DISAHKAN"}}
	for format, wantType := range map[string]string{"xlsx": "spreadsheetml", "pdf": "application/pdf"} {
		w := post(token, map[string]any{"format": format, "filename": "Rekap RPS/Saya!", "rows": rows})
		if w.Code != http.StatusOK || !strings.Contains(w.Header().Get("Content-Type"), wantType) {
			t.Fatalf("%s: status %d type %q", format, w.Code, w.Header().Get("Content-Type"))
		}
		if !strings.Contains(w.Header().Get("Content-Disposition"), `"rekap-rps-saya.`+format+`"`) {
			t.Fatalf("%s: unsafe filename %q", format, w.Header().Get("Content-Disposition"))
		}
	}
	if w := post("", map[string]any{"format": "pdf", "rows": rows}); w.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous export: want 401, got %d", w.Code)
	}
	if w := post(token, map[string]any{"format": "exe", "rows": rows}); w.Code != http.StatusBadRequest {
		t.Fatalf("bad format: want 400, got %d", w.Code)
	}
	if w := post(token, map[string]any{"format": "pdf", "rows": [][]string{}}); w.Code != http.StatusBadRequest {
		t.Fatalf("empty rows: want 400, got %d", w.Code)
	}
}

func TestOnlyAdminProdiReachesKaprodiReplacement(t *testing.T) {
	r := deliveryHttp.SetupRouter(*setupTestRouter())
	put := func(role, body string) int {
		resp := jsonRequest(t, r, "/api/v1/auth/role-session", "", map[string]string{"role": role}, http.StatusOK)
		tok := resp["data"].(map[string]any)["tokens"].(map[string]any)["access_token"].(string)
		req := httptest.NewRequest(http.MethodPut, "/api/v1/admin/kaprodi", strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+tok)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w.Code
	}
	for _, role := range []string{"KAPRODI", "GKM", "DOSEN", "MAHASISWA"} {
		if code := put(role, `{"user_id":"a0000000-0000-0000-0000-000000000002"}`); code != http.StatusForbidden {
			t.Errorf("%s: want 403, got %d", role, code)
		}
	}
	if code := put("ADMIN_PRODI", `{}`); code != http.StatusBadRequest {
		t.Errorf("empty choice: want 400, got %d", code)
	}
}

func TestKaprodiDecidesOwnTripButNotItsEvidence(t *testing.T) {
	r := deliveryHttp.SetupRouter(*setupTestRouter())
	call := func(method, path, tok string, body any) (int, map[string]any) {
		raw, _ := json.Marshal(body)
		req := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(string(raw)))
		req.Header.Set("Authorization", "Bearer "+tok)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		var out map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		data, _ := out["data"].(map[string]any)
		return w.Code, data
	}
	token := func(data map[string]any) string {
		tokens, _ := data["tokens"].(map[string]any)
		tok, _ := tokens["access_token"].(string)
		return tok
	}
	// Satu akun, dua peran: mengajukan sebagai Dosen, memutuskan sebagai Kaprodi.
	as := func(email, role string) string {
		_, login := call(http.MethodPost, "/auth/login", "", map[string]string{"username": email, "password": "password123"})
		code, switched := call(http.MethodPost, "/auth/switch-role", token(login), map[string]string{"role": role})
		if code != http.StatusOK {
			t.Fatalf("%s as %s: %d", email, role, code)
		}
		return token(switched)
	}
	submit := func(tok string) string {
		code, trip := call(http.MethodPost, "/trips", tok, map[string]any{
			"tujuan": "Medan", "keperluan": "Rapat koordinasi kurikulum", "sumber_dana": "MANDIRI",
			"tanggal_berangkat": time.Now().AddDate(0, 0, 10).Format("2006-01-02"),
			"tanggal_kembali":   time.Now().AddDate(0, 0, 12).Format("2006-01-02"),
			"costs": []map[string]any{
				{"komponen": "TRANSPORTASI", "nominal_estimasi": 1000000}, {"komponen": "AKOMODASI", "nominal_estimasi": 500000},
				{"komponen": "UANG_HARIAN", "nominal_estimasi": 300000},
			},
		})
		id, _ := trip["id"].(string)
		if code != http.StatusCreated || id == "" {
			t.Fatalf("create trip: %d %v", code, trip)
		}
		if code, _ := call(http.MethodPost, "/trips/"+id+"/submit", tok, nil); code != http.StatusOK {
			t.Fatalf("submit trip: %d", code)
		}
		return id
	}
	decision := map[string]string{"status": "DISETUJUI", "nomor_surat_tugas": "ST/001/2026"}

	id := submit(as("kaprodi@univ.ac.id", "DOSEN"))
	kaprodi := as("kaprodi@univ.ac.id", "KAPRODI")
	if code, _ := call(http.MethodPost, "/trips/"+id+"/approve", kaprodi, decision); code != http.StatusOK {
		t.Fatalf("Kaprodi must be able to approve their own trip, got %d", code)
	}
	if _, trip := call(http.MethodGet, "/trips/"+id, kaprodi, nil); trip["status"] != "DISETUJUI_KAPRODI" || trip["disetujui_oleh"] != "a0000000-0000-0000-0000-000000000001" {
		t.Fatalf("decision not recorded: %v by %v", trip["status"], trip["disetujui_oleh"])
	}
	if code, _ := call(http.MethodPost, "/trips/"+id+"/approve", kaprodi, decision); code != http.StatusForbidden {
		t.Errorf("a decided trip cannot be decided again, got %d", code)
	}
	if code, _ := call(http.MethodPost, "/trips/"+id+"/confirm", kaprodi, map[string]any{"lengkap": true}); code != http.StatusForbidden {
		t.Errorf("evidence of an own trip stays with Admin Prodi, got %d", code)
	}

	dosen := as("dosen@univ.ac.id", "DOSEN")
	if code, _ := call(http.MethodPost, "/trips/"+submit(dosen)+"/approve", dosen, decision); code != http.StatusForbidden {
		t.Errorf("a lecturer still cannot approve their own trip, got %d", code)
	}
}
