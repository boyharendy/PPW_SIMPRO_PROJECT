package http_test

import (
	"net/http"
	"testing"
	"time"

	"simpro-backend/internal/model"
)

// Pengingat masa berlaku dikirim staf prodi dari halaman Rekap & Masa Berlaku,
// hanya untuk sertifikat terverifikasi yang segera kedaluwarsa, dan hanya sekali.
func TestModul6_PengingatKedaluwarsaSertifikat(t *testing.T) {
	r, secret := setupModul16Router(t)
	owner := makeUserToken(t, secret, "u-test", model.RoleMahasiswa)
	verifikator := makeRoleToken(t, secret, model.RoleDosenVerifikator)
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)

	w := doJSONReq(r, http.MethodPost, "/api/v1/sertifikat", owner, map[string]interface{}{
		"kategori": "BAHASA", "jenis_sertifikasi": "TOEIC", "nomor_sertifikat": "TO-PENGINGAT-1", "tanggal_terbit": "2024-05-01",
		"tanggal_kedaluwarsa": time.Now().In(model.WIB).AddDate(0, 0, 10).Format("2006-01-02"),
		"angkatan":            2023, "status": "MENUNGGU",
		"berkas_url": "data:application/pdf;base64,JVBERi0xLjQK", "berkas_nama": "toeic.pdf",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create certificate expected 201, got %d: %s", w.Code, w.Body.String())
	}
	var cert model.StudentCertificate
	decodeData(t, w, &cert)
	if !cert.IsSegeraKedaluwarsa || cert.IsKedaluwarsa {
		t.Fatalf("sertifikat yang berakhir 10 hari lagi harus ditandai segera kedaluwarsa, got %+v", cert)
	}

	path := "/api/v1/sertifikat/" + cert.ID + "/pengingat"
	if w := doJSONReq(r, http.MethodPost, path, kaprodi, nil); w.Code != http.StatusConflict {
		t.Fatalf("pengingat sebelum terverifikasi expected 409, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/sertifikat/"+cert.ID+"/verify", verifikator, map[string]string{"status": "TERVERIFIKASI"}); w.Code != http.StatusOK {
		t.Fatalf("verify certificate expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if w := doJSONReq(r, http.MethodPost, path, owner, nil); w.Code != http.StatusForbidden {
		t.Fatalf("mahasiswa mengirim pengingat expected 403, got %d", w.Code)
	}
	w = doJSONReq(r, http.MethodPost, path, kaprodi, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("pengingat expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var sent model.StudentCertificate
	decodeData(t, w, &sent)
	if !sent.NotifikasiKedaluwarsaTerkirim || sent.TanggalNotifikasiKedaluwarsa == nil {
		t.Fatalf("pengingat harus tercatat, got %+v", sent)
	}
	if w := doJSONReq(r, http.MethodPost, path, verifikator, nil); w.Code != http.StatusConflict {
		t.Fatalf("pengingat kedua expected 409, got %d", w.Code)
	}
	if w := doJSONReq(r, http.MethodPost, "/api/v1/sertifikat/tidak-ada/pengingat", kaprodi, nil); w.Code != http.StatusNotFound {
		t.Fatalf("pengingat sertifikat yang tidak ada expected 404, got %d", w.Code)
	}
}

// Daftar kelas binaan untuk form sesi memakai identitas yang sama dengan saat sesi disimpan.
func TestModul1_KelasBinaanDosenWali(t *testing.T) {
	r, secret := setupModul16Router(t)
	const waliA = "33333333-3333-4333-8333-333333333333"
	kaprodi := makeRoleToken(t, secret, model.RoleKaprodi)
	kelasBinaan := func(token string) []string {
		t.Helper()
		w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/kelas-binaan", token, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("kelas binaan expected 200, got %d: %s", w.Code, w.Body.String())
		}
		var list []string
		decodeData(t, w, &list)
		return list
	}

	for _, role := range []model.Role{model.RoleMahasiswa, model.RoleKetuaKelas, model.RoleKaprodi} {
		if w := doJSONReq(r, http.MethodGet, "/api/v1/perwalian/kelas-binaan", makeRoleToken(t, secret, role), nil); w.Code != http.StatusForbidden {
			t.Fatalf("%s membaca kelas binaan expected 403, got %d", role, w.Code)
		}
	}
	tokenA := makeUserToken(t, secret, waliA, model.RoleDosenWali)
	if got := kelasBinaan(tokenA); len(got) != 0 {
		t.Fatalf("sebelum ditugaskan tidak ada kelas binaan, got %v", got)
	}
	if w := doJSONReq(r, http.MethodPatch, "/api/v1/perwalian/kelas/pw-2/dosen-wali", kaprodi, map[string]string{
		"dosen_wali_id": waliA, "dosen_wali_nama": "Wali A",
	}); w.Code != http.StatusOK {
		t.Fatalf("assign dosen wali expected 200, got %d: %s", w.Code, w.Body.String())
	}
	if got := kelasBinaan(tokenA); len(got) != 1 || got[0] != "SI-2023-B" {
		t.Fatalf("kelas binaan wali A expected [SI-2023-B], got %v", got)
	}
	// Akun tanpa ID UUID tidak dikenali sebagai pemilik sesi, jadi tidak ditawari kelas.
	if got := kelasBinaan(makeRoleToken(t, secret, model.RoleDosenWali)); len(got) != 0 {
		t.Fatalf("akun tanpa UUID expected tanpa kelas binaan, got %v", got)
	}
}
