package repository_test

import (
	"errors"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type lecturerStore struct {
	fakeStore
	roleErr error
	deleted string
}

func (s *lecturerStore) Insert(table string, body any, dest any) error {
	if table == "user_roles" && s.roleErr != nil {
		return s.roleErr
	}
	return s.fakeStore.Insert(table, body, dest)
}

func (s *lecturerStore) Delete(table string, params map[string]string) error {
	s.deleted = table + ":" + params["id"]
	return nil
}

func TestSupabaseCreateLecturer(t *testing.T) {
	newStore := func() *lecturerStore {
		return &lecturerStore{fakeStore: fakeStore{rows: map[string]string{"simpro_lecturers": `[{"id":"d1","nama_lengkap":"Dr. Ahmad"}]`}}}
	}

	store := newStore()
	created, err := repository.NewSupabaseReferenceRepository(store).CreateLecturer(&model.Lecturer{Nama: " Dr. Budi "})
	if err != nil || created.Nama != "Dr. Budi" {
		t.Fatalf("created %+v, err %v", created, err)
	}
	if _, ok := store.inserted["users"]; ok {
		t.Fatal("tabel users tidak ada di Supabase")
	}
	profile, _ := store.inserted["profiles"].(map[string]interface{})
	if profile["id"] != created.ID || profile["nomor_induk"] == nil || profile["tipe_pengguna"] != "DOSEN" || profile["tipe_akun"] != "dosen" {
		t.Fatalf("profil tidak lengkap: %v", profile)
	}
	role, _ := store.inserted["user_roles"].(map[string]interface{})
	if role["user_id"] != created.ID || role["role"] != "DOSEN" {
		t.Fatalf("peran dosen tidak dibuat: %v", role)
	}

	// Nama yang sudah ada dipakai ulang, tidak membuat profil ganda.
	store = newStore()
	same, err := repository.NewSupabaseReferenceRepository(store).CreateLecturer(&model.Lecturer{Nama: "dr. ahmad"})
	if err != nil || same.ID != "d1" || len(store.inserted) != 0 {
		t.Fatalf("duplikat: %+v, err %v, inserted %v", same, err, store.inserted)
	}

	// Profil tanpa peran tidak boleh tertinggal.
	store = newStore()
	store.roleErr = errors.New("ditolak")
	if _, err = repository.NewSupabaseReferenceRepository(store).CreateLecturer(&model.Lecturer{Nama: "Dr. Citra"}); err == nil || store.deleted == "" {
		t.Fatalf("err %v, deleted %q", err, store.deleted)
	}
}
