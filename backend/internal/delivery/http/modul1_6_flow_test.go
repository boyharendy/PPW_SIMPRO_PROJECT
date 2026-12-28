package http_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

// Alur Himpunan: tahap proker mengikuti proposal & LPJ, dan urutan langkah
// dijaga backend (bukan hanya tombol di frontend).
func TestModul1_6_HimpunanProkerFollowsProposalAndLpj(t *testing.T) {
	r, secret := setupModul16Router(t)
	pengurus := makeUserToken(t, secret, "u-pengurus", model.RolePengurusHimpunan)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)

	prokerStatus := func(id string) string {
		w := doJSONReq(r, http.MethodGet, "/api/v1/himpunan/prokers", pengurus, nil)
		var items []map[string]interface{}
		decodeData(t, w, &items)
		for _, it := range items {
			if it["id"] == id {
				s, _ := it["status"].(string)
				return s
			}
		}
		t.Fatalf("proker %s not found", id)
		return ""
	}
	expectCode := func(w interface{ Result() *http.Response }, want int, what string) {
		t.Helper()
		if got := w.Result().StatusCode; got != want {
			t.Fatalf("%s: expected %d, got %d", what, want, got)
		}
	}

	// Status dari form diabaikan: proker baru selalu TERDAFTAR.
	w := doJSONReq(r, http.MethodPost, "/api/v1/himpunan/prokers", pengurus, map[string]interface{}{
		"nama_kegiatan": "Seminar Uji Alur", "tujuan": "Menguji alur", "status": "SELESAI",
	})
	expectCode(w, http.StatusCreated, "create proker")
	var proker map[string]interface{}
	decodeData(t, w, &proker)
	prokerID, _ := proker["id"].(string)
	if s := prokerStatus(prokerID); s != "TERDAFTAR" {
		t.Fatalf("new proker must start TERDAFTAR, got %s", s)
	}

	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals", pengurus, map[string]interface{}{"proker_id": prokerID, "nomor_surat": "001/UJI"}), http.StatusBadRequest, "proposal without file")
	w = doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals", pengurus, map[string]interface{}{"proker_id": prokerID, "nomor_surat": "001/UJI", "berkas_proposal_url": testFile})
	expectCode(w, http.StatusCreated, "create proposal")
	var proposal map[string]interface{}
	decodeData(t, w, &proposal)
	proposalID, _ := proposal["id"].(string)
	if s := prokerStatus(prokerID); s != "PROPOSAL_DIAJUKAN" {
		t.Fatalf("after proposal expected PROPOSAL_DIAJUKAN, got %s", s)
	}
	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals", pengurus, map[string]interface{}{"proker_id": prokerID, "nomor_surat": "002/UJI"}), http.StatusConflict, "second active proposal")
	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs", pengurus, map[string]interface{}{"proposal_id": proposalID}), http.StatusConflict, "LPJ before proposal approval")

	// Nama pengesah diambil dari akun, bukan dari isian kaprodi_nama.
	w = doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals/"+proposalID+"/verify", kaprodi, map[string]interface{}{"action": "APPROVE", "kaprodi_nama": "Nama Palsu"})
	expectCode(w, http.StatusOK, "approve proposal")
	var approved struct {
		AuditTrail []map[string]interface{} `json:"audit_trail"`
	}
	decodeData(t, w, &approved)
	if n := len(approved.AuditTrail); n == 0 || approved.AuditTrail[n-1]["aktor"] != "u-test@univ.ac.id" {
		t.Fatalf("approval actor must come from the account, got %+v", approved.AuditTrail)
	}
	if s := prokerStatus(prokerID); s != "PROPOSAL_DISETUJUI" {
		t.Fatalf("after approval expected PROPOSAL_DISETUJUI, got %s", s)
	}

	tomorrow := time.Now().AddDate(0, 0, 1).Format("2006-01-02")
	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs", pengurus, map[string]interface{}{"proposal_id": proposalID}), http.StatusBadRequest, "LPJ without end date")
	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs", pengurus, map[string]interface{}{"proposal_id": proposalID, "tanggal_pelaksanaan_selesai": tomorrow}), http.StatusBadRequest, "LPJ before the activity ends")

	// Kegiatan selesai 20 hari lalu: tenggat 14 hari, jadi terlambat 6 hari —
	// dihitung server walau klien mengaku tepat waktu.
	selesai := time.Now().AddDate(0, 0, -20).Format("2006-01-02")
	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs", pengurus, map[string]interface{}{"proposal_id": proposalID, "tanggal_pelaksanaan_selesai": selesai}), http.StatusBadRequest, "LPJ without file")
	w = doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs", pengurus, map[string]interface{}{
		"proposal_id":                 proposalID,
		"tanggal_pelaksanaan_selesai": selesai,
		"berkas_lpj_url":              testFile,
		"tenggat_pengumpulan":         "2099-12-31",
		"hari_keterlambatan":          0,
	})
	expectCode(w, http.StatusCreated, "create LPJ")
	var lpj map[string]interface{}
	decodeData(t, w, &lpj)
	lpjID, _ := lpj["id"].(string)
	if lpj["proker_id"] != prokerID {
		t.Fatalf("LPJ must follow the proposal's proker, got %v", lpj["proker_id"])
	}
	if late, _ := lpj["hari_keterlambatan"].(float64); late != 6 {
		t.Fatalf("expected 6 days late computed by server, got %v (tenggat %v)", lpj["hari_keterlambatan"], lpj["tenggat_pengumpulan"])
	}
	if lpj["tenggat_pengumpulan"] != time.Now().AddDate(0, 0, -6).Format("2006-01-02") {
		t.Fatalf("deadline must be end date + 14 days, got %v", lpj["tenggat_pengumpulan"])
	}
	if s := prokerStatus(prokerID); s != "LPJ_DIAJUKAN" {
		t.Fatalf("after LPJ expected LPJ_DIAJUKAN, got %s", s)
	}
	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs", pengurus, map[string]interface{}{"proposal_id": proposalID}), http.StatusConflict, "second active LPJ")

	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/lpjs/"+lpjID+"/verify", kaprodi, map[string]interface{}{"action": "APPROVE"}), http.StatusOK, "approve LPJ")
	if s := prokerStatus(prokerID); s != "SELESAI" {
		t.Fatalf("after LPJ approval expected SELESAI, got %s", s)
	}
	expectCode(doJSONReq(r, http.MethodPost, "/api/v1/himpunan/proposals", pengurus, map[string]interface{}{"proker_id": prokerID, "nomor_surat": "003/UJI"}), http.StatusConflict, "proposal for finished proker")
}

// Satu kelas hanya punya satu laporan per semester.
func TestModul1_6_PerwalianOneReportPerClassPeriod(t *testing.T) {
	r, secret := setupModul16Router(t)
	ketua := makeUserToken(t, secret, "u-ketua-pw2", model.RoleKetuaKelas)
	body := map[string]interface{}{"kelas": "SI-2023-B", "angkatan": 2023, "semester": "GANJIL", "tahun_akademik": "2024/2025", "status": "DRAF"}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketua, body); w.Code != http.StatusConflict {
		t.Fatalf("duplicate class report expected 409, got %d: %s", w.Code, w.Body.String())
	}
	body["semester"] = "GENAP"
	if w := doJSONReq(r, http.MethodPost, "/api/v1/perwalian/kelas", ketua, body); w.Code != http.StatusCreated {
		t.Fatalf("report for another semester expected 201, got %d: %s", w.Code, w.Body.String())
	}
}

// Mahasiswa tidak bisa mendaftar dua kali; pembina hanya menambah anggota UKM binaannya.
func TestModul1_6_UkmMembershipNoDuplicates(t *testing.T) {
	r, secret := setupModul16Router(t)
	owner := makeRoleToken(t, secret, model.RoleMahasiswa) // mem-1 MENUNGGU di ukm-1
	other := makeUserToken(t, secret, "u-other", model.RoleMahasiswa)
	otherPembina := makeUserToken(t, secret, "u-pembina-lain", model.RoleDosenPembina)
	ownPembina := makeUserToken(t, secret, repository.MemoryUkmPembinaID, model.RoleDosenPembina)

	cases := []struct {
		name  string
		token string
		body  map[string]interface{}
		want  int
	}{
		{"pending registration", owner, map[string]interface{}{"ukm_id": "ukm-1"}, http.StatusConflict},
		{"unknown UKM", other, map[string]interface{}{"ukm_id": "ukm-tidak-ada"}, http.StatusNotFound},
		{"missing angkatan", other, map[string]interface{}{"ukm_id": "ukm-1", "mahasiswa_nama": "Mahasiswa Lain"}, http.StatusBadRequest},
		{"first registration", other, map[string]interface{}{"ukm_id": "ukm-1", "mahasiswa_nama": "Mahasiswa Lain", "angkatan": 2023}, http.StatusCreated},
		{"second registration", other, map[string]interface{}{"ukm_id": "ukm-1", "angkatan": 2023}, http.StatusConflict},
		{"pembina of other UKM", otherPembina, map[string]interface{}{"ukm_id": "ukm-1", "mahasiswa_nim": "2300000001", "angkatan": 2023}, http.StatusForbidden},
		{"own pembina", ownPembina, map[string]interface{}{"ukm_id": "ukm-1", "mahasiswa_nim": "2300000001", "angkatan": 2023}, http.StatusCreated},
	}
	for _, tc := range cases {
		if w := doJSONReq(r, http.MethodPost, "/api/v1/ukm/memberships", tc.token, tc.body); w.Code != tc.want {
			t.Fatalf("%s: expected %d, got %d: %s", tc.name, tc.want, w.Code, w.Body.String())
		}
	}
}

// Perubahan kontak & jadwal direktori UKM benar-benar tersimpan.
func TestModul1_6_UkmDirectoryUpdateKeepsContacts(t *testing.T) {
	r, secret := setupModul16Router(t)
	admin := makeRoleToken(t, secret, model.RoleAdminProdi)

	body := map[string]interface{}{
		"nama_ukm":       "UKM Diperbarui",
		"kontak_email":   "ukm.baru@univ.ac.id",
		"kontak_telepon": "0811000222",
		"jadwal_rutin":   "Kamis 16.00",
	}
	if w := doJSONReq(r, http.MethodPut, "/api/v1/ukm/directories/ukm-1", admin, body); w.Code != http.StatusOK {
		t.Fatalf("update directory: expected 200, got %d: %s", w.Code, w.Body.String())
	}
	w := doJSONReq(r, http.MethodGet, "/api/v1/ukm/directories", admin, nil)
	var dirs []map[string]interface{}
	decodeData(t, w, &dirs)
	for _, d := range dirs {
		if d["id"] != "ukm-1" {
			continue
		}
		for key, want := range body {
			if d[key] != want {
				t.Fatalf("%s: expected %v, got %v", key, want, d[key])
			}
		}
		return
	}
	t.Fatal("ukm-1 not found")
}

// requireCode menghentikan test bila kode status respons tidak sesuai.
// testFile: berkas lampiran minimal (PDF kosong) dalam bentuk data URL.
const testFile = "data:application/pdf;base64,JVBERi0xLjQK"

func requireCode(t *testing.T, w *httptest.ResponseRecorder, want int, what string) {
	t.Helper()
	if w.Code != want {
		t.Fatalf("%s: expected %d, got %d: %s", what, want, w.Code, w.Body.String())
	}
}

// Rekap perwalian dihitung per periode, tidak mencampur semester lain.
func TestModul1_6_PerwalianRecapPerPeriod(t *testing.T) {
	r, secret := setupModul16Router(t)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)
	recap := func(query string) map[string]interface{} {
		w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/recap"+query, kaprodi, nil)
		requireCode(t, w, http.StatusOK, "recap "+query)
		var out map[string]interface{}
		decodeData(t, w, &out)
		return out
	}
	all := recap("")["total_laporan_kelas"].(float64)
	if all == 0 {
		t.Fatal("seed data must contain class reports")
	}
	if n := recap("?semester=GENAP&tahun_akademik=2099/2100")["total_laporan_kelas"].(float64); n != 0 {
		t.Fatalf("empty period must report 0 classes, got %v", n)
	}
	if n := recap("?semester=GANJIL&tahun_akademik=2024/2025")["total_laporan_kelas"].(float64); n == 0 || n > all {
		t.Fatalf("period recap must be a subset of all reports, got %v of %v", n, all)
	}
}

// Daftar sertifikat & keanggotaan UKM berisi data pribadi: peran lain ditolak.
func TestModul1_6_PersonalListsRequireRole(t *testing.T) {
	r, secret := setupModul16Router(t)
	pengurus := makeRoleToken(t, secret, model.RolePengurusHimpunan)
	admin := makeRoleToken(t, secret, model.RoleAdminProdi)
	for _, path := range []string{"/api/v1/sertifikat", "/api/v1/ukm/memberships"} {
		requireCode(t, doJSONReq(r, http.MethodGet, path, pengurus, nil), http.StatusForbidden, "PENGURUS_HIMPUNAN "+path)
		requireCode(t, doJSONReq(r, http.MethodGet, path, admin, nil), http.StatusOK, "ADMIN_PRODI "+path)
	}
}

// Nama verifikator yang tersimpan berasal dari akun, bukan isian form.
func TestModul1_6_VerifierNameFromAccount(t *testing.T) {
	r, secret := setupModul16Router(t)
	verifikator := makeRoleToken(t, secret, model.RoleDosenVerifikator)
	w := doJSONReq(r, http.MethodPost, "/api/v1/sertifikat/cert-1/verify", verifikator, map[string]interface{}{"status": "TERVERIFIKASI", "verifikator_nama": "Nama Palsu"})
	if w.Code != http.StatusOK {
		t.Fatalf("verify certificate expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var cert map[string]interface{}
	decodeData(t, w, &cert)
	if cert["diverifikasi_oleh"] != "u-test@univ.ac.id" {
		t.Fatalf("verifier must come from the account, got %v", cert["diverifikasi_oleh"])
	}
}
