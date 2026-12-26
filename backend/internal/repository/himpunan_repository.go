package repository

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

type HimpunanRepository interface {
	FindAllProkers(periode, status string) ([]*model.HimpunanProker, error)
	CreateProker(p *model.HimpunanProker) (*model.HimpunanProker, error)
	FindAllProposals(prokerID, status string) ([]*model.HimpunanProposal, error)
	CreateProposal(p *model.HimpunanProposal) (*model.HimpunanProposal, error)
	VerifyProposalByKaprodi(id, action, catatan, kaprodiNama string) (*model.HimpunanProposal, error)
	FindAllLpjs(prokerID, status string) ([]*model.HimpunanLpj, error)
	CreateLpj(l *model.HimpunanLpj) (*model.HimpunanLpj, error)
	VerifyLpjByKaprodi(id, action, catatan, kaprodiNama string) (*model.HimpunanLpj, error)
	GetDeviationAnalysis() ([]*model.HimpunanDeviationReport, error)
	// Revisi oleh Pengurus Himpunan (lihat himpunan_revision_repository.go)
	FindProposalByID(id string) (*model.HimpunanProposal, error)
	ReviseProposal(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanProposal, error)
	FindLpjByID(id string) (*model.HimpunanLpj, error)
	ReviseLpj(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanLpj, error)
	// Tahap proker (lihat himpunan_proker_status_repository.go)
	UpdateProkerStatus(id, status string) error
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabaseHimpunanRepository struct {
	client *database.SupabaseClient
}

func NewSupabaseHimpunanRepository(client *database.SupabaseClient) HimpunanRepository {
	return &supabaseHimpunanRepository{client: client}
}

func (r *supabaseHimpunanRepository) FindAllProkers(periode, status string) ([]*model.HimpunanProker, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(periode) != "" {
		params["periode_kepengurusan"] = fmt.Sprintf("eq.%s", periode)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.HimpunanProker
	if err := r.client.Select("himpunan_prokers", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil proker himpunan: %w", err)
	}
	return list, nil
}

func (r *supabaseHimpunanRepository) CreateProker(p *model.HimpunanProker) (*model.HimpunanProker, error) {
	if p.ID == "" {
		p.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":                      p.ID,
		"nama_kegiatan":           p.NamaKegiatan,
		"tujuan":                  p.Tujuan,
		"indikator_keberhasilan":  p.IndikatorKeberhasilan,
		"periode_kepengurusan":    defaultStr(p.PeriodeKepengurusan, "2024/2025"),
		"tanggal_rencana_mulai":   p.TanggalRencanaMulai,
		"tanggal_rencana_selesai": p.TanggalRencanaSelesai,
		"total_anggaran_rencana":  p.TotalAnggaranRencana,
		"status":                  defaultStr(p.Status, "TERDAFTAR"),
	}
	var inserted []*model.HimpunanProker
	if err := r.client.Insert("himpunan_prokers", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menyimpan proker himpunan: %w", err)
	}
	for _, b := range p.AnggaranPerPos {
		_ = r.client.Insert("himpunan_budget_lines", map[string]interface{}{
			"id":               uuid.New().String(),
			"proker_id":        p.ID,
			"pos_anggaran":     b.PosAnggaran,
			"kategori":         defaultStr(b.Kategori, "OPERASIONAL"),
			"anggaran_rencana": b.AnggaranRencana,
		}, nil)
	}
	for _, s := range p.SumberDana {
		_ = r.client.Insert("himpunan_funding_sources", map[string]interface{}{
			"id":              uuid.New().String(),
			"proker_id":       p.ID,
			"sumber":          defaultStr(s.Sumber, "DANA_PRODI"),
			"rencana_nominal": s.RencanaNominal,
		}, nil)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return p, nil
}

func (r *supabaseHimpunanRepository) FindAllProposals(prokerID, status string) ([]*model.HimpunanProposal, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(prokerID) != "" {
		params["proker_id"] = fmt.Sprintf("eq.%s", prokerID)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.HimpunanProposal
	if err := r.client.Select("himpunan_proposals", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil proposal himpunan: %w", err)
	}
	return list, nil
}

func (r *supabaseHimpunanRepository) CreateProposal(p *model.HimpunanProposal) (*model.HimpunanProposal, error) {
	if p.ID == "" {
		p.ID = uuid.New().String()
	}
	audit := []model.HimpunanAuditLog{{
		ID:            uuid.New().String(),
		Waktu:         time.Now().UTC().Format(time.RFC3339),
		Aktor:         "Pengurus Himpunan",
		Peran:         "PENGURUS_HIMPUNAN",
		Aksi:          "PENGAJUAN",
		StatusSebelum: "DRAF",
		StatusSesudah: "DIAJUKAN",
	}}
	payload := map[string]interface{}{
		"id":                      p.ID,
		"proker_id":               p.ProkerID,
		"nomor_surat":             p.NomorSurat,
		"tanggal_pengajuan":       defaultStr(p.TanggalPengajuan, time.Now().Format("2006-01-02")),
		"total_anggaran_proposal": p.TotalAnggaranProposal,
		"berkas_proposal_url":     p.BerkasProposalURL,
		"status":                  "DIAJUKAN",
		"nomor_revisi":            0,
		"audit_trail":             audit,
	}
	var inserted []*model.HimpunanProposal
	if err := r.client.Insert("himpunan_proposals", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal mengajukan proposal: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return p, nil
}

func (r *supabaseHimpunanRepository) VerifyProposalByKaprodi(id, action, catatan, kaprodiNama string) (*model.HimpunanProposal, error) {
	var existing []*model.HimpunanProposal
	if err := r.client.Select("himpunan_proposals", map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}, &existing); err != nil || len(existing) == 0 {
		return nil, errors.New("proposal himpunan tidak ditemukan")
	}
	prop := existing[0]
	newStatus, aksi := mapHimpunanDecision(action)
	now := time.Now().UTC()
	audit := append(prop.AuditTrail, model.HimpunanAuditLog{
		ID:            uuid.New().String(),
		Waktu:         now.Format(time.RFC3339),
		Aktor:         defaultStr(kaprodiNama, "Dr. Ahmad Fauzi, M.T. (Kaprodi)"),
		Peran:         "KAPRODI",
		Aksi:          aksi,
		StatusSebelum: prop.Status,
		StatusSesudah: newStatus,
		Catatan:       catatan,
	})
	rev := prop.NomorRevisi
	if newStatus == "PERLU_REVISI" {
		rev++
	}
	payload := map[string]interface{}{
		"status":               newStatus,
		"catatan_kaprodi":      catatan,
		"disetujui_kaprodi_at": now.Format(time.RFC3339),
		"nomor_revisi":         rev,
		"audit_trail":          audit,
	}
	var updated []*model.HimpunanProposal
	if err := r.client.Update("himpunan_proposals", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memverifikasi proposal: %w", err)
	}
	if len(updated) > 0 {
		return updated[0], nil
	}
	return prop, nil
}

func (r *supabaseHimpunanRepository) FindAllLpjs(prokerID, status string) ([]*model.HimpunanLpj, error) {
	params := map[string]string{"order": "created_at.desc"}
	if strings.TrimSpace(prokerID) != "" {
		params["proker_id"] = fmt.Sprintf("eq.%s", prokerID)
	}
	if strings.TrimSpace(status) != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
	}
	var list []*model.HimpunanLpj
	if err := r.client.Select("himpunan_lpjs", params, &list); err != nil {
		return nil, fmt.Errorf("gagal mengambil LPJ himpunan: %w", err)
	}
	return list, nil
}

func (r *supabaseHimpunanRepository) CreateLpj(l *model.HimpunanLpj) (*model.HimpunanLpj, error) {
	if l.ID == "" {
		l.ID = uuid.New().String()
	}
	audit := []model.HimpunanAuditLog{{
		ID:            uuid.New().String(),
		Waktu:         time.Now().UTC().Format(time.RFC3339),
		Aktor:         "Pengurus Himpunan",
		Peran:         "PENGURUS_HIMPUNAN",
		Aksi:          "PENGAJUAN_LPJ",
		StatusSebelum: "DRAF",
		StatusSesudah: "DIAJUKAN",
	}}
	payload := map[string]interface{}{
		"id":                          l.ID,
		"proker_id":                   l.ProkerID,
		"proposal_id":                 l.ProposalID,
		"tanggal_pelaksanaan_mulai":   l.TanggalPelaksanaanMulai,
		"tanggal_pelaksanaan_selesai": l.TanggalPelaksanaanSelesai,
		"jumlah_peserta_realisasi":    l.JumlahPesertaRealisasi,
		"capaian_indikator":           l.CapaianIndikator,
		"total_biaya_realisasi":       l.TotalBiayaRealisasi,
		"total_dana_diterima":         l.TotalDanaDiterima,
		"berkas_lpj_url":              l.BerkasLpjURL,
		"bukti_kuitansi_count":        l.BuktiKuitansiCount,
		"tanggal_pengumpulan":         defaultStr(l.TanggalPengumpulan, time.Now().Format("2006-01-02")),
		"tenggat_pengumpulan":         defaultStr(l.TenggatPengumpulan, time.Now().AddDate(0, 0, 14).Format("2006-01-02")),
		"hari_keterlambatan":          l.HariKeterlambatan,
		"status":                      "DIAJUKAN",
		"nomor_revisi":                0,
		"audit_trail":                 audit,
	}
	var inserted []*model.HimpunanLpj
	if err := r.client.Insert("himpunan_lpjs", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal mengunggah LPJ: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return l, nil
}

func (r *supabaseHimpunanRepository) VerifyLpjByKaprodi(id, action, catatan, kaprodiNama string) (*model.HimpunanLpj, error) {
	var existing []*model.HimpunanLpj
	if err := r.client.Select("himpunan_lpjs", map[string]string{"id": fmt.Sprintf("eq.%s", id), "limit": "1"}, &existing); err != nil || len(existing) == 0 {
		return nil, errors.New("LPJ himpunan tidak ditemukan")
	}
	lpj := existing[0]
	newStatus, aksi := mapHimpunanDecision(action)
	now := time.Now().UTC()
	audit := append(lpj.AuditTrail, model.HimpunanAuditLog{
		ID:            uuid.New().String(),
		Waktu:         now.Format(time.RFC3339),
		Aktor:         defaultStr(kaprodiNama, "Dr. Ahmad Fauzi, M.T. (Kaprodi)"),
		Peran:         "KAPRODI",
		Aksi:          aksi + "_LPJ",
		StatusSebelum: lpj.Status,
		StatusSesudah: newStatus,
		Catatan:       catatan,
	})
	rev := lpj.NomorRevisi
	if newStatus == "PERLU_REVISI" {
		rev++
	}
	payload := map[string]interface{}{
		"status":               newStatus,
		"catatan_kaprodi":      catatan,
		"disetujui_kaprodi_at": now.Format(time.RFC3339),
		"nomor_revisi":         rev,
		"audit_trail":          audit,
	}
	var updated []*model.HimpunanLpj
	if err := r.client.Update("himpunan_lpjs", map[string]string{"id": fmt.Sprintf("eq.%s", id)}, payload, &updated); err != nil {
		return nil, fmt.Errorf("gagal memverifikasi LPJ: %w", err)
	}
	if len(updated) > 0 {
		return updated[0], nil
	}
	return lpj, nil
}

func (r *supabaseHimpunanRepository) GetDeviationAnalysis() ([]*model.HimpunanDeviationReport, error) {
	prokers, err := r.FindAllProkers("", "")
	if err != nil {
		return nil, err
	}
	proposals, _ := r.FindAllProposals("", "")
	lpjs, _ := r.FindAllLpjs("", "")
	return computeDeviationReports(prokers, proposals, lpjs), nil
}

// ============================================================
// Memory Implementation (Mock / Unit Testing)
// ============================================================

type memoryHimpunanRepository struct {
	mu        sync.RWMutex
	prokers   []*model.HimpunanProker
	proposals []*model.HimpunanProposal
	lpjs      []*model.HimpunanLpj
}

func NewMemoryHimpunanRepository() HimpunanRepository {
	now := time.Now()
	return &memoryHimpunanRepository{
		prokers: []*model.HimpunanProker{
			{
				ID:                    "proker-1",
				NamaKegiatan:          "SI-Fest 2024: National IT Competition & Expo",
				Tujuan:                "Kompetisi IT Nasional & Expo.",
				IndikatorKeberhasilan: "Minimal 150 tim peserta.",
				PeriodeKepengurusan:   "2024/2025",
				TanggalRencanaMulai:   "2024-10-10",
				TanggalRencanaSelesai: "2024-10-12",
				TotalAnggaranRencana:  28500000,
				Status:                "SELESAI",
				CreatedAt:             now,
			},
			{
				ID:                    "proker-2",
				NamaKegiatan:          "Workshop UI/UX Design & Modern Frontend",
				Tujuan:                "Pelatihan desain UI/UX.",
				IndikatorKeberhasilan: "Minimal 80 peserta aktif.",
				PeriodeKepengurusan:   "2024/2025",
				TanggalRencanaMulai:   "2024-11-20",
				TanggalRencanaSelesai: "2024-11-21",
				TotalAnggaranRencana:  6200000,
				Status:                "PROPOSAL_DIAJUKAN",
				CreatedAt:             now,
			},
		},
		proposals: []*model.HimpunanProposal{
			{
				ID:                    "prop-1",
				ProkerID:              "proker-2",
				NomorSurat:            "018/HIMSI/PROP/XI/2024",
				TanggalPengajuan:      "2024-11-01",
				TotalAnggaranProposal: 6200000,
				Status:                "DIAJUKAN",
				AuditTrail:            []model.HimpunanAuditLog{},
				CreatedAt:             now,
			},
		},
		lpjs: []*model.HimpunanLpj{
			{
				ID:                        "lpj-1",
				ProkerID:                  "proker-1",
				ProposalID:                "prop-0",
				TanggalPelaksanaanMulai:   "2024-10-10",
				TanggalPelaksanaanSelesai: "2024-10-12",
				JumlahPesertaRealisasi:    165,
				CapaianIndikator:          "Tercapai 165 tim",
				TotalBiayaRealisasi:       27450000,
				TotalDanaDiterima:         28500000,
				BuktiKuitansiCount:        18,
				TanggalPengumpulan:        "2024-10-20",
				TenggatPengumpulan:        "2024-10-26",
				Status:                    "DIAJUKAN",
				AuditTrail:                []model.HimpunanAuditLog{},
				CreatedAt:                 now,
			},
		},
	}
}

func (r *memoryHimpunanRepository) FindAllProkers(periode, status string) ([]*model.HimpunanProker, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.HimpunanProker
	for _, p := range r.prokers {
		if periode != "" && p.PeriodeKepengurusan != periode {
			continue
		}
		if status != "" && !strings.EqualFold(p.Status, status) {
			continue
		}
		out = append(out, p)
	}
	return out, nil
}

func (r *memoryHimpunanRepository) CreateProker(p *model.HimpunanProker) (*model.HimpunanProker, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p.ID == "" {
		p.ID = uuid.New().String()
	}
	if p.Status == "" {
		p.Status = "TERDAFTAR"
	}
	p.CreatedAt = time.Now()
	r.prokers = append([]*model.HimpunanProker{p}, r.prokers...)
	return p, nil
}

func (r *memoryHimpunanRepository) FindAllProposals(prokerID, status string) ([]*model.HimpunanProposal, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.HimpunanProposal
	for _, p := range r.proposals {
		if prokerID != "" && p.ProkerID != prokerID {
			continue
		}
		if status != "" && !strings.EqualFold(p.Status, status) {
			continue
		}
		out = append(out, p)
	}
	return out, nil
}

func (r *memoryHimpunanRepository) CreateProposal(p *model.HimpunanProposal) (*model.HimpunanProposal, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p.ID == "" {
		p.ID = uuid.New().String()
	}
	p.Status = "DIAJUKAN"
	p.CreatedAt = time.Now()
	r.proposals = append([]*model.HimpunanProposal{p}, r.proposals...)
	return p, nil
}

func (r *memoryHimpunanRepository) VerifyProposalByKaprodi(id, action, catatan, kaprodiNama string) (*model.HimpunanProposal, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	newStatus, aksi := mapHimpunanDecision(action)
	now := time.Now()
	for _, p := range r.proposals {
		if p.ID == id {
			p.AuditTrail = append(p.AuditTrail, model.HimpunanAuditLog{
				ID:            uuid.New().String(),
				Waktu:         now.Format(time.RFC3339),
				Aktor:         defaultStr(kaprodiNama, "Dr. Ahmad Fauzi, M.T. (Kaprodi)"),
				Peran:         "KAPRODI",
				Aksi:          aksi,
				StatusSebelum: p.Status,
				StatusSesudah: newStatus,
				Catatan:       catatan,
			})
			p.Status = newStatus
			p.CatatanKaprodi = &catatan
			p.DisetujuiKaprodiAt = &now
			if newStatus == "PERLU_REVISI" {
				p.NomorRevisi++
			}
			return p, nil
		}
	}
	return nil, errors.New("proposal himpunan tidak ditemukan")
}

func (r *memoryHimpunanRepository) FindAllLpjs(prokerID, status string) ([]*model.HimpunanLpj, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*model.HimpunanLpj
	for _, l := range r.lpjs {
		if prokerID != "" && l.ProkerID != prokerID {
			continue
		}
		if status != "" && !strings.EqualFold(l.Status, status) {
			continue
		}
		out = append(out, l)
	}
	return out, nil
}

func (r *memoryHimpunanRepository) CreateLpj(l *model.HimpunanLpj) (*model.HimpunanLpj, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if l.ID == "" {
		l.ID = uuid.New().String()
	}
	l.Status = "DIAJUKAN"
	l.CreatedAt = time.Now()
	r.lpjs = append([]*model.HimpunanLpj{l}, r.lpjs...)
	return l, nil
}

func (r *memoryHimpunanRepository) VerifyLpjByKaprodi(id, action, catatan, kaprodiNama string) (*model.HimpunanLpj, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	newStatus, aksi := mapHimpunanDecision(action)
	now := time.Now()
	for _, l := range r.lpjs {
		if l.ID == id {
			l.AuditTrail = append(l.AuditTrail, model.HimpunanAuditLog{
				ID:            uuid.New().String(),
				Waktu:         now.Format(time.RFC3339),
				Aktor:         defaultStr(kaprodiNama, "Dr. Ahmad Fauzi, M.T. (Kaprodi)"),
				Peran:         "KAPRODI",
				Aksi:          aksi + "_LPJ",
				StatusSebelum: l.Status,
				StatusSesudah: newStatus,
				Catatan:       catatan,
			})
			l.Status = newStatus
			l.CatatanKaprodi = &catatan
			l.DisetujuiKaprodiAt = &now
			if newStatus == "PERLU_REVISI" {
				l.NomorRevisi++
			}
			return l, nil
		}
	}
	return nil, errors.New("LPJ himpunan tidak ditemukan")
}

func (r *memoryHimpunanRepository) GetDeviationAnalysis() ([]*model.HimpunanDeviationReport, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return computeDeviationReports(r.prokers, r.proposals, r.lpjs), nil
}

func mapHimpunanDecision(action string) (string, string) {
	switch strings.ToUpper(strings.TrimSpace(action)) {
	case "APPROVE":
		return "DISETUJUI", "PENGESAHAN_KAPRODI"
	case "REVISE":
		return "PERLU_REVISI", "PERMINTAAN_REVISI"
	case "REJECT":
		return "DITOLAK", "PENOLAKAN"
	default:
		return "PERLU_REVISI", "PERMINTAAN_REVISI"
	}
}

func computeDeviationReports(prokers []*model.HimpunanProker, proposals []*model.HimpunanProposal, lpjs []*model.HimpunanLpj) []*model.HimpunanDeviationReport {
	propMap := map[string]float64{}
	for _, p := range proposals {
		propMap[p.ProkerID] = p.TotalAnggaranProposal
	}
	lpjMap := map[string]float64{}
	for _, l := range lpjs {
		lpjMap[l.ProkerID] = l.TotalBiayaRealisasi
	}

	var reports []*model.HimpunanDeviationReport
	for _, pr := range prokers {
		propAmt := propMap[pr.ID]
		realAmt := lpjMap[pr.ID]
		devNom := realAmt - pr.TotalAnggaranRencana
		devPct := 0.0
		if pr.TotalAnggaranRencana > 0 && realAmt > 0 {
			devPct = math.Round((devNom/pr.TotalAnggaranRencana)*10000) / 100
		}
		status := "SESUAI"
		if realAmt == 0 {
			status = "BELUM_REALISASI"
		} else if math.Abs(devPct) > 15 {
			status = "DEVIASI_TINGGI"
		}
		reports = append(reports, &model.HimpunanDeviationReport{
			ProkerID:               pr.ID,
			NamaKegiatan:           pr.NamaKegiatan,
			AnggaranRencana:        pr.TotalAnggaranRencana,
			AnggaranProposal:       propAmt,
			RealisasiBiaya:         realAmt,
			DeviasiAnggaranNominal: devNom,
			DeviasiAnggaranPersen:  devPct,
			StatusKesesuaian:       status,
		})
	}
	return reports
}
