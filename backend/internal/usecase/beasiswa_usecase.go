package usecase

import (
	"errors"
	"fmt"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type BeasiswaUsecase interface {
	GetRecipients(status string) ([]*model.ScholarshipRecipient, error)
	CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error)
	UpdateRecipientStatus(id, status string) (*model.ScholarshipRecipient, error)
	GetWorkLogs(penerimaID, nim, status string) ([]*model.WorkLog, error)
	// CreateWorkLog dan UpdateWorkLog menerima ownerNIM (NIM mahasiswa yang
	// login) agar log hanya bisa dibuat/diubah untuk beasiswa miliknya sendiri.
	CreateWorkLog(log *model.WorkLog, ownerNIM string) (*model.WorkLog, error)
	UpdateWorkLog(id string, log *model.WorkLog, ownerNIM string) (*model.WorkLog, error)
	VerifyWorkLog(id string, req *model.VerifyWorkLogRequest) (*model.WorkLog, error)
	GetRecap() (*model.BeasiswaRecap, error)
}

type beasiswaUsecase struct {
	repo repository.BeasiswaRepository
}

func NewBeasiswaUsecase(repo repository.BeasiswaRepository) BeasiswaUsecase {
	return &beasiswaUsecase{repo: repo}
}

func (u *beasiswaUsecase) GetRecipients(status string) ([]*model.ScholarshipRecipient, error) {
	return u.repo.FindAllRecipients(status)
}

func (u *beasiswaUsecase) CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error) {
	if strings.TrimSpace(rec.MahasiswaNIM) == "" || strings.TrimSpace(rec.JenisBeasiswa) == "" {
		return nil, errors.New("NIM mahasiswa dan jenis beasiswa wajib diisi")
	}
	return u.repo.CreateRecipient(rec)
}

func (u *beasiswaUsecase) GetWorkLogs(penerimaID, nim, status string) ([]*model.WorkLog, error) {
	return u.repo.FindAllWorkLogs(penerimaID, nim, status)
}

func (u *beasiswaUsecase) UpdateRecipientStatus(id, status string) (*model.ScholarshipRecipient, error) {
	status = strings.ToUpper(strings.TrimSpace(status))
	switch status {
	case "AKTIF", "SELESAI", "DICABUT":
	default:
		return nil, errors.New("status penerima harus AKTIF, SELESAI, atau DICABUT")
	}
	existing, err := u.repo.FindRecipientByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("penerima beasiswa tidak ditemukan")
	}
	return u.repo.UpdateRecipientStatus(id, status)
}

func (u *beasiswaUsecase) CreateWorkLog(log *model.WorkLog, ownerNIM string) (*model.WorkLog, error) {
	if strings.TrimSpace(log.PenerimaID) == "" || log.JumlahJam <= 0 {
		return nil, errors.New("penerima_id dan jumlah jam (> 0) wajib diisi")
	}
	recipient, err := u.repo.FindRecipientByID(log.PenerimaID)
	if err != nil {
		return nil, err
	}
	if recipient == nil {
		return nil, notFound("penerima beasiswa tidak ditemukan")
	}
	if ownerNIM != "" && recipient.MahasiswaNIM != ownerNIM {
		return nil, accessDenied("data beasiswa ini bukan milik Anda")
	}
	if recipient.Status != "AKTIF" {
		return nil, invalidState("jam karya hanya dapat dicatat untuk beasiswa berstatus AKTIF")
	}
	// Identitas mahasiswa selalu diambil dari data penerima, bukan dari isian form.
	log.MahasiswaNIM = recipient.MahasiswaNIM
	log.MahasiswaNama = recipient.MahasiswaNama
	return u.repo.CreateWorkLog(log)
}

func (u *beasiswaUsecase) UpdateWorkLog(id string, log *model.WorkLog, ownerNIM string) (*model.WorkLog, error) {
	if log.JumlahJam <= 0 {
		return nil, errors.New("jumlah jam (> 0) wajib diisi")
	}
	existing, err := u.repo.FindWorkLogByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("log jam karya tidak ditemukan")
	}
	if ownerNIM != "" && existing.MahasiswaNIM != ownerNIM {
		return nil, accessDenied("log jam karya ini bukan milik Anda")
	}
	if existing.Status == "TERVERIFIKASI" {
		return nil, invalidState("log yang sudah diverifikasi tidak dapat diubah")
	}
	recipient, err := u.repo.FindRecipientByID(existing.PenerimaID)
	if err != nil {
		return nil, err
	}
	if recipient != nil && recipient.Status != "AKTIF" {
		return nil, invalidState("beasiswa sudah tidak berstatus AKTIF, log jam karya tidak dapat diubah")
	}
	return u.repo.UpdateWorkLog(id, log)
}

func (u *beasiswaUsecase) VerifyWorkLog(id string, req *model.VerifyWorkLogRequest) (*model.WorkLog, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi harus TERVERIFIKASI atau DITOLAK")
	}
	if status == "DITOLAK" && strings.TrimSpace(req.CatatanVerifikator) == "" {
		return nil, errors.New("catatan verifikator wajib diisi saat menolak jam karya")
	}
	existing, err := u.repo.FindWorkLogByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("log jam karya tidak ditemukan")
	}
	if existing.Status != "MENUNGGU" {
		return nil, invalidState("hanya log berstatus MENUNGGU yang dapat diverifikasi")
	}
	updated, err := u.repo.VerifyWorkLog(id, status, req.CatatanVerifikator, req.VerifikatorNama)
	if err != nil {
		return nil, err
	}
	if status == "TERVERIFIKASI" {
		if err := u.completeIfTargetReached(existing.PenerimaID); err != nil {
			return nil, err
		}
	}
	return updated, nil
}

// completeIfTargetReached menandai beasiswa SELESAI saat jam terverifikasi
// memenuhi kewajiban. Jam dihitung ulang oleh trigger database (Supabase) atau
// repository memori, jadi data penerima dibaca ulang setelah verifikasi.
func (u *beasiswaUsecase) completeIfTargetReached(penerimaID string) error {
	recipient, err := u.repo.FindRecipientByID(penerimaID)
	if err != nil || recipient == nil {
		return err
	}
	if recipient.Status != "AKTIF" || recipient.KewajibanJam <= 0 || recipient.JamTerverifikasi < recipient.KewajibanJam {
		return nil
	}
	if _, err := u.repo.UpdateRecipientStatus(penerimaID, "SELESAI"); err != nil {
		return fmt.Errorf("verifikasi tersimpan, tetapi status beasiswa gagal diperbarui: %w", err)
	}
	return nil
}

func (u *beasiswaUsecase) GetRecap() (*model.BeasiswaRecap, error) {
	recs, err := u.repo.FindAllRecipients("")
	if err != nil {
		return nil, err
	}
	logs, err := u.repo.FindAllWorkLogs("", "", "")
	if err != nil {
		return nil, err
	}
	recap := &model.BeasiswaRecap{TotalPenerima: len(recs)}
	for _, r := range recs {
		switch r.Status {
		case "AKTIF":
			recap.Aktif++
		case "SELESAI":
			recap.Selesai++
		}
		if r.IsBerisiko {
			recap.Berisiko++
		}
		recap.TotalJamTerverifikasi += r.JamTerverifikasi
	}
	for _, l := range logs {
		if l.Status == "MENUNGGU" {
			recap.LogMenunggu++
		}
	}
	return recap, nil
}
