package repository_test

import (
	"encoding/json"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

// fakeStore answers Select from canned JSON per table and records inserts.
type fakeStore struct {
	rows     map[string]string
	params   map[string]map[string]string
	inserted map[string]any
}

func (f *fakeStore) Select(table string, params map[string]string, dest any) error {
	if f.params == nil {
		f.params = map[string]map[string]string{}
	}
	f.params[table] = params
	return json.Unmarshal([]byte(f.rows[table]), dest)
}
func (f *fakeStore) Count(string, map[string]string) (int, error) { return 0, nil }
func (f *fakeStore) Insert(table string, body any, _ any) error {
	if f.inserted == nil {
		f.inserted = map[string]any{}
	}
	f.inserted[table] = body
	return nil
}
func (f *fakeStore) Update(string, map[string]string, any, any) error { return nil }
func (f *fakeStore) Delete(string, map[string]string) error           { return nil }
func (f *fakeStore) RPC(string, any, any) error                       { return nil }

func TestSupabaseAdminRepositoryUsesRealUserRoleColumns(t *testing.T) {
	store := &fakeStore{rows: map[string]string{
		"profiles":   `[{"id":"u1","nama_lengkap":"Ir. Hendra","email":"h@x","is_active":true},{"id":"u2","nama_lengkap":"Rian","email":"r@x","is_active":true}]`,
		"user_roles": `[{"id":"r1","user_id":"u1","role":"DOSEN","penanganan_kekerasan":false},{"id":"r2","user_id":"u1","role":"GKM","penanganan_kekerasan":false},{"id":"r3","user_id":"u2","role":"MAHASISWA","penanganan_kekerasan":false}]`,
	}}
	repo := repository.NewSupabaseAdminRepository(store)

	if err := repo.AssignUserRole(&model.UserRoleAssignment{UserID: "u1", NamaLengkap: "Ir. Hendra", Email: "h@x", Role: "GKM"}); err != nil {
		t.Fatal(err)
	}
	body, _ := json.Marshal(store.inserted["user_roles"])
	var sent map[string]any
	_ = json.Unmarshal(body, &sent)
	for _, col := range []string{"nama_lengkap", "email", "created_at"} {
		if _, ok := sent[col]; ok {
			t.Fatalf("user_roles has no %s column, payload %s", col, body)
		}
	}
	if sent["user_id"] != "u1" || sent["role"] != "GKM" {
		t.Fatalf("payload %s", body)
	}

	roles, err := repo.GetUserRoles()
	if err != nil {
		t.Fatal(err)
	}
	if store.params["user_roles"]["select"] == "*" || roles[0].NamaLengkap != "Ir. Hendra" {
		t.Fatalf("names must come from profiles: %+v", roles[0])
	}

	accounts, err := repo.ListAccounts("hen")
	if err != nil {
		t.Fatal(err)
	}
	if store.params["profiles"]["search"] != "hen" {
		t.Fatalf("search not forwarded: %v", store.params["profiles"])
	}
	if len(accounts) != 2 || len(accounts[0].Roles) != 2 || accounts[0].Roles[0] != "DOSEN" || accounts[1].Roles[0] != "MAHASISWA" {
		t.Fatalf("accounts %+v %+v", accounts[0], accounts[1])
	}
}

func TestSupabaseAuditKeepsRoleChangeDetail(t *testing.T) {
	store := &fakeStore{rows: map[string]string{}}
	repo := repository.NewSupabaseAdminRepository(store)
	err := repo.LogAudit(&model.AuditLog{
		UserID: "admin", Aksi: "SET_ACCOUNT_ROLES", Tabel: "user_roles", RecordID: "u1",
		DataLama: map[string]interface{}{"roles": []string{"DOSEN", "DOSEN_WALI"}, "penanganan_kekerasan": false},
		DataBaru: map[string]interface{}{"nama_lengkap": "Dewi", "roles": []string{"DOSEN", "GKM"}, "ditambah": []string{"GKM"}, "dicabut": []string{"DOSEN_WALI"}, "penanganan_kekerasan": false},
	})
	if err != nil {
		t.Fatal(err)
	}
	inserted, _ := json.Marshal(store.inserted["audit_logs"])
	legacy := `{"id":"old","modul":"user_roles","entitas_id":"u2","aksi":"ASSIGN_ROLE","catatan":"nama_lengkap=Budi; role=GKM"}`
	store.rows["audit_logs"] = "[" + string(inserted) + "," + legacy + "]"

	logs, _, err := repo.GetAuditLogs(10, 0)
	if err != nil || len(logs) != 2 {
		t.Fatalf("read back: %v %d", err, len(logs))
	}
	got := logs[0]
	if got.DataBaru["nama_lengkap"] != "Dewi" || got.DataLama == nil {
		t.Fatalf("detail lost: lama=%v baru=%v", got.DataLama, got.DataBaru)
	}
	js := func(v interface{}) string { b, _ := json.Marshal(v); return string(b) }
	if js(got.DataBaru["ditambah"]) != `["GKM"]` || js(got.DataBaru["dicabut"]) != `["DOSEN_WALI"]` || js(got.DataLama["roles"]) != `["DOSEN","DOSEN_WALI"]` {
		t.Fatalf("role lists wrong: lama=%v baru=%v", got.DataLama, got.DataBaru)
	}
	// Older plain-text notes stay readable.
	if logs[1].DataBaru["catatan"] != "nama_lengkap=Budi; role=GKM" {
		t.Fatalf("legacy note: %v", logs[1].DataBaru)
	}
}
