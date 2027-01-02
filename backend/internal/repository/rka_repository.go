package repository

import (
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/parallel"
)

type RkaRepository interface {
	TripBudgetOptions() ([]model.TripBudgetOption, error)
	FindAll() ([]*model.RkaDocument, error)
	FindByYear(tahun string) (*model.RkaDocument, error)
	FindByID(id string) (*model.RkaDocument, error)
	Create(doc *model.RkaDocument) (*model.RkaDocument, error)
	Update(tahun string, doc *model.RkaDocument) (*model.RkaDocument, error)
	AddRealization(realization *model.RkaRealization) error
	FindRealizations(tahun string) ([]*model.RkaRealization, error)
	GetSerapan(tahun string) (*model.RkaSerapan, error)

	GetWorkingVersion(rkaIDOrYear string) (*model.RkaVersion, error)
	UpdateWorkingVersion(rkaIDOrYear string, ifMatchVersion int, payload map[string]interface{}) (*model.RkaVersion, error)
	SubmitWorkingVersion(rkaIDOrYear string) error
	GetVersionDiff(rkaIDOrYear string, nomorVersi int) (map[string]interface{}, error)
	DecideVersion(rkaIDOrYear string, nomorVersi int, approved bool, actorID string) error
	CloseRka(rkaIDOrYear string) error
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseRkaRepository struct {
	client database.Store
}

func NewSupabaseRkaRepository(client database.Store) RkaRepository {
	return &supabaseRkaRepository{client: client}
}

func (r *supabaseRkaRepository) FindAll() ([]*model.RkaDocument, error) {
	var docs []*model.RkaDocument
	err := r.client.Select("rka_documents", map[string]string{
		"order": "tahun_anggaran.desc",
	}, &docs)
	if err != nil {
		return nil, fmt.Errorf("gagal query rka_documents: %w", err)
	}
	if len(docs) == 0 {
		return docs, nil
	}
	ids := make([]string, len(docs))
	byID := make(map[string]*model.RkaDocument, len(docs))
	for i, d := range docs {
		ids[i] = d.ID
		byID[d.ID] = d
	}
	var (
		activities []*model.RkaActivity
		items      []*model.RkaBudgetItem
		versions   []*model.RkaVersion
		errA, errB, errV error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			activities, errA = loadRelated[model.RkaActivity](r.client, "rka_activities", "rka_id", "triwulan.asc", ids)
		},
		func() {
			items, errB = loadRelated[model.RkaBudgetItem](r.client, "rka_budget_items", "rka_id", "kode_mata_anggaran.asc", ids)
		},
		func() {
			versions, errV = loadRelated[model.RkaVersion](r.client, "rka_versions", "rka_id", "nomor_versi.asc", ids)
		},
	)
	for _, e := range []error{errA, errB, errV} {
		if e != nil {
			return nil, e
		}
	}
	for _, a := range activities {
		if d := byID[a.RkaID]; d != nil {
			d.Activities = append(d.Activities, a)
		}
	}
	for _, b := range items {
		if d := byID[b.RkaID]; d != nil {
			d.BudgetItems = append(d.BudgetItems, b)
		}
	}
	for _, v := range versions {
		if d := byID[v.RkaID]; d != nil {
			d.Versions = append(d.Versions, v)
		}
	}
	for _, d := range docs {
		countRkaUsage(d)
	}
	return docs, nil
}

func countRkaUsage(doc *model.RkaDocument) {
	doc.SisaAnggaran = doc.PaguTotal - doc.TotalTerpakai
	if doc.PaguTotal > 0 {
		doc.PersentaseSerapan = (doc.TotalTerpakai / doc.PaguTotal) * 100
	}
}

func (r *supabaseRkaRepository) FindByID(id string) (*model.RkaDocument, error) {
	var docs []*model.RkaDocument
	err := r.client.Select("rka_documents", map[string]string{
		"id":    fmt.Sprintf("eq.%s", id),
		"limit": "1",
	}, &docs)
	if err != nil || len(docs) == 0 {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}
	doc := docs[0]
	r.loadRelations(doc)
	return doc, nil
}

func (r *supabaseRkaRepository) FindByYear(tahun string) (*model.RkaDocument, error) {
	var docs []*model.RkaDocument
	err := r.client.Select("rka_documents", map[string]string{
		"tahun_anggaran": fmt.Sprintf("eq.%s", tahun),
		"limit":          "1",
	}, &docs)
	if err != nil || len(docs) == 0 {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}

	doc := docs[0]
	r.loadRelations(doc)
	return doc, nil
}

func (r *supabaseRkaRepository) loadRelations(doc *model.RkaDocument) {
	var (
		activities []*model.RkaActivity
		items      []*model.RkaBudgetItem
		versions   []*model.RkaVersion
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			_ = r.client.Select("rka_activities", map[string]string{
				"rka_id": fmt.Sprintf("eq.%s", doc.ID),
				"order":  "triwulan.asc",
			}, &activities)
		},
		func() {
			_ = r.client.Select("rka_budget_items", map[string]string{
				"rka_id": fmt.Sprintf("eq.%s", doc.ID),
				"order":  "kode_mata_anggaran.asc",
			}, &items)
		},
		func() {
			_ = r.client.Select("rka_versions", map[string]string{
				"rka_id": fmt.Sprintf("eq.%s", doc.ID),
				"order":  "nomor_versi.asc",
			}, &versions)
		},
	)

	doc.Activities = activities
	doc.BudgetItems = items
	doc.Versions = versions
	countRkaUsage(doc)
}

func (r *supabaseRkaRepository) Create(doc *model.RkaDocument) (*model.RkaDocument, error) {
	if !isUUID(doc.ID) {
		doc.ID = uuid.New().String()
	}

	docPayload := map[string]interface{}{
		"id":             doc.ID,
		"tahun_anggaran": string(doc.TahunAnggaran),
		"status":         string(doc.Status),
		"pagu_total":     doc.PaguTotal,
		"total_terpakai": 0,
	}
	if doc.Judul != "" {
		docPayload["judul"] = doc.Judul
	}
	if isUUID(doc.DibuatOleh) {
		docPayload["dibuat_oleh"] = doc.DibuatOleh
	}
	if len(doc.WorkflowState) > 0 && string(doc.WorkflowState) != "null" {
		docPayload["workflow_state"] = doc.WorkflowState
	}

	if err := r.client.Insert("rka_documents", docPayload, nil); err != nil {
		return nil, fmt.Errorf("gagal membuat dokumen RKA: %w", err)
	}
	if err := r.syncRelational(doc.ID, doc); err != nil {
		return nil, err
	}
	return r.FindByID(doc.ID)
}

// Update menyimpan keadaan dokumen (status, pagu, alur kerja lengkap) lalu menyelaraskan
// tabel kegiatan & pos anggaran yang dipakai realisasi dan perjalanan dinas.
func (r *supabaseRkaRepository) Update(tahun string, doc *model.RkaDocument) (*model.RkaDocument, error) {
	existing, err := r.resolveDocMeta(tahun)
	if err != nil {
		return nil, err
	}
	payload := map[string]interface{}{
		"pagu_total": doc.PaguTotal,
		"updated_at": time.Now().UTC().Format(time.RFC3339),
	}
	if doc.Status != "" {
		payload["status"] = string(doc.Status)
	}
	if doc.Judul != "" {
		payload["judul"] = doc.Judul
	}
	if len(doc.WorkflowState) > 0 && string(doc.WorkflowState) != "null" {
		payload["workflow_state"] = doc.WorkflowState
	}
	if err := r.client.Update("rka_documents", map[string]string{
		"id": fmt.Sprintf("eq.%s", existing.ID),
	}, payload, nil); err != nil {
		return nil, fmt.Errorf("gagal memperbarui dokumen RKA: %w", err)
	}
	if err := r.syncRelational(existing.ID, doc); err != nil {
		return nil, err
	}
	return r.FindByID(existing.ID)
}

var rkaExecStatusDB = map[string]string{
	"BELUM_DILAKSANAKAN": "BELUM_TERLAKSANA",
	"BERJALAN":           "SEDANG_BERJALAN",
}

func validDate(s string) bool {
	_, err := time.Parse("2006-01-02", s)
	return err == nil
}

func clampQuarter(q int) int {
	if q < 1 || q > 4 {
		return 1
	}
	return q
}

func orDefault(v, def string) string {
	if v == "" {
		return def
	}
	return v
}

func activityUnchanged(prev *model.RkaActivity, act *model.RkaActivity, execStatus string) bool {
	if prev == nil {
		return false
	}
	prevMulai := prev.JadwalMulai
	if len(prevMulai) >= 10 {
		prevMulai = prevMulai[:10]
	}
	prevSelesai := prev.JadwalSelesai
	if len(prevSelesai) >= 10 {
		prevSelesai = prevSelesai[:10]
	}
	wantMulai := ""
	if validDate(act.JadwalMulai) {
		wantMulai = act.JadwalMulai
	}
	wantSelesai := ""
	if validDate(act.JadwalSelesai) {
		wantSelesai = act.JadwalSelesai
	}
	wantPJ := ""
	if isUUID(act.PenanggungJawabID) {
		wantPJ = act.PenanggungJawabID
	}
	return prev.NamaKegiatan == orDefault(act.NamaKegiatan, "Kegiatan Program Studi") &&
		prev.IndikatorKinerja == orDefault(act.IndikatorKinerja, "-") &&
		prev.TargetKinerja == act.TargetKinerja &&
		prev.Triwulan == clampQuarter(act.Triwulan) &&
		prev.StatusPelaksanaan == execStatus &&
		prev.IsActive == act.IsActive &&
		prevMulai == wantMulai &&
		prevSelesai == wantSelesai &&
		prev.PenanggungJawabID == wantPJ
}

func budgetItemUnchanged(prev *model.RkaBudgetItem, item *model.RkaBudgetItem, wantActivityID string) bool {
	if prev == nil {
		return false
	}
	return prev.KodeMataAnggaran == orDefault(item.KodeMataAnggaran, "POS") &&
		prev.NamaKegiatan == orDefault(item.NamaKegiatan, "Pos Anggaran") &&
		prev.Kategori == orDefault(item.Kategori, "LAINNYA") &&
		prev.SumberDana == orDefault(item.SumberDana, "RKAT_UNIVERSITAS") &&
		prev.Triwulan == clampQuarter(item.Triwulan) &&
		prev.AnggaranAlokasi == item.AnggaranAlokasi &&
		prev.IsActive == item.IsActive &&
		prev.ActivityID == wantActivityID
}

// syncRelational menulis kegiatan & pos anggaran ber-ID UUID ke tabelnya secara batch dan
// melewatkan baris yang tidak berubah agar penyimpanan tidak memicu puluhan roundtrip HTTP.
func (r *supabaseRkaRepository) syncRelational(rkaID string, doc *model.RkaDocument) error {
	if len(doc.Activities) == 0 && len(doc.BudgetItems) == 0 {
		return nil
	}
	concurrent := database.ConcurrentReads(r.client)
	var (
		existingActs  []*model.RkaActivity
		existingItems []*model.RkaBudgetItem
		actErr        error
		itemErr       error
	)
	parallel.Run(concurrent,
		func() {
			actErr = r.client.Select("rka_activities", map[string]string{"rka_id": fmt.Sprintf("eq.%s", rkaID)}, &existingActs)
		},
		func() {
			itemErr = r.client.Select("rka_budget_items", map[string]string{"rka_id": fmt.Sprintf("eq.%s", rkaID)}, &existingItems)
		},
	)
	if actErr != nil {
		return fmt.Errorf("gagal membaca kegiatan RKA: %w", actErr)
	}
	if itemErr != nil {
		return fmt.Errorf("gagal membaca pos anggaran RKA: %w", itemErr)
	}

	actByID := make(map[string]*model.RkaActivity, len(existingActs))
	for _, a := range existingActs {
		actByID[a.ID] = a
	}
	keepActs := map[string]bool{}
	var newActs []map[string]interface{}
	type rowPatch struct {
		id  string
		row map[string]interface{}
	}
	var updatedActs []rowPatch
	for _, act := range doc.Activities {
		if !isUUID(act.ID) || keepActs[act.ID] {
			continue
		}
		keepActs[act.ID] = true
		execStatus := orDefault(rkaExecStatusDB[act.StatusPelaksanaan], orDefault(act.StatusPelaksanaan, "BELUM_TERLAKSANA"))
		if prev, exists := actByID[act.ID]; exists {
			if activityUnchanged(prev, act, execStatus) {
				continue
			}
			row := map[string]interface{}{
				"nama_kegiatan":      orDefault(act.NamaKegiatan, "Kegiatan Program Studi"),
				"indikator_kinerja":  orDefault(act.IndikatorKinerja, "-"),
				"target_kinerja":     act.TargetKinerja,
				"triwulan":           clampQuarter(act.Triwulan),
				"status_pelaksanaan": execStatus,
				"is_active":          act.IsActive,
			}
			if validDate(act.JadwalMulai) {
				row["jadwal_mulai"] = act.JadwalMulai
			}
			if validDate(act.JadwalSelesai) {
				row["jadwal_selesai"] = act.JadwalSelesai
			}
			if isUUID(act.PenanggungJawabID) {
				row["penanggung_jawab_id"] = act.PenanggungJawabID
			}
			updatedActs = append(updatedActs, rowPatch{id: act.ID, row: row})
			continue
		}
		row := map[string]interface{}{
			"id":                 act.ID,
			"rka_id":             rkaID,
			"nama_kegiatan":      orDefault(act.NamaKegiatan, "Kegiatan Program Studi"),
			"indikator_kinerja":  orDefault(act.IndikatorKinerja, "-"),
			"target_kinerja":     act.TargetKinerja,
			"triwulan":           clampQuarter(act.Triwulan),
			"status_pelaksanaan": execStatus,
			"is_active":          act.IsActive,
		}
		if validDate(act.JadwalMulai) {
			row["jadwal_mulai"] = act.JadwalMulai
		}
		if validDate(act.JadwalSelesai) {
			row["jadwal_selesai"] = act.JadwalSelesai
		}
		if isUUID(act.PenanggungJawabID) {
			row["penanggung_jawab_id"] = act.PenanggungJawabID
		}
		newActs = append(newActs, row)
	}
	var deactivateActs []string
	for id, prev := range actByID {
		if !keepActs[id] && prev.IsActive {
			deactivateActs = append(deactivateActs, id)
		}
	}

	var (
		mu       sync.Mutex
		firstErr error
	)
	recordErr := func(err error) {
		if err == nil {
			return
		}
		mu.Lock()
		if firstErr == nil {
			firstErr = err
		}
		mu.Unlock()
	}

	// Kegiatan ditulis lebih dulu agar foreign key activity_id pada pos anggaran baru terpenuhi.
	var actJobs []func()
	if len(newActs) > 0 {
		actJobs = append(actJobs, func() {
			if err := insertBatch(r.client, "rka_activities", newActs); err != nil {
				recordErr(fmt.Errorf("gagal menyimpan kegiatan RKA: %w", err))
			}
		})
	}
	for _, p := range updatedActs {
		p := p
		actJobs = append(actJobs, func() {
			if err := r.client.Update("rka_activities", map[string]string{"id": fmt.Sprintf("eq.%s", p.id)}, p.row, nil); err != nil {
				recordErr(fmt.Errorf("gagal memperbarui kegiatan RKA: %w", err))
			}
		})
	}
	if len(deactivateActs) > 0 {
		actJobs = append(actJobs, func() {
			_ = r.client.Update("rka_activities", map[string]string{"id": "in.(" + strings.Join(deactivateActs, ",") + ")"}, map[string]interface{}{"is_active": false}, nil)
		})
	}
	parallel.Run(concurrent, actJobs...)
	if firstErr != nil {
		return firstErr
	}

	items := doc.BudgetItems
	for _, act := range doc.Activities {
		for _, it := range act.BudgetItems {
			if it.ActivityID == "" {
				it.ActivityID = act.ID
			}
			items = append(items, it)
		}
	}
	itemByID := make(map[string]*model.RkaBudgetItem, len(existingItems))
	for _, it := range existingItems {
		itemByID[it.ID] = it
	}
	keepItems := map[string]bool{}
	var newItems []map[string]interface{}
	var updatedItems []rowPatch
	for _, item := range items {
		if !isUUID(item.ID) || keepItems[item.ID] {
			continue
		}
		keepItems[item.ID] = true
		wantActID := ""
		if isUUID(item.ActivityID) && keepActs[item.ActivityID] {
			wantActID = item.ActivityID
		}
		if prev, exists := itemByID[item.ID]; exists {
			if budgetItemUnchanged(prev, item, wantActID) {
				continue
			}
			row := map[string]interface{}{
				"kode_mata_anggaran": orDefault(item.KodeMataAnggaran, "POS"),
				"nama_kegiatan":      orDefault(item.NamaKegiatan, "Pos Anggaran"),
				"kategori":           orDefault(item.Kategori, "LAINNYA"),
				"sumber_dana":        orDefault(item.SumberDana, "RKAT_UNIVERSITAS"),
				"triwulan":           clampQuarter(item.Triwulan),
				"anggaran_alokasi":   item.AnggaranAlokasi,
				"is_active":          item.IsActive,
			}
			if wantActID != "" {
				row["activity_id"] = wantActID
			}
			updatedItems = append(updatedItems, rowPatch{id: item.ID, row: row})
			continue
		}
		row := map[string]interface{}{
			"id":                 item.ID,
			"rka_id":             rkaID,
			"kode_mata_anggaran": orDefault(item.KodeMataAnggaran, "POS"),
			"nama_kegiatan":      orDefault(item.NamaKegiatan, "Pos Anggaran"),
			"kategori":           orDefault(item.Kategori, "LAINNYA"),
			"sumber_dana":        orDefault(item.SumberDana, "RKAT_UNIVERSITAS"),
			"triwulan":           clampQuarter(item.Triwulan),
			"anggaran_alokasi":   item.AnggaranAlokasi,
			"anggaran_terpakai":  0,
			"is_active":          item.IsActive,
		}
		if wantActID != "" {
			row["activity_id"] = wantActID
		}
		newItems = append(newItems, row)
	}
	var deactivateItems []string
	for id, prev := range itemByID {
		if !keepItems[id] && prev.IsActive {
			deactivateItems = append(deactivateItems, id)
		}
	}

	var itemJobs []func()
	if len(newItems) > 0 {
		itemJobs = append(itemJobs, func() {
			if err := insertBatch(r.client, "rka_budget_items", newItems); err != nil {
				recordErr(fmt.Errorf("gagal menyimpan pos anggaran RKA: %w", err))
			}
		})
	}
	for _, p := range updatedItems {
		p := p
		itemJobs = append(itemJobs, func() {
			if err := r.client.Update("rka_budget_items", map[string]string{"id": fmt.Sprintf("eq.%s", p.id)}, p.row, nil); err != nil {
				recordErr(fmt.Errorf("gagal memperbarui pos anggaran RKA: %w", err))
			}
		})
	}
	if len(deactivateItems) > 0 {
		itemJobs = append(itemJobs, func() {
			_ = r.client.Update("rka_budget_items", map[string]string{"id": "in.(" + strings.Join(deactivateItems, ",") + ")"}, map[string]interface{}{"is_active": false}, nil)
		})
	}
	parallel.Run(concurrent, itemJobs...)
	return firstErr
}

func (r *supabaseRkaRepository) AddRealization(realization *model.RkaRealization) error {
	if !isUUID(realization.BudgetItemId) {
		return errors.New("pos anggaran belum tersimpan di database; simpan dokumen RKA terlebih dahulu")
	}
	var items []struct {
		ID    string `json:"id"`
		RkaID string `json:"rka_id"`
	}
	if err := r.client.Select("rka_budget_items", map[string]string{
		"id": fmt.Sprintf("eq.%s", realization.BudgetItemId), "select": "id,rka_id", "limit": "1",
	}, &items); err != nil || len(items) == 0 {
		return errors.New("pos anggaran tidak ditemukan")
	}
	if !isUUID(realization.ID) {
		realization.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                realization.ID,
		"budget_item_id":    realization.BudgetItemId,
		"uraian":            realization.Uraian,
		"nominal":           realization.Nominal,
		"tanggal_realisasi": realization.TanggalRealisasi,
		"sumber_pencatatan": orDefault(realization.SumberPencatatan, "MANUAL"),
	}
	if realization.TravelOrderID != "" {
		payload["travel_order_id"] = realization.TravelOrderID
		payload["sumber_pencatatan"] = "PERJALANAN_DINAS"
	}
	if realization.BuktiTransaksiURL != "" {
		payload["bukti_transaksi_url"] = realization.BuktiTransaksiURL
	}
	if isUUID(realization.DicatatOleh) {
		payload["dicatat_oleh"] = realization.DicatatOleh
	}
	if len(realization.ClientState) > 0 && string(realization.ClientState) != "null" {
		payload["client_state"] = realization.ClientState
	}
	if err := r.client.Insert("rka_realizations", payload, nil); err != nil {
		return fmt.Errorf("gagal menyimpan realisasi anggaran: %w", err)
	}
	r.recomputeUsage(items[0].RkaID, realization.BudgetItemId)
	return nil
}

// recomputeUsage menghitung ulang anggaran terpakai pos & dokumen dari tabel realisasi.
func (r *supabaseRkaRepository) recomputeUsage(rkaID, budgetItemID string) {
	concurrent := database.ConcurrentReads(r.client)
	var ids []struct {
		ID string `json:"id"`
	}
	_ = r.client.Select("rka_budget_items", map[string]string{"rka_id": fmt.Sprintf("eq.%s", rkaID), "select": "id"}, &ids)
	if len(ids) == 0 {
		return
	}
	list := make([]string, 0, len(ids))
	for _, it := range ids {
		list = append(list, it.ID)
	}
	var rows []struct {
		BudgetItemID string  `json:"budget_item_id"`
		Nominal      float64 `json:"nominal"`
	}
	_ = r.client.Select("rka_realizations", map[string]string{
		"budget_item_id": fmt.Sprintf("in.(%s)", strings.Join(list, ",")),
		"select":         "budget_item_id,nominal",
	}, &rows)
	var itemUsed, docUsed float64
	for _, row := range rows {
		docUsed += row.Nominal
		if row.BudgetItemID == budgetItemID {
			itemUsed += row.Nominal
		}
	}
	parallel.Run(concurrent,
		func() {
			_ = r.client.Update("rka_budget_items", map[string]string{"id": fmt.Sprintf("eq.%s", budgetItemID)}, map[string]interface{}{"anggaran_terpakai": itemUsed}, nil)
		},
		func() {
			_ = r.client.Update("rka_documents", map[string]string{"id": fmt.Sprintf("eq.%s", rkaID)}, map[string]interface{}{"total_terpakai": docUsed}, nil)
		},
	)
}

func (r *supabaseRkaRepository) FindRealizations(tahun string) ([]*model.RkaRealization, error) {
	doc, err := r.resolveDocMeta(tahun)
	if err != nil {
		return nil, err
	}
	var itemRows []struct {
		ID string `json:"id"`
	}
	if err := r.client.Select("rka_budget_items", map[string]string{
		"rka_id": fmt.Sprintf("eq.%s", doc.ID),
		"select": "id",
	}, &itemRows); err != nil {
		return nil, fmt.Errorf("gagal membaca pos anggaran RKA: %w", err)
	}
	out := []*model.RkaRealization{}
	if len(itemRows) == 0 {
		return out, nil
	}
	ids := make([]string, 0, len(itemRows))
	for _, it := range itemRows {
		ids = append(ids, it.ID)
	}
	if err := r.client.Select("rka_realizations", map[string]string{
		"budget_item_id": fmt.Sprintf("in.(%s)", strings.Join(ids, ",")),
		"order":          "tanggal_realisasi.desc",
	}, &out); err != nil {
		return nil, fmt.Errorf("gagal mengambil realisasi RKA: %w", err)
	}
	return out, nil
}

func (r *supabaseRkaRepository) GetSerapan(tahun string) (*model.RkaSerapan, error) {
	doc, err := r.FindByYear(tahun)
	if err != nil {
		return nil, err
	}
	return computeRkaSerapan(doc), nil
}

func (r *supabaseRkaRepository) getOrCreateWorkingVersion(doc *model.RkaDocument) (*model.RkaVersion, error) {
	var versions []*model.RkaVersion
	_ = r.client.Select("rka_versions", map[string]string{
		"rka_id": fmt.Sprintf("eq.%s", doc.ID),
		"order":  "nomor_versi.desc",
	}, &versions)

	for _, v := range versions {
		switch v.Status {
		case "DRAFT", "DRAF", "PERLU_REVISI", "DIAJUKAN":
			return v, nil
		}
	}

	// Buat draf versi baru jika belum ada
	nextVer := len(versions) + 1
	newVer := &model.RkaVersion{
		ID:               uuid.New().String(),
		RkaID:            doc.ID,
		NomorVersi:       nextVer,
		Status:           "DRAFT",
		RowVersion:       1,
		CatatanPerubahan: fmt.Sprintf("Draf revisi versi %d", nextVer),
		CreatedAt:        time.Now(),
	}
	_ = r.client.Insert("rka_versions", map[string]interface{}{
		"id":                newVer.ID,
		"rka_id":            newVer.RkaID,
		"nomor_versi":       newVer.NomorVersi,
		"status":            newVer.Status,
		"row_version":       newVer.RowVersion,
		"catatan_perubahan": newVer.CatatanPerubahan,
	}, nil)

	return newVer, nil
}

func (r *supabaseRkaRepository) GetWorkingVersion(rkaIDOrYear string) (*model.RkaVersion, error) {
	doc, err := r.resolveDocMeta(rkaIDOrYear)
	if err != nil {
		return nil, err
	}
	return r.getOrCreateWorkingVersion(doc)
}

func (r *supabaseRkaRepository) UpdateWorkingVersion(rkaIDOrYear string, ifMatchVersion int, payload map[string]interface{}) (*model.RkaVersion, error) {
	doc, err := r.resolveDocMeta(rkaIDOrYear)
	if err != nil {
		return nil, err
	}
	ver, err := r.getOrCreateWorkingVersion(doc)
	if err != nil {
		return nil, err
	}

	// Optimistic Locking Check
	if ifMatchVersion > 0 && ifMatchVersion != ver.RowVersion {
		return nil, errors.New("konflik versi kerja: data telah diperbarui oleh pengguna lain (precondition failed)")
	}

	ver.RowVersion++
	ver.DraftPayload = payload
	if ver.Status != "DIAJUKAN" && ver.Status != "PERLU_REVISI" {
		ver.Status = "DRAFT"
	}

	updatePayload := map[string]interface{}{
		"row_version":   ver.RowVersion,
		"draft_payload": payload,
		"status":        ver.Status,
	}
	if cat, ok := payload["catatan_perubahan"].(string); ok && cat != "" {
		updatePayload["catatan_perubahan"] = cat
		ver.CatatanPerubahan = cat
	}

	err = r.client.Update("rka_versions", map[string]string{
		"id": fmt.Sprintf("eq.%s", ver.ID),
	}, updatePayload, nil)
	if err != nil {
		return nil, err
	}

	if judul, ok := payload["judul"].(string); ok && strings.TrimSpace(judul) != "" &&
		(doc.Status == model.BudgetStatusDraft || doc.Status == model.BudgetStatusDraf) {
		_ = r.client.Update("rka_documents", map[string]string{
			"id": fmt.Sprintf("eq.%s", doc.ID),
		}, map[string]interface{}{
			"judul":      strings.TrimSpace(judul),
			"updated_at": time.Now().UTC().Format(time.RFC3339),
		}, nil)
	}

	return ver, nil
}

func (r *supabaseRkaRepository) SubmitWorkingVersion(rkaIDOrYear string) error {
	ver, err := r.GetWorkingVersion(rkaIDOrYear)
	if err != nil {
		return err
	}
	ver.Status = "DIAJUKAN"
	return r.client.Update("rka_versions", map[string]string{
		"id": fmt.Sprintf("eq.%s", ver.ID),
	}, map[string]interface{}{
		"status": "DIAJUKAN",
	}, nil)
}

func (r *supabaseRkaRepository) GetVersionDiff(rkaIDOrYear string, nomorVersi int) (map[string]interface{}, error) {
	doc, err := r.resolveDoc(rkaIDOrYear)
	if err != nil {
		return nil, err
	}

	var versions []*model.RkaVersion
	_ = r.client.Select("rka_versions", map[string]string{
		"rka_id":      fmt.Sprintf("eq.%s", doc.ID),
		"nomor_versi": fmt.Sprintf("eq.%d", nomorVersi),
		"limit":       "1",
	}, &versions)

	if len(versions) == 0 {
		return nil, errors.New("versi RKA tidak ditemukan")
	}

	targetVer := versions[0]
	return computeVersionDiff(doc, targetVer), nil
}

func (r *supabaseRkaRepository) DecideVersion(rkaIDOrYear string, nomorVersi int, approved bool, actorID string) error {
	doc, err := r.resolveDocMeta(rkaIDOrYear)
	if err != nil {
		return err
	}

	var versions []*model.RkaVersion
	_ = r.client.Select("rka_versions", map[string]string{
		"rka_id":      fmt.Sprintf("eq.%s", doc.ID),
		"nomor_versi": fmt.Sprintf("eq.%d", nomorVersi),
		"limit":       "1",
	}, &versions)

	if len(versions) == 0 {
		return errors.New("versi RKA tidak ditemukan")
	}
	targetVer := versions[0]

	if !approved {
		return r.client.Update("rka_versions", map[string]string{
			"id": fmt.Sprintf("eq.%s", targetVer.ID),
		}, map[string]interface{}{
			"status": "DITOLAK",
		}, nil)
	}

	// Panggil Stored Procedure app.apply_rka_version(targetVer.ID)
	var rpcResult map[string]interface{}
	err = r.client.RPC("apply_rka_version", map[string]interface{}{
		"p_version": targetVer.ID,
	}, &rpcResult)
	return err
}

func (r *supabaseRkaRepository) CloseRka(rkaIDOrYear string) error {
	doc, err := r.resolveDocMeta(rkaIDOrYear)
	if err != nil {
		return err
	}
	return r.client.Update("rka_documents", map[string]string{
		"id": fmt.Sprintf("eq.%s", doc.ID),
	}, map[string]interface{}{
		"status": "DITUTUP",
	}, nil)
}

// resolveDocMeta mengambil baris rka_documents tanpa memuat 3 tabel anak.
func (r *supabaseRkaRepository) resolveDocMeta(rkaIDOrYear string) (*model.RkaDocument, error) {
	filter := map[string]string{"limit": "1"}
	if isUUID(rkaIDOrYear) {
		filter["id"] = fmt.Sprintf("eq.%s", rkaIDOrYear)
	} else {
		filter["tahun_anggaran"] = fmt.Sprintf("eq.%s", rkaIDOrYear)
	}
	var docs []*model.RkaDocument
	if err := r.client.Select("rka_documents", filter, &docs); err == nil && len(docs) > 0 {
		return docs[0], nil
	}
	// Fallback bila parameter berupa tahun non-angka atau ID non-UUID.
	fallback := map[string]string{"limit": "1"}
	if isUUID(rkaIDOrYear) {
		fallback["tahun_anggaran"] = fmt.Sprintf("eq.%s", rkaIDOrYear)
	} else {
		fallback["id"] = fmt.Sprintf("eq.%s", rkaIDOrYear)
	}
	if err := r.client.Select("rka_documents", fallback, &docs); err == nil && len(docs) > 0 {
		return docs[0], nil
	}
	return nil, errors.New("dokumen RKA tidak ditemukan")
}

func (r *supabaseRkaRepository) resolveDoc(rkaIDOrYear string) (*model.RkaDocument, error) {
	doc, err := r.FindByYear(rkaIDOrYear)
	if err == nil && doc != nil {
		return doc, nil
	}
	return r.FindByID(rkaIDOrYear)
}

// ============================================================
// In-Memory Implementation
// ============================================================

type memoryRkaRepository struct {
	mu           sync.RWMutex
	docs         map[string]*model.RkaDocument
	realizations map[string][]*model.RkaRealization
}

func NewMemoryRkaRepository() RkaRepository {
	repo := &memoryRkaRepository{
		docs:         make(map[string]*model.RkaDocument),
		realizations: make(map[string][]*model.RkaRealization),
	}
	return repo
}

func (r *memoryRkaRepository) FindAll() ([]*model.RkaDocument, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	res := make([]*model.RkaDocument, 0, len(r.docs))
	for _, d := range r.docs {
		res = append(res, d)
	}
	return res, nil
}

func (r *memoryRkaRepository) FindByID(id string) (*model.RkaDocument, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, d := range r.docs {
		if d.ID == id {
			return d, nil
		}
	}
	return nil, errors.New("dokumen RKA tidak ditemukan")
}

func (r *memoryRkaRepository) FindByYear(tahun string) (*model.RkaDocument, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	d, ok := r.docs[tahun]
	if !ok {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}
	return d, nil
}

func (r *memoryRkaRepository) Create(doc *model.RkaDocument) (*model.RkaDocument, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if doc.ID == "" {
		doc.ID = uuid.New().String()
	}
	for _, item := range doc.BudgetItems {
		if item.ID == "" {
			item.ID = uuid.New().String()
		}
		item.RkaID = doc.ID
		item.IsActive = true
		item.SisaAnggaran = item.AnggaranAlokasi - item.AnggaranTerpakai
	}
	doc.SisaAnggaran = doc.PaguTotal - doc.TotalTerpakai
	if doc.PaguTotal > 0 {
		doc.PersentaseSerapan = (doc.TotalTerpakai / doc.PaguTotal) * 100
	}
	doc.Versions = []*model.RkaVersion{
		{
			ID:               uuid.New().String(),
			RkaID:            doc.ID,
			NomorVersi:       1,
			Status:           "DISETUJUI",
			RowVersion:       1,
			CatatanPerubahan: "Penyusunan RKA awal tahun anggaran " + string(doc.TahunAnggaran),
			CreatedAt:        time.Now(),
		},
	}
	doc.CreatedAt = time.Now()
	doc.UpdatedAt = time.Now()
	r.docs[string(doc.TahunAnggaran)] = doc
	return doc, nil
}

func (r *memoryRkaRepository) Update(tahun string, doc *model.RkaDocument) (*model.RkaDocument, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing := r.resolveDocInternal(tahun)
	if existing == nil {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}
	if doc.Judul != "" {
		existing.Judul = doc.Judul
	}
	existing.PaguTotal = doc.PaguTotal
	existing.Status = doc.Status
	if len(doc.BudgetItems) > 0 {
		prevUsedByID := make(map[string]float64, len(existing.BudgetItems))
		for _, old := range existing.BudgetItems {
			prevUsedByID[old.ID] = old.AnggaranTerpakai
		}
		var sumPagu, sumUsed float64
		for _, item := range doc.BudgetItems {
			if item.ID == "" {
				item.ID = uuid.New().String()
			}
			item.RkaID = existing.ID
			if item.AnggaranTerpakai == 0 && prevUsedByID[item.ID] > 0 {
				item.AnggaranTerpakai = prevUsedByID[item.ID]
			}
			item.SisaAnggaran = item.AnggaranAlokasi - item.AnggaranTerpakai
			if item.IsActive {
				sumPagu += item.AnggaranAlokasi
				sumUsed += item.AnggaranTerpakai
			}
		}
		existing.BudgetItems = doc.BudgetItems
		if sumPagu > 0 {
			existing.PaguTotal = sumPagu
		}
		existing.TotalTerpakai = sumUsed
		existing.SisaAnggaran = existing.PaguTotal - existing.TotalTerpakai
		if existing.PaguTotal > 0 {
			existing.PersentaseSerapan = (existing.TotalTerpakai / existing.PaguTotal) * 100
		} else {
			existing.PersentaseSerapan = 0
		}
	}
	if len(doc.Activities) > 0 {
		existing.Activities = doc.Activities
	}
	if len(doc.WorkflowState) > 0 && string(doc.WorkflowState) != "null" {
		existing.WorkflowState = doc.WorkflowState
	}
	existing.UpdatedAt = time.Now()
	return existing, nil
}

func (r *memoryRkaRepository) AddRealization(realization *model.RkaRealization) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if realization.ID == "" {
		realization.ID = uuid.New().String()
	}
	realization.CreatedAt = time.Now()
	r.realizations[realization.BudgetItemId] = append(r.realizations[realization.BudgetItemId], realization)

	// Update budget item terpakai & document total
	for _, d := range r.docs {
		for _, item := range d.BudgetItems {
			if item.ID == realization.BudgetItemId {
				item.AnggaranTerpakai += realization.Nominal
				item.SisaAnggaran = item.AnggaranAlokasi - item.AnggaranTerpakai
				d.TotalTerpakai += realization.Nominal
				d.SisaAnggaran = d.PaguTotal - d.TotalTerpakai
				if d.PaguTotal > 0 {
					d.PersentaseSerapan = (d.TotalTerpakai / d.PaguTotal) * 100
				}
				return nil
			}
		}
	}
	return nil
}

func (r *memoryRkaRepository) FindRealizations(tahun string) ([]*model.RkaRealization, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	d := r.resolveDocInternal(tahun)
	if d == nil {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}
	out := []*model.RkaRealization{}
	for _, item := range d.BudgetItems {
		out = append(out, r.realizations[item.ID]...)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].TanggalRealisasi > out[j].TanggalRealisasi })
	return out, nil
}

func (r *memoryRkaRepository) GetSerapan(tahun string) (*model.RkaSerapan, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	d, ok := r.docs[tahun]
	if !ok {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}
	return computeRkaSerapan(d), nil
}

func (r *memoryRkaRepository) GetWorkingVersion(rkaIDOrYear string) (*model.RkaVersion, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	doc := r.resolveDocInternal(rkaIDOrYear)
	if doc == nil {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}

	for i := len(doc.Versions) - 1; i >= 0; i-- {
		v := doc.Versions[i]
		if v.Status == "DRAFT" || v.Status == "DRAF" || v.Status == "PERLU_REVISI" || v.Status == "DIAJUKAN" {
			return v, nil
		}
	}

	// Create new draft version
	nextVer := len(doc.Versions) + 1
	working := &model.RkaVersion{
		ID:               uuid.New().String(),
		RkaID:            doc.ID,
		NomorVersi:       nextVer,
		Status:           "DRAFT",
		RowVersion:       1,
		CatatanPerubahan: fmt.Sprintf("Draf revisi versi %d", nextVer),
		DraftPayload: map[string]interface{}{
			"budget_items": doc.BudgetItems,
			"activities":   doc.Activities,
		},
		CreatedAt: time.Now(),
	}
	doc.Versions = append(doc.Versions, working)
	return working, nil
}

func (r *memoryRkaRepository) UpdateWorkingVersion(rkaIDOrYear string, ifMatchVersion int, payload map[string]interface{}) (*model.RkaVersion, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	doc := r.resolveDocInternal(rkaIDOrYear)
	if doc == nil {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}

	var working *model.RkaVersion
	for i := len(doc.Versions) - 1; i >= 0; i-- {
		v := doc.Versions[i]
		if v.Status == "DRAFT" || v.Status == "DRAF" || v.Status == "PERLU_REVISI" || v.Status == "DIAJUKAN" {
			working = v
			break
		}
	}

	if working == nil {
		nextVer := len(doc.Versions) + 1
		working = &model.RkaVersion{
			ID:         uuid.New().String(),
			RkaID:      doc.ID,
			NomorVersi: nextVer,
			Status:     "DRAFT",
			RowVersion: 1,
			CreatedAt:  time.Now(),
		}
		doc.Versions = append(doc.Versions, working)
	}

	// Optimistic locking verification
	if ifMatchVersion > 0 && ifMatchVersion != working.RowVersion {
		return nil, errors.New("konflik versi kerja: data telah diperbarui oleh pengguna lain (precondition failed)")
	}

	working.RowVersion++
	working.DraftPayload = payload
	if working.Status != "DIAJUKAN" && working.Status != "PERLU_REVISI" {
		working.Status = "DRAFT"
	}
	if cat, ok := payload["catatan_perubahan"].(string); ok && cat != "" {
		working.CatatanPerubahan = cat
	}
	if judul, ok := payload["judul"].(string); ok && strings.TrimSpace(judul) != "" &&
		(doc.Status == model.BudgetStatusDraft || doc.Status == model.BudgetStatusDraf) {
		doc.Judul = strings.TrimSpace(judul)
		doc.UpdatedAt = time.Now()
	}
	return working, nil
}

func (r *memoryRkaRepository) SubmitWorkingVersion(rkaIDOrYear string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	doc := r.resolveDocInternal(rkaIDOrYear)
	if doc == nil {
		return errors.New("dokumen RKA tidak ditemukan")
	}
	for i := len(doc.Versions) - 1; i >= 0; i-- {
		v := doc.Versions[i]
		if v.Status == "DRAFT" || v.Status == "DRAF" || v.Status == "PERLU_REVISI" || v.Status == "DIAJUKAN" {
			v.Status = "DIAJUKAN"
			return nil
		}
	}
	return errors.New("tidak ada versi kerja aktif berstatus DRAFT untuk diajukan")
}

func (r *memoryRkaRepository) GetVersionDiff(rkaIDOrYear string, nomorVersi int) (map[string]interface{}, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	doc := r.resolveDocInternal(rkaIDOrYear)
	if doc == nil {
		return nil, errors.New("dokumen RKA tidak ditemukan")
	}
	var targetVer *model.RkaVersion
	for _, v := range doc.Versions {
		if v.NomorVersi == nomorVersi {
			targetVer = v
			break
		}
	}
	if targetVer == nil {
		return nil, errors.New("versi RKA tidak ditemukan")
	}
	return computeVersionDiff(doc, targetVer), nil
}

func (r *memoryRkaRepository) DecideVersion(rkaIDOrYear string, nomorVersi int, approved bool, actorID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	doc := r.resolveDocInternal(rkaIDOrYear)
	if doc == nil {
		return errors.New("dokumen RKA tidak ditemukan")
	}
	var targetVer *model.RkaVersion
	for _, v := range doc.Versions {
		if v.NomorVersi == nomorVersi {
			targetVer = v
			break
		}
	}
	if targetVer == nil {
		return errors.New("versi RKA tidak ditemukan")
	}

	if !approved {
		targetVer.Status = "DITOLAK"
		return nil
	}

	// Terapkan versi (simulasi app.apply_rka_version) dan arsipkan snapshot versi sebelumnya (read-only)
	for _, v := range doc.Versions {
		if v.Status == "DISETUJUI" && v.NomorVersi != nomorVersi {
			v.Status = "DIGANTIKAN"
			if v.DraftPayload == nil {
				v.DraftPayload = map[string]interface{}{
					"budget_items": doc.BudgetItems,
					"activities":   doc.Activities,
					"pagu_total":   doc.PaguTotal,
				}
			}
		}
	}
	targetVer.Status = "DISETUJUI"
	doc.VersiAktifID = targetVer.ID

	// Terapkan payload ke budgetItems jika ada
	if targetVer.DraftPayload != nil {
		if rawItems, ok := targetVer.DraftPayload["budget_items"]; ok {
			rawJSON, _ := json.Marshal(rawItems)
			var newItems []*model.RkaBudgetItem
			if err := json.Unmarshal(rawJSON, &newItems); err == nil && len(newItems) > 0 {
				doc.BudgetItems = newItems
				var totalAlokasi float64
				for _, item := range doc.BudgetItems {
					totalAlokasi += item.AnggaranAlokasi
					item.SisaAnggaran = item.AnggaranAlokasi - item.AnggaranTerpakai
				}
				doc.PaguTotal = totalAlokasi
				doc.SisaAnggaran = doc.PaguTotal - doc.TotalTerpakai
				if doc.PaguTotal > 0 {
					doc.PersentaseSerapan = (doc.TotalTerpakai / doc.PaguTotal) * 100
				}
			}
		}
	}
	doc.Status = model.BudgetStatusAktif
	doc.UpdatedAt = time.Now()
	return nil
}

func (r *memoryRkaRepository) CloseRka(rkaIDOrYear string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	doc := r.resolveDocInternal(rkaIDOrYear)
	if doc == nil {
		return errors.New("dokumen RKA tidak ditemukan")
	}
	doc.Status = model.BudgetStatusDitutup
	doc.UpdatedAt = time.Now()
	return nil
}

func (r *memoryRkaRepository) resolveDocInternal(rkaIDOrYear string) *model.RkaDocument {
	if d, ok := r.docs[rkaIDOrYear]; ok {
		return d
	}
	for _, d := range r.docs {
		if d.ID == rkaIDOrYear {
			return d
		}
	}
	return nil
}

// ============================================================
// Helper Functions
// ============================================================

func computeRkaSerapan(doc *model.RkaDocument) *model.RkaSerapan {
	serapanPerKegiatan := make(map[string]float64)
	serapanPerPos := make(map[string]float64)
	serapanPerTriwulan := make(map[string]float64)

	paguTriwulan := make(map[int]float64)
	realTriwulan := make(map[int]float64)

	paguKategori := make(map[string]float64)
	realKategori := make(map[string]float64)

	for _, item := range doc.BudgetItems {
		var pct float64
		if item.AnggaranAlokasi > 0 {
			pct = (item.AnggaranTerpakai / item.AnggaranAlokasi) * 100
		}
		serapanPerPos[item.KodeMataAnggaran] = pct
		if item.Kategori != "" {
			paguKategori[item.Kategori] += item.AnggaranAlokasi
			realKategori[item.Kategori] += item.AnggaranTerpakai
		}
		if item.NamaKegiatan != "" {
			serapanPerKegiatan[item.NamaKegiatan] = pct
		}
		tw := item.Triwulan
		if tw < 1 || tw > 4 {
			tw = 1
		}
		paguTriwulan[tw] += item.AnggaranAlokasi
		realTriwulan[tw] += item.AnggaranTerpakai
	}

	for kat, p := range paguKategori {
		if p > 0 {
			serapanPerPos[kat] = (realKategori[kat] / p) * 100
		}
	}

	for tw := 1; tw <= 4; tw++ {
		key := fmt.Sprintf("TW%d", tw)
		if paguTriwulan[tw] > 0 {
			serapanPerTriwulan[key] = (realTriwulan[tw] / paguTriwulan[tw]) * 100
		}
	}

	now := time.Now()
	today := now.Format("2006-01-02")
	currentQuarter := (int(now.Month())-1)/3 + 1
	overdueCount := 0
	for _, act := range doc.Activities {
		if act.StatusPelaksanaan == "TERLAKSANA" {
			continue
		}
		isPastDate := act.JadwalSelesai != "" && act.JadwalSelesai < today
		isPastQuarter := (act.StatusPelaksanaan == "BELUM_DILAKSANAKAN" || act.StatusPelaksanaan == "BELUM_TERLAKSANA") &&
			act.Triwulan > 0 && act.Triwulan < currentQuarter
		if isPastDate || isPastQuarter {
			overdueCount++
		}
	}

	return &model.RkaSerapan{
		TahunAnggaran:          string(doc.TahunAnggaran),
		PaguTotal:              doc.PaguTotal,
		TotalTerpakai:          doc.TotalTerpakai,
		SisaAnggaran:           doc.SisaAnggaran,
		PersentaseSerapan:      doc.PersentaseSerapan,
		SerapanPerKegiatan:     serapanPerKegiatan,
		SerapanPerPos:          serapanPerPos,
		SerapanPerTriwulan:     serapanPerTriwulan,
		KegiatanMelewatiJadwal: overdueCount,
	}
}

func computeVersionDiff(activeDoc *model.RkaDocument, targetVer *model.RkaVersion) map[string]interface{} {
	diffItems := make([]map[string]interface{}, 0)
	var totalDelta float64

	// Parse items in version payload
	verItems := make([]*model.RkaBudgetItem, 0)
	if targetVer.DraftPayload != nil {
		if raw, ok := targetVer.DraftPayload["budget_items"]; ok {
			b, _ := json.Marshal(raw)
			_ = json.Unmarshal(b, &verItems)
		}
	}

	activeMap := make(map[string]*model.RkaBudgetItem)
	for _, item := range activeDoc.BudgetItems {
		activeMap[item.KodeMataAnggaran] = item
	}

	for _, vItem := range verItems {
		if aItem, exists := activeMap[vItem.KodeMataAnggaran]; exists {
			delta := vItem.AnggaranAlokasi - aItem.AnggaranAlokasi
			totalDelta += delta
			diffItems = append(diffItems, map[string]interface{}{
				"kode_pos":        vItem.KodeMataAnggaran,
				"nama_kegiatan":   vItem.NamaKegiatan,
				"tipe_perubahan":  "MODIFIKASI",
				"alokasi_sebelum": aItem.AnggaranAlokasi,
				"alokasi_sesudah": vItem.AnggaranAlokasi,
				"selisih":         delta,
			})
			delete(activeMap, vItem.KodeMataAnggaran)
		} else {
			totalDelta += vItem.AnggaranAlokasi
			diffItems = append(diffItems, map[string]interface{}{
				"kode_pos":        vItem.KodeMataAnggaran,
				"nama_kegiatan":   vItem.NamaKegiatan,
				"tipe_perubahan":  "TAMBAH",
				"alokasi_sebelum": 0,
				"alokasi_sesudah": vItem.AnggaranAlokasi,
				"selisih":         vItem.AnggaranAlokasi,
			})
		}
	}

	for _, aItem := range activeMap {
		totalDelta -= aItem.AnggaranAlokasi
		diffItems = append(diffItems, map[string]interface{}{
			"kode_pos":        aItem.KodeMataAnggaran,
			"nama_kegiatan":   aItem.NamaKegiatan,
			"tipe_perubahan":  "HAPUS",
			"alokasi_sebelum": aItem.AnggaranAlokasi,
			"alokasi_sesudah": 0,
			"selisih":         -aItem.AnggaranAlokasi,
		})
	}

	return map[string]interface{}{
		"rka_id":          activeDoc.ID,
		"nomor_versi":     targetVer.NomorVersi,
		"status":          targetVer.Status,
		"total_perubahan": len(diffItems),
		"selisih_total":   totalDelta,
		"rincian_diff":    diffItems,
	}
}

func ParseIfMatch(headerVal string) int {
	if headerVal == "" {
		return 0
	}
	clean := headerVal
	if len(clean) >= 2 && clean[0] == '"' && clean[len(clean)-1] == '"' {
		clean = clean[1 : len(clean)-1]
	}
	ver, err := strconv.Atoi(clean)
	if err != nil {
		return 0
	}
	return ver
}

func (r *supabaseRkaRepository) TripBudgetOptions() ([]model.TripBudgetOption, error) {
	var options []model.TripBudgetOption
	err := r.client.Select("simpro_trip_budget_options", map[string]string{"order": "kode_pos.asc"}, &options)
	return options, err
}
func (r *memoryRkaRepository) TripBudgetOptions() ([]model.TripBudgetOption, error) {
	docs, err := r.FindAll()
	if err != nil {
		return nil, err
	}
	options := []model.TripBudgetOption{}
	for _, doc := range docs {
		if doc.Status != model.BudgetStatusAktif {
			continue
		}
		for _, item := range doc.BudgetItems {
			if item.IsActive {
				options = append(options, model.TripBudgetOption{ID: item.ID, KodePos: item.KodeMataAnggaran, NamaPos: item.NamaKegiatan, SisaAnggaran: item.AnggaranAlokasi - item.AnggaranTerpakai})
			}
		}
	}
	return options, nil
}
