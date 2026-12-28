package usecase

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type BeasiswaUsecase interface {
	// verifikatorID diisi bila peran aktif Dosen Verifikator: data dibatasi ke
	// penerima yang ditetapkan kepadanya (kosong = tidak dibatasi).
	GetRecipients(status, verifikatorID string) ([]*model.ScholarshipRecipient, error)
	CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error)
	UpdateRecipientStatus(id, status string) (*model.ScholarshipRecipient, error)
	// AssignVerifier menunjuk atau mengganti dosen verifikator penerima (khusus Kaprodi).
	AssignVerifier(id, verifikatorID, verifikatorNama string) (*model.ScholarshipRecipient, error)
	// GetVerifierOptions mengembalikan akun aktif berperan Dosen Verifikator.
	GetVerifierOptions() ([]DosenOption, error)
	GetWorkLogs(penerimaID, nim, status, verifikatorID string) ([]*model.WorkLog, error)
	// CreateWorkLog dan UpdateWorkLog menerima ownerNIM (NIM mahasiswa yang
	// login) agar log hanya bisa dibuat/diubah untuk beasiswa miliknya sendiri.
	CreateWorkLog(log *model.WorkLog, ownerNIM string) (*model.WorkLog, error)
	UpdateWorkLog(id string, log *model.WorkLog, ownerNIM string) (*model.WorkLog, error)
	VerifyWorkLog(id string, req *model.VerifyWorkLogRequest, verifikatorID string) (*model.WorkLog, error)
	GetRecap(verifikatorID string) (*model.BeasiswaRecap, error)
}

type beasiswaUsecase struct {
	repo      repository.BeasiswaRepository
	dosen     repository.DosenRoleDirectory
	mahasiswa repository.MahasiswaDirectory
}

// NewBeasiswaUsecase: akun (opsional) memastikan dosen verifikator jam karya
// memang memegang peran DOSEN_VERIFIKATOR dan penerima adalah akun mahasiswa
// yang benar.
func NewBeasiswaUsecase(repo repository.BeasiswaRepository, akun ...AccountSources) BeasiswaUsecase {
	a := firstAccountSources(akun)
	return &beasiswaUsecase{repo: repo, dosen: a.Dosen, mahasiswa: a.Mahasiswa}
}

func (u *beasiswaUsecase) GetVerifierOptions() ([]DosenOption, error) {
	return listDosenOptions(u.dosen, model.RoleDosenVerifikator)
}

func (u *beasiswaUsecase) GetRecipients(status, verifikatorID string) ([]*model.ScholarshipRecipient, error) {
	list, err := u.repo.FindAllRecipients(status)
	if err != nil || verifikatorID == "" {
		return list, err
	}
	owned := make([]*model.ScholarshipRecipient, 0, len(list))
	for _, r := range list {
		if verifierCanHandle(r, verifikatorID) {
			owned = append(owned, r)
		}
	}
	return owned, nil
}

func (u *beasiswaUsecase) CreateRecipient(rec *model.ScholarshipRecipient) (*model.ScholarshipRecipient, error) {
	if strings.TrimSpace(rec.MahasiswaNIM) == "" || strings.TrimSpace(rec.JenisBeasiswa) == "" {
		return nil, errors.New("NIM mahasiswa dan jenis beasiswa wajib diisi")
	}
	if rec.KewajibanJam <= 0 {
		return nil, errors.New("kewajiban jam karya harus lebih dari 0")
	}
	rec.MahasiswaNIM = strings.TrimSpace(rec.MahasiswaNIM)
	profile, err := requireMahasiswa(u.mahasiswa, rec.MahasiswaNIM, rec.MahasiswaNama, "sehingga tidak dapat ditetapkan sebagai penerima beasiswa")
	if err != nil {
		return nil, err
	}
	if profile != nil {
		// Nama, angkatan, dan tautan akun mengikuti profil mahasiswa, bukan isian form.
		rec.MahasiswaNama = profile.Nama
		if profile.Angkatan != nil && *profile.Angkatan > 0 {
			rec.Angkatan = *profile.Angkatan
		}
		rec.MahasiswaID = nil
		if id := strings.TrimSpace(profile.ID); id != "" {
			rec.MahasiswaID = &id
		}
	}
	if err := u.ensureNotDuplicateRecipient(rec); err != nil {
		return nil, err
	}
	if id := optionalID(rec.DosenVerifikatorID); id != "" {
		nama, err := requireDosenRole(u.dosen, id, model.RoleDosenVerifikator)
		if err != nil {
			return nil, err
		}
		if nama != "" {
			rec.DosenVerifikatorNama = nama
		}
	}
	// SIMPRO khusus Prodi Sistem Informasi; nilai lain dari client diabaikan.
	rec.ProgramStudi = "Sistem Informasi"
	return u.repo.CreateRecipient(rec)
}

func (u *beasiswaUsecase) GetWorkLogs(penerimaID, nim, status, verifikatorID string) ([]*model.WorkLog, error) {
	logs, err := u.repo.FindAllWorkLogs(penerimaID, nim, status)
	if err != nil {
		return nil, err
	}
	allowed, err := u.allowedRecipients(verifikatorID)
	if err != nil || allowed == nil {
		return logs, err
	}
	owned := make([]*model.WorkLog, 0, len(logs))
	for _, l := range logs {
		if allowed[l.PenerimaID] {
			owned = append(owned, l)
		}
	}
	return owned, nil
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
	if err := ensureStatusTransition(existing, status); err != nil {
		return nil, err
	}
	return u.repo.UpdateRecipientStatus(id, status)
}

func (u *beasiswaUsecase) AssignVerifier(id, verifikatorID, verifikatorNama string) (*model.ScholarshipRecipient, error) {
	verifikatorID = strings.TrimSpace(verifikatorID)
	verifikatorNama = strings.TrimSpace(verifikatorNama)
	if verifikatorID == "" {
		return nil, errors.New("dosen verifikator wajib dipilih")
	}
	existing, err := u.repo.FindRecipientByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, notFound("penerima beasiswa tidak ditemukan")
	}
	nama, err := requireDosenRole(u.dosen, verifikatorID, model.RoleDosenVerifikator)
	if err != nil {
		return nil, err
	}
	if nama != "" {
		verifikatorNama = nama
	}
	return u.repo.AssignVerifier(id, verifikatorID, verifikatorNama)
}

func (u *beasiswaUsecase) CreateWorkLog(log *model.WorkLog, ownerNIM string) (*model.WorkLog, error) {
	if strings.TrimSpace(log.PenerimaID) == "" || log.JumlahJam <= 0 {
		return nil, errors.New("penerima_id dan jumlah jam (> 0) wajib diisi")
	}
	if err := cekIsianJamKarya(log); err != nil {
		return nil, err
	}
	if err := checkEvidence(log.BuktiURL, "bukti kegiatan"); err != nil {
		return nil, err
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

// cekIsianJamKarya menolak jam dan tanggal kegiatan yang tidak masuk akal.
func cekIsianJamKarya(log *model.WorkLog) error {
	if err := cekJamKegiatan(log.JumlahJam, "jumlah jam karya"); err != nil {
		return err
	}
	return cekTanggalKegiatan(log.TanggalKegiatan, "tanggal kegiatan", time.Now())
}

func (u *beasiswaUsecase) UpdateWorkLog(id string, log *model.WorkLog, ownerNIM string) (*model.WorkLog, error) {
	if log.JumlahJam <= 0 {
		return nil, errors.New("jumlah jam (> 0) wajib diisi")
	}
	if err := cekIsianJamKarya(log); err != nil {
		return nil, err
	}
	if err := checkEvidence(log.BuktiURL, "bukti kegiatan"); err != nil {
		return nil, err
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

func (u *beasiswaUsecase) VerifyWorkLog(id string, req *model.VerifyWorkLogRequest, verifikatorID string) (*model.WorkLog, error) {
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
	if verifikatorID != "" {
		recipient, err := u.repo.FindRecipientByID(existing.PenerimaID)
		if err != nil {
			return nil, err
		}
		if !verifierCanHandle(recipient, verifikatorID) {
			return nil, accessDenied("mahasiswa ini tidak ditetapkan kepada Anda sebagai dosen verifikator")
		}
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

func (u *beasiswaUsecase) GetRecap(verifikatorID string) (*model.BeasiswaRecap, error) {
	recs, err := u.GetRecipients("", verifikatorID)
	if err != nil {
		return nil, err
	}
	logs, err := u.GetWorkLogs("", "", "", verifikatorID)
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
