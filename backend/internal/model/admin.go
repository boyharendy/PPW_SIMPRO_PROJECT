package model

import (
	"encoding/json"
	"time"
)

type AppSetting struct {
	Key       string    `json:"key"`
	Value     string    `json:"value"`
	Deskripsi string    `json:"deskripsi,omitempty"`
	Tipe      string    `json:"tipe,omitempty"` // STRING | NUMBER | BOOLEAN | JSON
	IsSecret  bool      `json:"is_secret"`
	UpdatedAt time.Time `json:"updated_at"`
}

type AuditLog struct {
	ID        string                 `json:"id"`
	UserID    string                 `json:"user_id,omitempty"`
	NamaUser  string                 `json:"nama_user,omitempty"`
	Aksi      string                 `json:"aksi"`
	Tabel     string                 `json:"tabel"`
	RecordID  string                 `json:"record_id"`
	DataLama  map[string]interface{} `json:"data_lama,omitempty"`
	DataBaru  map[string]interface{} `json:"data_baru,omitempty"`
	CreatedAt time.Time              `json:"created_at"`
}

type UserRoleAssignment struct {
	ID                  string    `json:"id"`
	UserID              string    `json:"user_id"`
	NamaLengkap         string    `json:"nama_lengkap,omitempty"`
	Email               string    `json:"email,omitempty"`
	Role                string    `json:"role"`
	PenangananKekerasan bool      `json:"penanganan_kekerasan"`
	CreatedAt           time.Time `json:"created_at"`
}

// AccountRoles is one registered account with every role it holds.
type AccountRoles struct {
	ID                  string   `json:"id"`
	NamaLengkap         string   `json:"nama_lengkap"`
	Email               string   `json:"email"`
	TipePengguna        string   `json:"tipe_pengguna,omitempty"` // MAHASISWA, DOSEN, TENDIK; kosong bila tidak diketahui
	Roles               []string `json:"roles"`
	PenangananKekerasan bool     `json:"penanganan_kekerasan"`
	IsActive            bool     `json:"is_active"`
}

// AccountRolesUpdate is the desired full role list for one account.
type AccountRolesUpdate struct {
	Roles               []string `json:"roles"`
	PenangananKekerasan bool     `json:"penanganan_kekerasan"`
}

func (s *AppSetting) UnmarshalJSON(data []byte) error {
	type fields AppSetting
	var wire struct {
		*fields
		Value json.RawMessage `json:"value"`
	}
	wire.fields = (*fields)(s)
	if err := json.Unmarshal(data, &wire); err != nil {
		return err
	}
	if len(wire.Value) > 0 && wire.Value[0] == '"' {
		return json.Unmarshal(wire.Value, &s.Value)
	}
	s.Value = string(wire.Value)
	return nil
}
