package usecase

import (
	"fmt"
	"strings"

	"simpro-backend/internal/model"
)

// verifierCanHandle: Dosen Verifikator hanya menangani penerima yang ditetapkan
// kepadanya. verifikatorID kosong berarti tidak dibatasi (Kaprodi/Admin), dan
// penerima lama tanpa verifikator tetap bisa ditangani siapa pun.
func verifierCanHandle(rec *model.ScholarshipRecipient, verifikatorID string) bool {
	if verifikatorID == "" {
		return true
	}
	if rec == nil {
		return false
	}
	if rec.DosenVerifikatorID == nil || strings.TrimSpace(*rec.DosenVerifikatorID) == "" {
		return true
	}
	return *rec.DosenVerifikatorID == verifikatorID
}

// allowedRecipients mengembalikan penerima yang boleh ditangani verifikator
// (nil berarti tidak dibatasi).
func (u *beasiswaUsecase) allowedRecipients(verifikatorID string) (map[string]bool, error) {
	if verifikatorID == "" {
		return nil, nil
	}
	recs, err := u.repo.FindAllRecipients("")
	if err != nil {
		return nil, err
	}
	allowed := make(map[string]bool, len(recs))
	for _, r := range recs {
		if verifierCanHandle(r, verifikatorID) {
			allowed[r.ID] = true
		}
	}
	return allowed, nil
}

// ensureNotDuplicateRecipient menolak penerima ganda untuk mahasiswa, jenis
// beasiswa, dan periode yang sama (kecuali yang sudah dicabut).
func (u *beasiswaUsecase) ensureNotDuplicateRecipient(rec *model.ScholarshipRecipient) error {
	recs, err := u.repo.FindAllRecipients("")
	if err != nil {
		return err
	}
	same := func(a, b string) bool { return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b)) }
	for _, r := range recs {
		if r.Status != "DICABUT" && same(r.MahasiswaNIM, rec.MahasiswaNIM) &&
			same(r.JenisBeasiswa, rec.JenisBeasiswa) && same(r.Periode, rec.Periode) {
			return invalidState(fmt.Sprintf("mahasiswa %s sudah terdaftar sebagai penerima %s periode %s", rec.MahasiswaNIM, rec.JenisBeasiswa, rec.Periode))
		}
	}
	return nil
}

// ensureStatusTransition: SELESAI hanya bila kewajiban jam terpenuhi dan
// bersifat final; DICABUT masih boleh dikembalikan ke AKTIF sebagai koreksi.
func ensureStatusTransition(existing *model.ScholarshipRecipient, status string) error {
	if existing.Status == status {
		return nil
	}
	if existing.Status == "SELESAI" {
		return invalidState("beasiswa yang sudah SELESAI tidak dapat diubah statusnya")
	}
	if status == "SELESAI" && (existing.KewajibanJam <= 0 || existing.JamTerverifikasi < existing.KewajibanJam) {
		return invalidState(fmt.Sprintf("status SELESAI hanya untuk penerima yang kewajiban jamnya terpenuhi (%d dari %d jam terverifikasi)", existing.JamTerverifikasi, existing.KewajibanJam))
	}
	return nil
}
