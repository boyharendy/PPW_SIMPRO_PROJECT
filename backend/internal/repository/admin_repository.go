package repository

import (
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

type AdminRepository interface {
	GetSettings() ([]*model.AppSetting, error)
	GetSettingByKey(key string) (*model.AppSetting, error)
	UpdateSetting(key, value string) error
	GetUserRoles() ([]*model.UserRoleAssignment, error)
	AssignUserRole(assignment *model.UserRoleAssignment) error
	RevokeUserRole(id string) error
	GetAuditLogs(limit, offset int) ([]*model.AuditLog, int, error)
	LogAudit(log *model.AuditLog) error
	// ListAccounts returns registered accounts (profiles) with every role they hold.
	ListAccounts(search string) ([]*model.AccountRoles, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseAdminRepository struct {
	client database.Store
}

func NewSupabaseAdminRepository(client database.Store) AdminRepository {
	return &supabaseAdminRepository{client: client}
}

func (r *supabaseAdminRepository) GetSettings() ([]*model.AppSetting, error) {
	var list []*model.AppSetting
	err := r.client.Select("app_settings", map[string]string{
		"order": "key.asc",
	}, &list)
	if err != nil {
		return nil, fmt.Errorf("gagal query app_settings: %w", err)
	}
	return list, nil
}

func (r *supabaseAdminRepository) GetSettingByKey(key string) (*model.AppSetting, error) {
	var list []*model.AppSetting
	err := r.client.Select("app_settings", map[string]string{
		"key":   fmt.Sprintf("eq.%s", key),
		"limit": "1",
	}, &list)
	if err != nil || len(list) == 0 {
		return nil, errors.New("konfigurasi tidak ditemukan")
	}
	return list[0], nil
}

func (r *supabaseAdminRepository) UpdateSetting(key, value string) error {
	return r.client.Update("app_settings", map[string]string{
		"key": fmt.Sprintf("eq.%s", key),
	}, map[string]interface{}{
		"value":      value,
		"updated_at": time.Now().Format(time.RFC3339),
	}, nil)
}

func (r *supabaseAdminRepository) GetUserRoles() ([]*model.UserRoleAssignment, error) {
	// user_roles has no name/email columns: read the real columns, then fill
	// names from profiles in one extra query.
	var list []*model.UserRoleAssignment
	err := r.client.Select("user_roles", map[string]string{
		"select": "id,user_id,role,penanganan_kekerasan,created_at",
		"order":  "created_at.desc",
	}, &list)
	if err != nil {
		return nil, fmt.Errorf("gagal query user_roles: %w", err)
	}
	ids := make([]string, 0, len(list))
	seen := map[string]bool{}
	for _, a := range list {
		if !seen[a.UserID] {
			seen[a.UserID] = true
			ids = append(ids, a.UserID)
		}
	}
	if len(ids) == 0 {
		return list, nil
	}
	var profiles []accountProfileRow
	if err := r.client.Select("profiles", map[string]string{
		"select": "id,nama_lengkap,email,is_active",
		"id":     "in.(" + strings.Join(ids, ",") + ")",
	}, &profiles); err != nil {
		return nil, fmt.Errorf("gagal query profiles: %w", err)
	}
	byID := make(map[string]accountProfileRow, len(profiles))
	for _, p := range profiles {
		byID[p.ID] = p
	}
	for _, a := range list {
		if p, ok := byID[a.UserID]; ok {
			a.NamaLengkap, a.Email = p.NamaLengkap, p.Email
		}
	}
	return list, nil
}

func (r *supabaseAdminRepository) AssignUserRole(assignment *model.UserRoleAssignment) error {
	if assignment.ID == "" {
		assignment.ID = uuid.New().String()
	}
	assignment.CreatedAt = time.Now()
	// Only real user_roles columns; nama_lengkap/email live in profiles.
	return r.client.Insert("user_roles", map[string]interface{}{
		"id":                   assignment.ID,
		"user_id":              assignment.UserID,
		"role":                 assignment.Role,
		"penanganan_kekerasan": assignment.PenangananKekerasan,
	}, nil)
}

func (r *supabaseAdminRepository) RevokeUserRole(id string) error {
	return r.client.Delete("user_roles", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	})
}

type accountProfileRow struct {
	ID          string `json:"id"`
	NamaLengkap string `json:"nama_lengkap"`
	Email       string `json:"email"`
	IsActive    bool   `json:"is_active"`
}

func (r *supabaseAdminRepository) ListAccounts(search string) ([]*model.AccountRoles, error) {
	params := map[string]string{
		"select": "id,nama_lengkap,email,is_active",
		"order":  "nama_lengkap.asc",
		"limit":  "500",
	}
	if q := strings.TrimSpace(search); q != "" {
		params["search"] = q
	}
	var profiles []accountProfileRow
	if err := r.client.Select("profiles", params, &profiles); err != nil {
		return nil, fmt.Errorf("gagal query profiles: %w", err)
	}
	if len(profiles) == 0 {
		return []*model.AccountRoles{}, nil
	}
	ids := make([]string, len(profiles))
	for i, p := range profiles {
		ids[i] = p.ID
	}
	var rows []model.UserRoleAssignment
	if err := r.client.Select("user_roles", map[string]string{
		"select":  "id,user_id,role,penanganan_kekerasan,created_at",
		"user_id": "in.(" + strings.Join(ids, ",") + ")",
	}, &rows); err != nil {
		return nil, fmt.Errorf("gagal query user_roles: %w", err)
	}
	out := make([]*model.AccountRoles, 0, len(profiles))
	index := make(map[string]*model.AccountRoles, len(profiles))
	for _, p := range profiles {
		acc := &model.AccountRoles{ID: p.ID, NamaLengkap: p.NamaLengkap, Email: p.Email, IsActive: p.IsActive, Roles: []string{}}
		index[p.ID] = acc
		out = append(out, acc)
	}
	for _, row := range rows {
		if acc := index[row.UserID]; acc != nil {
			acc.Roles = append(acc.Roles, row.Role)
			acc.PenangananKekerasan = acc.PenangananKekerasan || row.PenangananKekerasan
		}
	}
	for _, acc := range out {
		sort.Strings(acc.Roles)
	}
	return out, nil
}

func (r *supabaseAdminRepository) GetAuditLogs(limit, offset int) ([]*model.AuditLog, int, error) {
	if limit <= 0 {
		limit = 20
	}
	params := map[string]string{
		"order":  "created_at.desc",
		"limit":  fmt.Sprintf("%d", limit),
		"offset": fmt.Sprintf("%d", offset),
	}
	var rows []auditLogRow
	err := r.client.Select("audit_logs", params, &rows)
	if err != nil {
		return nil, 0, fmt.Errorf("gagal query audit_logs: %w", err)
	}
	list := make([]*model.AuditLog, 0, len(rows))
	for _, row := range rows {
		list = append(list, row.toModel())
	}
	total, _ := r.client.Count("audit_logs", map[string]string{})
	if total == 0 {
		total = len(list)
	}
	return list, total, nil
}

func (r *supabaseAdminRepository) LogAudit(log *model.AuditLog) error {
	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	log.CreatedAt = time.Now()
	return r.client.Insert("audit_logs", auditRowFromModel(log), nil)
}

// auditLogRow mengikuti kolom tabel audit_logs (migrasi 20261103): modul, entitas_id, aksi,
// status_lama, status_baru, aktor_id, catatan. Model API memakai nama lain, jadi dipetakan di sini.
type auditLogRow struct {
	ID         string    `json:"id,omitempty"`
	Modul      string    `json:"modul"`
	EntitasID  string    `json:"entitas_id"`
	Aksi       string    `json:"aksi"`
	StatusLama *string   `json:"status_lama,omitempty"`
	StatusBaru *string   `json:"status_baru,omitempty"`
	AktorID    *string   `json:"aktor_id,omitempty"`
	Catatan    *string   `json:"catatan,omitempty"`
	CreatedAt  time.Time `json:"created_at,omitempty"`
}

func (row auditLogRow) toModel() *model.AuditLog {
	m := &model.AuditLog{
		ID:        row.ID,
		Aksi:      row.Aksi,
		Tabel:     row.Modul,
		RecordID:  row.EntitasID,
		CreatedAt: row.CreatedAt,
	}
	if row.AktorID != nil {
		m.UserID = *row.AktorID
	}
	lama, baru := map[string]interface{}{}, map[string]interface{}{}
	if row.Catatan != nil {
		// Catatan baru berupa JSON {"lama":{...},"baru":{...}}; catatan lama (teks biasa) tetap ditampilkan apa adanya.
		var detail auditDetail
		if err := json.Unmarshal([]byte(*row.Catatan), &detail); err == nil && (detail.Lama != nil || detail.Baru != nil) {
			for k, v := range detail.Lama {
				lama[k] = v
			}
			for k, v := range detail.Baru {
				baru[k] = v
			}
		} else {
			baru["catatan"] = *row.Catatan
		}
	}
	if row.StatusLama != nil {
		lama["status"] = *row.StatusLama
	}
	if row.StatusBaru != nil {
		baru["status"] = *row.StatusBaru
	}
	if len(lama) > 0 {
		m.DataLama = lama
	}
	if len(baru) > 0 {
		m.DataBaru = baru
	}
	return m
}

// auditDetail is what the catatan column holds for rows written by LogAudit:
// every field besides status, before and after the change.
type auditDetail struct {
	Lama map[string]interface{} `json:"lama,omitempty"`
	Baru map[string]interface{} `json:"baru,omitempty"`
}

func auditRowFromModel(log *model.AuditLog) auditLogRow {
	row := auditLogRow{ID: log.ID, Modul: log.Tabel, EntitasID: log.RecordID, Aksi: log.Aksi, CreatedAt: log.CreatedAt}
	if log.UserID != "" {
		row.AktorID = &log.UserID
	}
	if v, ok := log.DataLama["status"]; ok {
		s := fmt.Sprint(v)
		row.StatusLama = &s
	}
	if v, ok := log.DataBaru["status"]; ok {
		s := fmt.Sprint(v)
		row.StatusBaru = &s
	}
	// Detail lain (mis. peran sebelum/sesudah) disimpan ke kolom catatan sebagai JSON
	// agar bisa dibaca kembali utuh; tabel audit_logs tidak punya kolom JSON sendiri.
	detail := auditDetail{Lama: withoutStatus(log.DataLama), Baru: withoutStatus(log.DataBaru)}
	if detail.Lama != nil || detail.Baru != nil {
		if b, err := json.Marshal(detail); err == nil {
			s := string(b)
			row.Catatan = &s
		}
	}
	return row
}

func withoutStatus(data map[string]interface{}) map[string]interface{} {
	out := map[string]interface{}{}
	for k, v := range data {
		if k != "status" {
			out[k] = v
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// ============================================================
// In-Memory Mock Implementation
// ============================================================

type memoryAdminRepository struct {
	mu        sync.RWMutex
	settings  map[string]*model.AppSetting
	userRoles map[string]*model.UserRoleAssignment
	auditLogs []*model.AuditLog
	// accounts, when set, makes the memory user repository the single source of
	// role truth so changes made here are what login and role switching see.
	accounts AccountRoleWriter
}

// AccountRoleWriter is the part of a user repository that can replace an
// account's roles. The memory user repository implements it.
type AccountRoleWriter interface {
	UserRepository
	ReplaceRoles(id string, roles []model.Role, penangananKekerasan bool) error
}

// NewLinkedMemoryAdminRepository keeps role assignments on the memory user
// accounts themselves (development/demo mode).
func NewLinkedMemoryAdminRepository(users UserRepository) AdminRepository {
	repo := NewMemoryAdminRepository().(*memoryAdminRepository)
	if w, ok := users.(AccountRoleWriter); ok {
		repo.accounts = w
	}
	return repo
}

func NewMemoryAdminRepository() AdminRepository {
	repo := &memoryAdminRepository{
		settings:  make(map[string]*model.AppSetting),
		userRoles: make(map[string]*model.UserRoleAssignment),
		auditLogs: make([]*model.AuditLog, 0),
	}

	// Seed default settings from PRD Bab 11
	defaultSettings := []*model.AppSetting{
		{Key: "sla_verifikasi_aduan_hari", Value: "5", Deskripsi: "SLA verifikasi awal aduan mahasiswa (hari kerja)", Tipe: "NUMBER"},
		{Key: "tenggat_laporan_sppd_hari", Value: "7", Deskripsi: "Batas waktu unggah berkas SPJ setelah tanggal kembali (hari)", Tipe: "NUMBER"},
		{Key: "tenggat_review_rps_hari", Value: "14", Deskripsi: "Batas waktu dosen reviewer menyelesaikan review RPS (hari)", Tipe: "NUMBER"},
		{Key: "tenggat_survei_mitra_hari", Value: "30", Deskripsi: "Masa berlaku tautan token kuesioner mitra sebelum kedaluwarsa (hari)", Tipe: "NUMBER"},
		{Key: "autoclose_aduan_hari", Value: "14", Deskripsi: "Penutupan otomatis tiket aduan setelah status SELESAI tanpa respon (hari)", Tipe: "NUMBER"},
		{Key: "max_upload_mb", Value: "10", Deskripsi: "Ukuran maksimal unggahan dokumen lampiran (MB)", Tipe: "NUMBER"},
	}

	for _, s := range defaultSettings {
		s.UpdatedAt = time.Now()
		repo.settings[s.Key] = s
	}

	// Seed default special role assignments
	defaultRoles := []*model.UserRoleAssignment{
		{
			ID:                  "ur-001",
			UserID:              "dosen-verifikator-1",
			NamaLengkap:         "Dr. Indah Wahyuni, M.T.",
			Email:               "indah@simpro.ac.id",
			Role:                "DOSEN_VERIFIKATOR",
			PenangananKekerasan: false,
			CreatedAt:           time.Now(),
		},
		{
			ID:                  "ur-002",
			UserID:              "petugas-aduan-1",
			NamaLengkap:         "Siti Rahmawati, S.Kom.",
			Email:               "siti.aduan@simpro.ac.id",
			Role:                "PENGELOLA_ADUAN",
			PenangananKekerasan: true, // Petugas Kekerasan (PGL-K)
			CreatedAt:           time.Now(),
		},
	}

	for _, r := range defaultRoles {
		repo.userRoles[r.ID] = r
	}

	return repo
}

func (r *memoryAdminRepository) GetSettings() ([]*model.AppSetting, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*model.AppSetting
	for _, s := range r.settings {
		list = append(list, s)
	}
	return list, nil
}

func (r *memoryAdminRepository) GetSettingByKey(key string) (*model.AppSetting, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	s, ok := r.settings[key]
	if !ok {
		return nil, errors.New("konfigurasi tidak ditemukan")
	}
	return s, nil
}

func (r *memoryAdminRepository) UpdateSetting(key, value string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	s, ok := r.settings[key]
	if !ok {
		s = &model.AppSetting{Key: key, Tipe: "STRING"}
		r.settings[key] = s
	}
	s.Value = value
	s.UpdatedAt = time.Now()
	return nil
}

func (r *memoryAdminRepository) GetUserRoles() ([]*model.UserRoleAssignment, error) {
	if r.accounts != nil {
		return r.linkedAssignments()
	}
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*model.UserRoleAssignment
	for _, ur := range r.userRoles {
		list = append(list, ur)
	}
	return list, nil
}

func (r *memoryAdminRepository) AssignUserRole(assignment *model.UserRoleAssignment) error {
	if r.accounts != nil {
		return r.linkedAssign(assignment)
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	if assignment.ID == "" {
		assignment.ID = uuid.New().String()
	}
	assignment.CreatedAt = time.Now()
	r.userRoles[assignment.ID] = assignment
	return nil
}

func (r *memoryAdminRepository) RevokeUserRole(id string) error {
	if r.accounts != nil {
		return r.linkedRevoke(id)
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	if _, ok := r.userRoles[id]; !ok {
		return errors.New("penugasan peran tidak ditemukan")
	}
	delete(r.userRoles, id)
	return nil
}

func (r *memoryAdminRepository) GetAuditLogs(limit, offset int) ([]*model.AuditLog, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	total := len(r.auditLogs)
	if offset >= total {
		return []*model.AuditLog{}, total, nil
	}
	end := offset + limit
	if end > total || limit <= 0 {
		end = total
	}
	return r.auditLogs[offset:end], total, nil
}

func (r *memoryAdminRepository) LogAudit(log *model.AuditLog) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	log.CreatedAt = time.Now()
	r.auditLogs = append([]*model.AuditLog{log}, r.auditLogs...)
	return nil
}

// ---- linked memory mode: roles live on the memory user accounts ----

func linkedAssignmentID(userID, role string) string { return userID + ":" + role }

func (r *memoryAdminRepository) linkedAssignments() ([]*model.UserRoleAssignment, error) {
	users, _, err := r.accounts.FindAll("", 1, 100000)
	if err != nil {
		return nil, err
	}
	list := make([]*model.UserRoleAssignment, 0)
	for _, u := range users {
		for _, role := range u.Roles {
			list = append(list, &model.UserRoleAssignment{
				ID:                  linkedAssignmentID(u.ID, string(role)),
				UserID:              u.ID,
				NamaLengkap:         u.NamaLengkap,
				Email:               u.Email,
				Role:                string(role),
				PenangananKekerasan: role == model.RolePengelolaAduan && u.PenangananKekerasan,
				CreatedAt:           u.CreatedAt,
			})
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].ID < list[j].ID })
	return list, nil
}

func (r *memoryAdminRepository) linkedAssign(a *model.UserRoleAssignment) error {
	u, err := r.accounts.FindByID(a.UserID)
	if err != nil {
		return errors.New("akun tidak terdaftar")
	}
	roles := append([]model.Role{}, u.Roles...)
	has := false
	for _, role := range roles {
		if string(role) == a.Role {
			has = true
		}
	}
	if !has {
		roles = append(roles, model.Role(a.Role))
	}
	pglk := u.PenangananKekerasan
	if a.Role == string(model.RolePengelolaAduan) {
		pglk = a.PenangananKekerasan
	}
	a.ID = linkedAssignmentID(a.UserID, a.Role)
	a.NamaLengkap, a.Email, a.CreatedAt = u.NamaLengkap, u.Email, time.Now()
	return r.accounts.ReplaceRoles(u.ID, roles, pglk)
}

func (r *memoryAdminRepository) linkedRevoke(id string) error {
	userID, role, ok := strings.Cut(id, ":")
	if !ok {
		return errors.New("penugasan peran tidak ditemukan")
	}
	u, err := r.accounts.FindByID(userID)
	if err != nil {
		return errors.New("penugasan peran tidak ditemukan")
	}
	roles := make([]model.Role, 0, len(u.Roles))
	found := false
	for _, existing := range u.Roles {
		if string(existing) == role {
			found = true
			continue
		}
		roles = append(roles, existing)
	}
	if !found {
		return errors.New("penugasan peran tidak ditemukan")
	}
	pglk := u.PenangananKekerasan && role != string(model.RolePengelolaAduan)
	return r.accounts.ReplaceRoles(u.ID, roles, pglk)
}

func (r *memoryAdminRepository) ListAccounts(search string) ([]*model.AccountRoles, error) {
	if r.accounts != nil {
		users, _, err := r.accounts.FindAll(search, 1, 100000)
		if err != nil {
			return nil, err
		}
		out := make([]*model.AccountRoles, 0, len(users))
		for _, u := range users {
			roles := make([]string, 0, len(u.Roles))
			for _, role := range u.Roles {
				roles = append(roles, string(role))
			}
			sort.Strings(roles)
			out = append(out, &model.AccountRoles{ID: u.ID, NamaLengkap: u.NamaLengkap, Email: u.Email,
				Roles: roles, PenangananKekerasan: u.PenangananKekerasan, IsActive: u.IsActive})
		}
		sort.Slice(out, func(i, j int) bool { return out[i].NamaLengkap < out[j].NamaLengkap })
		return out, nil
	}
	// Unlinked (unit tests): group the stored assignments by account.
	r.mu.RLock()
	defer r.mu.RUnlock()
	q := strings.ToLower(strings.TrimSpace(search))
	index := map[string]*model.AccountRoles{}
	out := make([]*model.AccountRoles, 0)
	for _, a := range r.userRoles {
		if q != "" && !strings.Contains(strings.ToLower(a.NamaLengkap+" "+a.Email), q) {
			continue
		}
		acc := index[a.UserID]
		if acc == nil {
			acc = &model.AccountRoles{ID: a.UserID, NamaLengkap: a.NamaLengkap, Email: a.Email, IsActive: true, Roles: []string{}}
			index[a.UserID] = acc
			out = append(out, acc)
		}
		acc.Roles = append(acc.Roles, a.Role)
		acc.PenangananKekerasan = acc.PenangananKekerasan || a.PenangananKekerasan
	}
	for _, acc := range out {
		sort.Strings(acc.Roles)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].NamaLengkap < out[j].NamaLengkap })
	return out, nil
}
