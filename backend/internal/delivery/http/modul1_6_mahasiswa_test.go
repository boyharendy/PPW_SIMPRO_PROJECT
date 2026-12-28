package http_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"simpro-backend/internal/config"
	deliveryHttp "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// Router modul 1-6 dengan profil mahasiswa yang sama seperti mode memori lokal
// (repository.MemoryMahasiswaSeed): Rian 2211521010, Budi 220101088, Anisa 230201012.
func setupMahasiswaRouter(t *testing.T) (http.Handler, string) {
	t.Helper()
	cfg := &config.Config{ServerPort: "8080", ServerEnv: "test", APIPrefix: "/api/v1", FrontendURL: "http://localhost:3000",
		JWTSecret: "mahasiswa_test_secret", JWTExpirationHours: 24, JWTRefreshDays: 7}
	akun := usecase.AccountSources{Mahasiswa: repository.NewMemoryMahasiswaDirectory(repository.MemoryMahasiswaSeed()...)}
	r := deliveryHttp.SetupRouter(deliveryHttp.RouterParams{
		Config:             cfg,
		AuthHandler:        handler.NewAuthHandler(tokenAuth{secret: cfg.JWTSecret}),
		HealthHandler:      handler.NewHealthHandler(cfg),
		PerwalianHandler:   handler.NewPerwalianHandler(usecase.NewPerwalianUsecase(repository.NewMemoryPerwalianRepository(), akun)),
		BeasiswaHandler:    handler.NewBeasiswaHandler(usecase.NewBeasiswaUsecase(repository.NewMemoryBeasiswaRepository(), akun)),
		PelanggaranHandler: handler.NewPelanggaranHandler(usecase.NewPelanggaranUsecase(repository.NewMemoryPelanggaranRepository(), akun)),
		UkmHandler:         handler.NewUkmHandler(usecase.NewUkmUsecase(repository.NewMemoryUkmRepository(), akun)),
		StudentDirectory:   repository.NewMemoryStudentDirectory(map[string]string{"u-ketua-pw2": "230201012", "u-budi": violatorNIM}),
	})
	return r, cfg.JWTSecret
}

func TestModul4_PendaftaranUkmMemakaiIdentitasAkun(t *testing.T) {
	r, secret := setupMahasiswaRouter(t)
	budi := makeUserToken(t, secret, "u-budi", model.RoleMahasiswa)
	admin := makeRoleToken(t, secret, model.RoleAdminProdi)

	// Form masih berisi identitas demo: server memakai akun Budi.
	w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships", budi, map[string]interface{}{
		"ukm_id": "ukm-1", "mahasiswa_nim": "220101001", "mahasiswa_nama": "Muhammad Farel", "angkatan": 2030,
	})
	expectStatus(t, w, "pendaftaran mandiri", http.StatusCreated, "")
	var m model.UkmMembership
	decodeData(t, w, &m)
	if m.MahasiswaNIM != violatorNIM || m.MahasiswaNama != "Budi Darmawan" || m.Angkatan != 2022 || m.Status != "MENUNGGU" {
		t.Fatalf("identitas anggota harus mengikuti akun, got %q %q %d %s", m.MahasiswaNIM, m.MahasiswaNama, m.Angkatan, m.Status)
	}

	// Staf yang mendaftarkan: NIM salah ketik ditolak.
	w = doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships", admin, map[string]interface{}{
		"ukm_id": "ukm-1", "mahasiswa_nim": "2302010120", "mahasiswa_nama": "Anisa Putri Maharani",
	})
	expectStatus(t, w, "pendaftaran staf NIM salah", http.StatusBadRequest, "tidak terdaftar sebagai akun mahasiswa")
}

func expectStatus(t *testing.T, w *httptest.ResponseRecorder, label string, code int, want string) {
	t.Helper()
	if w.Code != code || !strings.Contains(w.Body.String(), want) {
		t.Fatalf("%s: expected %d containing %q, got %d: %s", label, code, want, w.Code, w.Body.String())
	}
}

func retentionLogCount(t *testing.T, r http.Handler, token string) int {
	t.Helper()
	w := doJSONReq(r, http.MethodGet, "/api/v1/pelanggaran/retention-logs", token, nil)
	var logs []model.ViolationRetentionLog
	decodeData(t, w, &logs)
	return len(logs)
}

func TestModul3_RetensiTolakMahasiswaAktifDanNIMTanpaData(t *testing.T) {
	r, secret := setupMahasiswaRouter(t)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)

	// Budi (pemilik vio-1) masih AKTIF: hapus permanen ditolak dan datanya tetap ada.
	w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/retention-purge", kaprodi, map[string]string{
		"mahasiswa_nim": violatorNIM, "alasan_status": "LULUS",
	})
	expectStatus(t, w, "purge mahasiswa aktif", http.StatusConflict, "masih berstatus AKTIF")
	w = doJSONReq(r, http.MethodGet, "/api/v1/pelanggaran?nim="+violatorNIM, kaprodi, nil)
	var list []model.StudentViolation
	decodeData(t, w, &list)
	if len(list) == 0 {
		t.Fatal("data pelanggaran mahasiswa aktif tidak boleh terhapus")
	}

	// NIM tanpa data pelanggaran (salah ketik): 404, tidak ada log retensi palsu.
	before := retentionLogCount(t, r, kaprodi)
	w = doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran/retention-purge", kaprodi, map[string]string{
		"mahasiswa_nim": "2299000099", "alasan_status": "LULUS",
	})
	expectStatus(t, w, "purge NIM tanpa data", http.StatusNotFound, "tidak ada data pelanggaran")
	if after := retentionLogCount(t, r, kaprodi); after != before {
		t.Fatalf("log retensi tidak boleh bertambah saat tidak ada yang dihapus: %d -> %d", before, after)
	}
}

func TestModul2_3_NIMHarusAkunMahasiswaYangBenar(t *testing.T) {
	r, secret := setupMahasiswaRouter(t)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)
	admin := makeRoleToken(t, secret, model.RoleAdminProdi)
	kasus := func(nim, nama string) map[string]interface{} {
		return map[string]interface{}{"mahasiswa_nim": nim, "mahasiswa_nama": nama, "angkatan": 2030,
			"judul_kasus": "Uji", "dasar_keputusan": "BA-01", "total_jam_sanksi": 4}
	}

	w := doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran", kaprodi, kasus("2201010999", "Budi Darmawan"))
	expectStatus(t, w, "kasus NIM tidak terdaftar", http.StatusBadRequest, "tidak terdaftar sebagai akun mahasiswa")
	w = doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran", kaprodi, kasus(violatorNIM, "Sinta Dewi"))
	expectStatus(t, w, "kasus nama beda", http.StatusBadRequest, "tercatat: Budi Darmawan")
	w = doJSONReq(r, http.MethodPost, "/api/v1/pelanggaran", kaprodi, kasus(violatorNIM, "budi darmawan"))
	expectStatus(t, w, "kasus cocok", http.StatusCreated, "")
	var v model.StudentViolation
	decodeData(t, w, &v)
	if v.MahasiswaNama != "Budi Darmawan" || v.Angkatan != 2022 {
		t.Fatalf("nama dan angkatan kasus harus mengikuti akun, got %q %d", v.MahasiswaNama, v.Angkatan)
	}

	penerima := func(nim, nama string) map[string]interface{} {
		return map[string]interface{}{"mahasiswa_nim": nim, "mahasiswa_nama": nama, "angkatan": 2030,
			"jenis_beasiswa": "KIP-K", "periode": "2026/2027", "kewajiban_jam": 20}
	}
	w = doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/recipients", admin, penerima("2302010120", "Anisa Putri Maharani"))
	expectStatus(t, w, "penerima NIM tidak terdaftar", http.StatusBadRequest, "tidak terdaftar sebagai akun mahasiswa")
	w = doJSONReq(r, http.MethodPost, "/api/v1/beasiswa/recipients", admin, penerima("230201012", "Anisa Putri Maharani"))
	expectStatus(t, w, "penerima cocok", http.StatusCreated, "")
}

func TestModul1_KetuaKelasHanyaUntukKelasSendiri(t *testing.T) {
	r, secret := setupMahasiswaRouter(t)
	ketua := makeUserToken(t, secret, "u-ketua-pw2", model.RoleKetuaKelas) // ketua pw-2 (SI-2023-B)
	laporan := func(kelas string) map[string]interface{} {
		return map[string]interface{}{"kelas": kelas, "semester": "GENAP", "tahun_akademik": "2024/2025", "status": "DRAF"}
	}

	w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketua, laporan("SI-2023-A"))
	expectStatus(t, w, "laporan kelas lain", http.StatusBadRequest, "Ketua Kelas SI-2023-B")
	w = doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketua, laporan("SI-2023-B"))
	expectStatus(t, w, "laporan kelas sendiri", http.StatusCreated, "")
}
