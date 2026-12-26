package model

import (
	"slices"
	"strings"
	"time"
)

func (p *Publication) Author(id string) bool {
	cleanID := strings.TrimSpace(id)
	if cleanID == "" {
		return false
	}
	if strings.EqualFold(strings.TrimSpace(p.CreatedBy), cleanID) {
		return true
	}
	for _, a := range p.Authors {
		if a != nil && strings.EqualFold(strings.TrimSpace(a.UserID), cleanID) {
			return true
		}
	}
	return false
}
func (p *Publication) AuthorUser(u *User) bool {
	if u == nil {
		return false
	}
	if p.Author(u.ID) {
		return true
	}
	cleanName := strings.TrimSpace(u.NamaLengkap)
	if cleanName == "" {
		return false
	}
	for _, a := range p.Authors {
		if a != nil && strings.EqualFold(strings.TrimSpace(a.NamaPenulis), cleanName) {
			return true
		}
	}
	return false
}
func (p *Publication) Editable() bool {
	if p == nil || p.StatusVerifikasi == "TERVERIFIKASI" {
		return false
	}
	switch p.Status {
	case PubStatusDraft,
		PubStatusDraf,
		PubStatusReviewInternal,
		PubStatusDiajukan,
		PubStatusDalamReview,
		PubStatusRevisi,
		PubStatusMenungguVerifikasi:
		return true
	default:
		return false
	}
}
func (p *Publication) Deletable() bool {
	if p == nil || p.StatusVerifikasi == "TERVERIFIKASI" {
		return false
	}
	switch p.Status {
	case PubStatusDraft,
		PubStatusDraf,
		PubStatusDiajukan,
		PubStatusRevisi,
		PubStatusMenungguVerifikasi:
		return true
	default:
		return false
	}
}
// Submitted menyatakan naskah sudah melewati tahap draf dan review internal.
func (p *Publication) Submitted() bool {
	switch p.Status {
	case "", PubStatusDraft, PubStatusDraf, PubStatusReviewInternal:
		return false
	}
	return true
}
func (p *Publication) Reviewer(id string) bool {
	for _, r := range p.Reviews {
		if r != nil && r.ReviewerID == id && r.Status != "DIBATALKAN" {
			return true
		}
	}
	return false
}
func (p *Publication) Visible(id string, role Role) bool {
	return role == RoleKaprodi || p.Author(id) || p.Reviewer(id) || p.VerifikatorID == id
}
func (t *TravelOrder) Participant(id string) bool {
	cleanID := strings.TrimSpace(id)
	if cleanID == "" {
		return false
	}
	if strings.EqualFold(strings.TrimSpace(t.DiajukanOleh), cleanID) {
		return true
	}
	for _, m := range t.Members {
		if m != nil && strings.EqualFold(strings.TrimSpace(m.UserID), cleanID) {
			return true
		}
	}
	return false
}
func (t *TravelOrder) ParticipantUser(u *User) bool {
	if u == nil {
		return false
	}
	if t.Participant(u.ID) {
		return true
	}
	cleanName := strings.TrimSpace(u.NamaLengkap)
	if cleanName == "" {
		return false
	}
	if strings.EqualFold(strings.TrimSpace(t.NamaPengaju), cleanName) {
		return true
	}
	for _, m := range t.Members {
		if m != nil && strings.EqualFold(strings.TrimSpace(m.NamaPeserta), cleanName) {
			return true
		}
	}
	return false
}
func (t *TravelOrder) Draft() bool {
	return t.Status == TripStatusDraft || t.Status == TripStatusDraf || t.Status == TripStatusDitolak || t.Status == TripStatusPerluRevisi
}
func (t *TravelOrder) Editable() bool {
	return t.Status == TripStatusDraft || t.Status == TripStatusDraf || t.Status == TripStatusDiajukan || t.Status == TripStatusPerluRevisi
}
func (t *TravelOrder) HasRealization() bool {
	if t == nil {
		return false
	}
	if t.TotalRealisasiBiaya > 0 || t.Report != nil {
		return true
	}
	for _, c := range t.Costs {
		if c != nil && (c.NominalRealisasi > 0 || c.RealisasiBiaya > 0) {
			return true
		}
	}
	return false
}
func (t *TravelOrder) Deletable() bool {
	if t == nil || !t.Editable() {
		return false
	}
	if strings.TrimSpace(t.NomorSuratTugas) != "" {
		return false
	}
	return !t.HasRealization()
}
func (t *TravelOrder) Approved() bool {
	return t.Status == TripStatusDisetujui || t.Status == TripStatusDisetujuiKaprodi
}
func (s *RpsSubmission) Author(id string) bool {
	cleanID := strings.TrimSpace(id)
	return cleanID != "" && strings.EqualFold(strings.TrimSpace(s.DosenPenyusunID), cleanID)
}
func (s *RpsSubmission) AuthorUser(u *User) bool {
	if u == nil {
		return false
	}
	if s.Author(u.ID) {
		return true
	}
	cleanName := strings.TrimSpace(u.NamaLengkap)
	return cleanName != "" && strings.EqualFold(strings.TrimSpace(s.DosenPengampuNama), cleanName)
}
func (s *RpsSubmission) Editable() bool {
	if s == nil {
		return false
	}
	switch s.Status {
	case RpsStatusDraft,
		RpsStatusDraf,
		RpsStatusDiajukan,
		RpsStatusPerluRevisi,
		RpsStatusRevisi:
		return true
	default:
		return false
	}
}
func (s *RpsSubmission) Reviewer(id string) bool {
	if slices.Contains(s.ReviewerIDs, id) || s.GkmReviewerID == id {
		return true
	}
	for _, r := range s.Reviews {
		if r != nil && r.ReviewerID == id && r.Status != "DIBATALKAN" {
			return true
		}
	}
	return false
}

// AwaitsReviewFrom: reviewer ini ditugaskan dan belum menyelesaikan penilaiannya.
func (s *RpsSubmission) AwaitsReviewFrom(id string) bool {
	return slices.ContainsFunc(s.Reviews, func(r *RpsReview) bool {
		return r != nil && r.ReviewerID == id && r.Status == RpsReviewDitugaskan
	})
}

// ApprovedThisRound: versi dokumen terakhir sudah disetujui reviewer dan tidak pernah diminta revisi.
func (s *RpsSubmission) ApprovedThisRound() bool {
	var latest time.Time
	for _, v := range s.Versions {
		if v != nil && v.CreatedAt.After(latest) {
			latest = v.CreatedAt
		}
	}
	approved := false
	for _, r := range s.Reviews {
		if r == nil || r.Status != RpsReviewSelesai || r.CreatedAt.Before(latest) {
			continue
		}
		if r.Rekomendasi == "PERLU_REVISI" {
			return false
		}
		approved = true
	}
	return approved
}
func (c *Complaint) Assigned(id string) bool {
	for _, d := range c.Dispositions {
		if d != nil && d.KepadaPetugasID == id && d.Status == "AKTIF" {
			return true
		}
	}
	return false
}

func (p *Publication) Supervisor(id string) bool {
	for _, a := range p.Authors {
		if a != nil && a.UserID == id && a.TipePenulis == "DOSEN" && (a.Peran == "PEMBIMBING" || a.Peran == "ANGGOTA" || a.Peran == "PENULIS_PENDAMPING") {
			return true
		}
	}
	return false
}
