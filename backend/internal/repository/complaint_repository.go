package repository

import (
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/parallel"
)

type ComplaintRepository interface {
	RunDeadlines(closeCompleted bool) (int, error)
	MessageByID(string) (*model.ComplaintMessage, error)
	CreatePermitted(*model.Complaint, string, time.Time) (*model.Complaint, error)
	FindAll(kategori string, status string, isSensitif *bool, limit, offset int) ([]*model.Complaint, int, error)
	FindByID(id string) (*model.Complaint, error)
	FindByTicket(ticket string) (*model.Complaint, error)
	Create(complaint *model.Complaint) (*model.Complaint, error)
	UpdateStatus(id string, status model.ComplaintStatus, petugasID string) error
	Verify(id string, petugasID string) error
	Resolve(id string, petugasID, solusi string) error
	Close(id string, petugasID, alasan string) error
	GetEscalations() ([]*model.ComplaintMetadata, error)
	FindMyDispositions(userID string) ([]*model.Complaint, error)
	AddMessage(msg *model.ComplaintMessage) error
	AddDisposition(disp *model.ComplaintDisposition) error
	ForwardToSatgas(id, tanggal, nomorReferensi, petugasSatgas string) error
	SubmitRating(ticket string, rating int, komentar string) error
	GetRecap() (*model.ComplaintRecap, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseComplaintRepository struct {
	client database.Store
}

func NewSupabaseComplaintRepository(client database.Store) ComplaintRepository {
	return &supabaseComplaintRepository{client: client}
}

func (r *supabaseComplaintRepository) visibleTable() string {
	if store, ok := r.client.(database.Scoped); ok && store.Internal() {
		return "simpro_visible_complaints"
	}
	return "complaints"
}

func (r *supabaseComplaintRepository) FindAll(kategori string, status string, isSensitif *bool, limit, offset int) ([]*model.Complaint, int, error) {
	if limit <= 0 {
		limit = 20
	}
	params := map[string]string{
		"order":  "created_at.desc",
		"limit":  fmt.Sprintf("%d", limit),
		"offset": fmt.Sprintf("%d", offset),
	}
	countParams := map[string]string{}

	if kategori != "" {
		params["kategori"] = fmt.Sprintf("eq.%s", kategori)
		countParams["kategori"] = params["kategori"]
	}
	if status != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
		countParams["status"] = params["status"]
	}
	if isSensitif != nil {
		params["is_sensitif"] = fmt.Sprintf("eq.%t", *isSensitif)
		countParams["is_sensitif"] = params["is_sensitif"]
	}

	var complaints []*model.Complaint
	total, err := database.SelectWithCount(r.client, r.visibleTable(), params, countParams, &complaints)
	if err != nil {
		return nil, 0, fmt.Errorf("gagal query complaints: %w", err)
	}
	if total == 0 {
		total = len(complaints)
	}

	return complaints, total, nil
}

func (r *supabaseComplaintRepository) FindByID(id string) (*model.Complaint, error) {
	var (
		list   []*model.Complaint
		msgs   []*model.ComplaintMessage
		disps  []*model.ComplaintDisposition
		cErr   error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			cErr = r.client.Select(r.visibleTable(), map[string]string{
				"id":    fmt.Sprintf("eq.%s", id),
				"limit": "1",
			}, &list)
		},
		func() {
			_ = r.client.Select("complaint_messages", map[string]string{
				"complaint_id": fmt.Sprintf("eq.%s", id),
				"order":        "created_at.asc",
			}, &msgs)
		},
		func() {
			_ = r.client.Select("complaint_dispositions", map[string]string{
				"complaint_id": fmt.Sprintf("eq.%s", id),
				"order":        "created_at.desc",
			}, &disps)
		},
	)
	if cErr != nil || len(list) == 0 {
		return nil, errors.New("aduan tidak ditemukan")
	}

	c := list[0]
	c.KodeTiket = ""
	c.Messages = msgs
	// Check automatic escalation if disposition deadline is overdue
	now := time.Now()
	for _, d := range disps {
		if d.Overdue(now) &&
			c.Status != model.ComplaintStatusSelesai && c.Status != model.ComplaintStatusDitutup {
			c.IsEscalatedKaprodi = true
		}
	}
	c.Dispositions = disps

	return c, nil
}

func (r *supabaseComplaintRepository) scopeTicket(hash string) error {
	if s, ok := r.client.(database.Scoped); ok {
		return s.ScopeTicket(hash)
	}
	return nil
}
func (r *supabaseComplaintRepository) CreatePermitted(c *model.Complaint, key string, exp time.Time) (*model.Complaint, error) {
	s, ok := r.client.(database.Scoped)
	if !ok {
		return nil, errors.New("transaksi aduan diperlukan")
	}
	if err := s.SpendPermit(key, exp, c.KodeTiketHash); err != nil {
		return nil, errors.New("permit telah digunakan atau kedaluwarsa")
	}
	return r.Create(c)
}
func (r *supabaseComplaintRepository) FindByTicket(ticket string) (*model.Complaint, error) {
	if err := r.scopeTicket(ticket); err != nil {
		return nil, err
	}
	var list []*model.Complaint
	err := r.client.Select("complaints", map[string]string{
		"kode_tiket_hash": fmt.Sprintf("eq.%s", ticket),
		"limit":           "1",
	}, &list)
	if err != nil || len(list) == 0 {
		return nil, errors.New("aduan dengan kode tiket tersebut tidak ditemukan")
	}
	c := list[0]
	err = r.client.Select("complaint_messages", map[string]string{"complaint_id": "eq." + c.ID, "is_catatan_internal": "eq.false", "order": "created_at.asc,message_order.asc"}, &c.Messages)
	return c, err
}

func (r *supabaseComplaintRepository) Create(c *model.Complaint) (*model.Complaint, error) {
	if c.ID == "" {
		c.ID = uuid.New().String()
	}
	if c.NomorAduan == "" {
		c.NomorAduan = model.NewComplaintNumber(time.Now())
	}
	if c.Status == "" {
		c.Status = model.ComplaintStatusDiterima
	}
	c.TanggalPengaduan = time.Now().Format("2006-01-02")

	// Do not store reporter user_id or IP address
	payload := map[string]interface{}{
		"id":                c.ID,
		"kode_tiket_hash":   c.KodeTiketHash,
		"nomor_aduan":       c.NomorAduan,
		"kategori":          string(c.Kategori),
		"judul":             c.Judul,
		"isi_aduan":         c.IsiAduan,
		"lampiran_url":      c.LampiranURL,
		"kontak_sukarela":   c.KontakSukarela,
		"status":            string(c.Status),
		"is_sensitif":       c.IsSensitif,
		"tanggal_pengaduan": c.TanggalPengaduan,
	}

	var inserted []*model.Complaint
	if err := r.client.Insert("complaints", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal membuat aduan: %w", err)
	}

	c.CreatedAt = startOfDay(time.Now())
	c.UpdatedAt = c.CreatedAt
	return c, nil
}

func (r *supabaseComplaintRepository) UpdateStatus(id string, status model.ComplaintStatus, petugasID string) error {
	payload := map[string]interface{}{
		"status": string(status),
	}
	if petugasID != "" {
		payload["petugas_id"] = petugasID
	}
	if status == model.ComplaintStatusSelesai || status == model.ComplaintStatusDitutup {
		payload["tanggal_penyelesaian"] = time.Now().Format("2006-01-02")
	}
	return r.client.Update("complaints", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseComplaintRepository) Verify(id string, petugasID string) error {
	payload := map[string]interface{}{
		"status":           string(model.ComplaintStatusDiverifikasi),
		"tanggal_diterima": time.Now().Format("2006-01-02"),
	}
	if petugasID != "" {
		payload["petugas_id"] = petugasID
	}
	return r.client.Update("complaints", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseComplaintRepository) Resolve(id string, petugasID, solusi string) error {
	nowStr := time.Now().Format("2006-01-02")
	payload := map[string]interface{}{
		"status":               string(model.ComplaintStatusSelesai),
		"solusi_tindak_lanjut": solusi,
		"tanggal_selesai":      nowStr,
		"tanggal_penyelesaian": nowStr,
	}
	if petugasID != "" {
		payload["petugas_id"] = petugasID
	}
	return r.client.Update("complaints", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseComplaintRepository) Close(id string, petugasID, alasan string) error {
	nowStr := time.Now().Format("2006-01-02")
	payload := map[string]interface{}{
		"status":               string(model.ComplaintStatusDitutup),
		"alasan_penutupan":     alasan,
		"tanggal_selesai":      nowStr,
		"tanggal_penyelesaian": nowStr,
	}
	if petugasID != "" {
		payload["petugas_id"] = petugasID
	}
	return r.client.Update("complaints", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseComplaintRepository) GetEscalations() ([]*model.ComplaintMetadata, error) {
	var list []*model.ComplaintMetadata
	err := r.client.Select("simpro_case_metadata", map[string]string{
		"order": "umur_hari.desc",
	}, &list)
	if err != nil {
		return nil, fmt.Errorf("gagal query v_complaint_metadata: %w", err)
	}
	return list, nil
}

func (r *supabaseComplaintRepository) FindMyDispositions(userID string) ([]*model.Complaint, error) {
	var disps []*model.ComplaintDisposition
	err := r.client.Select("complaint_dispositions", map[string]string{
		"kepada_petugas_id": fmt.Sprintf("eq.%s", userID), "status": "eq.AKTIF",
	}, &disps)
	if err != nil {
		return nil, err
	}
	if len(disps) == 0 {
		return []*model.Complaint{}, nil
	}
	seen := make(map[string]bool, len(disps))
	ids := make([]string, 0, len(disps))
	for _, d := range disps {
		if d.ComplaintID != "" && !seen[d.ComplaintID] {
			seen[d.ComplaintID] = true
			ids = append(ids, d.ComplaintID)
		}
	}
	if len(ids) == 0 {
		return []*model.Complaint{}, nil
	}
	var (
		list     []*model.Complaint
		msgs     []*model.ComplaintMessage
		allDisps []*model.ComplaintDisposition
		cErr     error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			list, cErr = loadRelated[model.Complaint](r.client, r.visibleTable(), "id", "", ids)
		},
		func() {
			msgs, _ = loadRelated[model.ComplaintMessage](r.client, "complaint_messages", "complaint_id", "created_at.asc", ids)
		},
		func() {
			allDisps, _ = loadRelated[model.ComplaintDisposition](r.client, "complaint_dispositions", "complaint_id", "created_at.desc", ids)
		},
	)
	if cErr != nil {
		return nil, cErr
	}
	byID := make(map[string]*model.Complaint, len(list))
	for _, c := range list {
		c.KodeTiket = ""
		byID[c.ID] = c
	}
	for _, m := range msgs {
		if c := byID[m.ComplaintID]; c != nil {
			c.Messages = append(c.Messages, m)
		}
	}
	now := time.Now()
	for _, d := range allDisps {
		if c := byID[d.ComplaintID]; c != nil {
			if d.Overdue(now) && c.Status != model.ComplaintStatusSelesai && c.Status != model.ComplaintStatusDitutup {
				c.IsEscalatedKaprodi = true
			}
			c.Dispositions = append(c.Dispositions, d)
		}
	}
	results := make([]*model.Complaint, 0, len(list))
	for _, id := range ids {
		if c := byID[id]; c != nil {
			results = append(results, c)
		}
	}
	return results, nil
}

func (r *supabaseComplaintRepository) AddMessage(msg *model.ComplaintMessage) error {
	if msg.ID == "" {
		msg.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":           msg.ID,
		"complaint_id": msg.ComplaintID,
		"sender_type":  msg.SenderType, "is_catatan_internal": msg.IsCatatanInternal,
		"pesan":        msg.Pesan,
		"lampiran_url": msg.LampiranURL,
	}
	if msg.SenderID != "" {
		payload["sender_id"] = msg.SenderID
	}
	return r.client.Insert("complaint_messages", payload, nil)
}

func (r *supabaseComplaintRepository) AddDisposition(disp *model.ComplaintDisposition) error {
	if disp.ID == "" {
		disp.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                disp.ID,
		"complaint_id":      disp.ComplaintID,
		"dari_petugas_id":   disp.DariPetugasID,
		"kepada_petugas_id": disp.KepadaPetugasID,
		"unit_tujuan":       disp.UnitTujuan,
		"catatan_disposisi": disp.CatatanDisposisi,
	}
	if disp.DeadlineTindakLanjut != nil {
		payload["deadline_tindak_lanjut"] = disp.DeadlineTindakLanjut.Format("2006-01-02")
	}
	return r.client.Insert("complaint_dispositions", payload, nil)
}

func (r *supabaseComplaintRepository) ForwardToSatgas(id, tanggal, nomorReferensi, petugasSatgas string) error {
	payload := map[string]interface{}{
		"diteruskan_ke_satgas_tanggal": tanggal,
		"nomor_referensi_satgas":       nomorReferensi,
		"petugas_satgas":               petugasSatgas,
		"status":                       string(model.ComplaintStatusDitindaklanjuti),
	}
	return r.client.Update("complaints", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabaseComplaintRepository) SubmitRating(ticket string, rating int, komentar string) error {
	if err := r.scopeTicket(ticket); err != nil {
		return err
	}
	payload := map[string]interface{}{
		"rating_kepuasan":   rating,
		"komentar_kepuasan": komentar,
	}
	return r.client.Update("complaints", map[string]string{
		"kode_tiket_hash": fmt.Sprintf("eq.%s", ticket),
	}, payload, nil)
}

func (r *supabaseComplaintRepository) GetRecap() (*model.ComplaintRecap, error) {
	var list []*model.Complaint
	if err := r.client.Select(r.visibleTable(), map[string]string{}, &list); err != nil {
		return nil, err
	}

	recap := &model.ComplaintRecap{
		TotalAduan:       len(list),
		StatusDistribusi: make(map[string]int),
		KategoriDist:     make(map[string]int),
	}

	var totalHari float64
	var resolvedCount int
	var sumRating, ratingCount int

	for _, c := range list {
		if c.Status == model.ComplaintStatusSelesai || c.Status == model.ComplaintStatusDitutup {
			recap.TotalSelesai++
			if c.TanggalPengaduan != "" && c.TanggalPenyelesaian != nil && *c.TanggalPenyelesaian != "" {
				t1, err1 := time.Parse("2006-01-02", c.TanggalPengaduan)
				t2, err2 := time.Parse("2006-01-02", *c.TanggalPenyelesaian)
				if err1 == nil && err2 == nil && !t2.Before(t1) {
					totalHari += t2.Sub(t1).Hours() / 24.0
					resolvedCount++
				}
			}
		}
		if c.IsSensitif {
			recap.TotalSensitif++
		}
		if c.IsEscalatedKaprodi {
			recap.TotalTereskalasiKaprodi++
		}
		if c.NomorReferensiSatgas != "" {
			recap.TotalDiteruskanSatgas++
		}
		if c.RatingKepuasan != nil && *c.RatingKepuasan > 0 {
			sumRating += *c.RatingKepuasan
			ratingCount++
		}
		recap.StatusDistribusi[string(c.Status)]++
		recap.KategoriDist[string(c.Kategori)]++
	}

	if resolvedCount > 0 {
		recap.RataRataWaktuPenyelesaianHari = totalHari / float64(resolvedCount)
	}
	if ratingCount > 0 {
		recap.RataRataKepuasanPelapor = float64(sumRating) / float64(ratingCount)
	}

	return recap, nil
}

// ============================================================
// In-Memory Implementation
// ============================================================

type memoryComplaintRepository struct {
	mu           sync.RWMutex
	complaints   map[string]*model.Complaint
	messages     map[string][]*model.ComplaintMessage
	spent        map[string]time.Time
	dispositions map[string][]*model.ComplaintDisposition
	settings     SettingReader
}

// NewMemoryComplaintRepository menerima pengaturan sistem untuk tenggat eskalasi dan penutupan otomatis.
func NewMemoryComplaintRepository(settings ...SettingReader) ComplaintRepository {
	var reader SettingReader
	if len(settings) > 0 {
		reader = settings[0]
	}
	return &memoryComplaintRepository{
		settings: reader,
		spent:    make(map[string]time.Time), complaints: make(map[string]*model.Complaint),
		messages:     make(map[string][]*model.ComplaintMessage),
		dispositions: make(map[string][]*model.ComplaintDisposition),
	}
}

func (r *memoryComplaintRepository) checkEscalation(c *model.Complaint) {
	if c.Status == model.ComplaintStatusSelesai || c.Status == model.ComplaintStatusDitutup {
		return
	}
	now := time.Now()
	for _, d := range r.dispositions[c.ID] {
		if d.Overdue(now) {
			c.IsEscalatedKaprodi = true
			c.EscalatedAt = &now
		}
	}
}

func (r *memoryComplaintRepository) FindAll(kategori string, status string, isSensitif *bool, limit, offset int) ([]*model.Complaint, int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	var filtered []*model.Complaint
	for _, c := range r.complaints {
		r.checkEscalation(c)
		if kategori != "" && string(c.Kategori) != kategori {
			continue
		}
		if status != "" && string(c.Status) != status {
			continue
		}
		if isSensitif != nil && c.IsSensitif != *isSensitif {
			continue
		}
		copyC := *c
		filtered = append(filtered, &copyC)
	}

	total := len(filtered)
	if offset >= total {
		return []*model.Complaint{}, total, nil
	}
	end := offset + limit
	if end > total || limit <= 0 {
		end = total
	}

	return filtered[offset:end], total, nil
}

func (r *memoryComplaintRepository) FindByID(id string) (*model.Complaint, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	c, ok := r.complaints[id]
	if !ok {
		return nil, errors.New("aduan tidak ditemukan")
	}
	r.checkEscalation(c)
	res := *c
	res.Messages = r.messages[id]
	res.Dispositions = r.dispositions[id]
	return &res, nil
}

func (r *memoryComplaintRepository) FindByTicket(ticket string) (*model.Complaint, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, c := range r.complaints {
		if ticket != "" && c.KodeTiketHash == ticket {
			r.checkEscalation(c)
			res := *c
			res.Messages = r.messages[c.ID]
			res.Dispositions = r.dispositions[c.ID]
			return &res, nil
		}
	}
	return nil, errors.New("aduan tidak ditemukan")
}

func (r *memoryComplaintRepository) CreatePermitted(c *model.Complaint, key string, exp time.Time) (*model.Complaint, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for k, v := range r.spent {
		if time.Now().After(v) {
			delete(r.spent, k)
		}
	}
	if _, ok := r.spent[key]; ok || !time.Now().Before(exp) {
		return nil, errors.New("permit telah digunakan atau kedaluwarsa")
	}
	r.spent[key] = exp
	return r.create(c)
}
func (r *memoryComplaintRepository) Create(c *model.Complaint) (*model.Complaint, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.create(c)
}
func (r *memoryComplaintRepository) create(c *model.Complaint) (*model.Complaint, error) {
	if c.ID == "" {
		c.ID = uuid.New().String()
	}
	if c.NomorAduan == "" {
		c.NomorAduan = model.NewComplaintNumber(time.Now())
	}
	if c.Status == "" {
		c.Status = model.ComplaintStatusDiterima
	}
	c.TanggalPengaduan = time.Now().Format("2006-01-02")
	c.CreatedAt = startOfDay(time.Now())
	c.UpdatedAt = c.CreatedAt
	r.complaints[c.ID] = c
	return c, nil
}

func (r *memoryComplaintRepository) UpdateStatus(id string, status model.ComplaintStatus, petugasID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	c, ok := r.complaints[id]
	if !ok {
		return errors.New("aduan tidak ditemukan")
	}
	c.Status = status
	if petugasID != "" {
		c.PetugasID = petugasID
	}
	if status == model.ComplaintStatusSelesai || status == model.ComplaintStatusDitutup {
		nowStr := time.Now().Format("2006-01-02")
		c.TanggalPenyelesaian = &nowStr
	}
	c.UpdatedAt = time.Now()
	return nil
}

func (r *memoryComplaintRepository) Verify(id string, petugasID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	c, ok := r.complaints[id]
	if !ok {
		return errors.New("aduan tidak ditemukan")
	}
	c.Status = model.ComplaintStatusDiverifikasi
	c.PetugasID = petugasID
	c.TanggalDiterima = time.Now().Format("2006-01-02")
	c.UpdatedAt = time.Now()
	return nil
}

func (r *memoryComplaintRepository) Resolve(id string, petugasID, solusi string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	c, ok := r.complaints[id]
	if !ok {
		return errors.New("aduan tidak ditemukan")
	}
	nowStr := time.Now().Format("2006-01-02")
	c.Status = model.ComplaintStatusSelesai
	c.PetugasID = petugasID
	c.SolusiTindakLanjut = solusi
	c.TanggalSelesai = nowStr
	c.TanggalPenyelesaian = &nowStr
	c.UpdatedAt = time.Now()
	return nil
}

func (r *memoryComplaintRepository) Close(id string, petugasID, alasan string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	c, ok := r.complaints[id]
	if !ok {
		return errors.New("aduan tidak ditemukan")
	}
	nowStr := time.Now().Format("2006-01-02")
	c.Status = model.ComplaintStatusDitutup
	c.PetugasID = petugasID
	c.AlasanPenutupan = alasan
	c.TanggalSelesai = nowStr
	c.TanggalPenyelesaian = &nowStr
	c.UpdatedAt = time.Now()
	return nil
}

func (r *memoryComplaintRepository) GetEscalations() ([]*model.ComplaintMetadata, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var result []*model.ComplaintMetadata
	now := time.Now()
	for _, c := range r.complaints {
		tglDiterima := c.TanggalDiterima
		if tglDiterima == "" {
			tglDiterima = c.TanggalPengaduan
		}
		umurHari := 0
		if t, err := time.Parse("2006-01-02", tglDiterima); err == nil {
			umurHari = int(now.Sub(t).Hours() / 24)
		}
		meta := &model.ComplaintMetadata{
			ID:              c.ID,
			NomorAduan:      c.NomorAduan,
			Kategori:        string(c.Kategori),
			IsSensitif:      c.IsSensitif,
			Status:          string(c.Status),
			TanggalDiterima: tglDiterima,
			UmurHari:        umurHari,
		}
		if c.TanggalSelesai != "" {
			tSelesai := c.TanggalSelesai
			meta.TanggalSelesai = &tSelesai
		}
		result = append(result, meta)
	}
	return result, nil
}

func (r *memoryComplaintRepository) FindMyDispositions(userID string) ([]*model.Complaint, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	result := make([]*model.Complaint, 0)
	for cid, disps := range r.dispositions {
		for _, d := range disps {
			if d.KepadaPetugasID == userID && d.Status == "AKTIF" {
				if c, ok := r.complaints[cid]; ok && !c.IsSensitif {
					result = append(result, c)
					break
				}
			}
		}
	}
	return result, nil
}

// startOfDay membuang jam kiriman pelapor (demi anonimitas) tanpa menggeser tanggalnya.
func startOfDay(t time.Time) time.Time {
	t = t.In(model.WIB)
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, model.WIB)
}

func (r *memoryComplaintRepository) AddMessage(msg *model.ComplaintMessage) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if msg.ID == "" {
		msg.ID = uuid.New().String()
	}
	msg.CreatedAt = time.Now()
	if msg.SenderType == "PELAPOR" {
		msg.CreatedAt = startOfDay(msg.CreatedAt)
	}
	r.messages[msg.ComplaintID] = append(r.messages[msg.ComplaintID], msg)
	return nil
}

func (r *memoryComplaintRepository) AddDisposition(disp *model.ComplaintDisposition) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if disp.ID == "" {
		disp.ID = uuid.New().String()
	}
	disp.CreatedAt = time.Now()
	if disp.Status == "" {
		disp.Status = "AKTIF"
	}
	r.dispositions[disp.ComplaintID] = append(r.dispositions[disp.ComplaintID], disp)
	if c, ok := r.complaints[disp.ComplaintID]; ok {
		r.checkEscalation(c)
	}
	return nil
}

func (r *memoryComplaintRepository) ForwardToSatgas(id, tanggal, nomorReferensi, petugasSatgas string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	c, ok := r.complaints[id]
	if !ok {
		return errors.New("aduan tidak ditemukan")
	}
	c.DiteruskanKeSatgasTanggal = tanggal
	c.NomorReferensiSatgas = nomorReferensi
	c.PetugasSatgas = petugasSatgas
	c.Status = model.ComplaintStatusDitindaklanjuti
	c.UpdatedAt = time.Now()
	return nil
}

func (r *memoryComplaintRepository) SubmitRating(ticket string, rating int, komentar string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, c := range r.complaints {
		if ticket != "" && c.KodeTiketHash == ticket {
			c.RatingKepuasan = &rating
			c.KomentarKepuasan = komentar
			c.UpdatedAt = time.Now()
			return nil
		}
	}
	return errors.New("aduan tidak ditemukan")
}

func (r *memoryComplaintRepository) GetRecap() (*model.ComplaintRecap, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	recap := &model.ComplaintRecap{
		TotalAduan:       len(r.complaints),
		StatusDistribusi: make(map[string]int),
		KategoriDist:     make(map[string]int),
	}

	var totalHari float64
	var resolvedCount int
	var sumRating, ratingCount int

	for _, c := range r.complaints {
		r.checkEscalation(c)
		if c.Status == model.ComplaintStatusSelesai || c.Status == model.ComplaintStatusDitutup {
			recap.TotalSelesai++
			if c.TanggalPengaduan != "" && c.TanggalPenyelesaian != nil && *c.TanggalPenyelesaian != "" {
				t1, err1 := time.Parse("2006-01-02", c.TanggalPengaduan)
				t2, err2 := time.Parse("2006-01-02", *c.TanggalPenyelesaian)
				if err1 == nil && err2 == nil && !t2.Before(t1) {
					totalHari += t2.Sub(t1).Hours() / 24.0
					resolvedCount++
				}
			}
		}
		if c.IsSensitif {
			recap.TotalSensitif++
		}
		if c.IsEscalatedKaprodi {
			recap.TotalTereskalasiKaprodi++
		}
		if c.NomorReferensiSatgas != "" {
			recap.TotalDiteruskanSatgas++
		}
		if c.RatingKepuasan != nil && *c.RatingKepuasan > 0 {
			sumRating += *c.RatingKepuasan
			ratingCount++
		}
		recap.StatusDistribusi[string(c.Status)]++
		recap.KategoriDist[string(c.Kategori)]++
	}

	if resolvedCount > 0 {
		recap.RataRataWaktuPenyelesaianHari = totalHari / float64(resolvedCount)
	}
	if ratingCount > 0 {
		recap.RataRataKepuasanPelapor = float64(sumRating) / float64(ratingCount)
	}

	return recap, nil
}

func (r *supabaseComplaintRepository) MessageByID(id string) (*model.ComplaintMessage, error) {
	var list []*model.ComplaintMessage
	err := r.client.Select("complaint_messages", map[string]string{"id": "eq." + id}, &list)
	if err != nil || len(list) != 1 {
		return nil, errors.New("pesan tidak ditemukan")
	}
	return list[0], nil
}
func (r *memoryComplaintRepository) MessageByID(id string) (*model.ComplaintMessage, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, messages := range r.messages {
		for _, m := range messages {
			if m.ID == id {
				return m, nil
			}
		}
	}
	return nil, errors.New("pesan tidak ditemukan")
}

func (r *supabaseComplaintRepository) RunDeadlines(closeCompleted bool) (int, error) {
	s, ok := r.client.(database.Scoped)
	if !ok {
		return 0, errors.New("koneksi penjadwal diperlukan")
	}
	return s.RunComplaintDeadlines(closeCompleted)
}
func (r *memoryComplaintRepository) RunDeadlines(closeCompleted bool) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	count := 0
	verify := ComplaintVerifySetting(r.settings)
	closeAfter := time.Duration(SettingDays(r.settings, model.SettingComplaintAutoClose)) * 24 * time.Hour
	for _, c := range r.complaints {
		if closeCompleted {
			if c.Status != model.ComplaintStatusSelesai {
				continue
			}
			date := c.TanggalSelesai
			if date == "" && c.TanggalPenyelesaian != nil {
				date = *c.TanggalPenyelesaian
			}
			if d, err := time.Parse("2006-01-02", date); err == nil && now.Sub(d) >= closeAfter {
				c.Status = model.ComplaintStatusDitutup
				c.AlasanPenutupan = "Penutupan otomatis"
				count++
			}
			continue
		}
		if c.IsEscalatedKaprodi || c.Status == model.ComplaintStatusSelesai || c.Status == model.ComplaintStatusDitutup {
			continue
		}
		r.checkEscalation(c)
		if c.Status == model.ComplaintStatusDiterima {
			date := c.TanggalDiterima
			if date == "" {
				date = c.TanggalPengaduan
			}
			days := verify.NonSensitif
			if c.IsSensitif {
				days = verify.Sensitif
			}
			if d, err := time.Parse("2006-01-02", date); err == nil && now.Sub(d) >= time.Duration(days)*24*time.Hour {
				c.IsEscalatedKaprodi = true
				c.EscalatedAt = &now
			}
		}
		if c.IsEscalatedKaprodi {
			count++
		}
	}
	return count, nil
}
