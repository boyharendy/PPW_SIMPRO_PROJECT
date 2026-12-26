package usecase_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

// triggerOnlyRepo meniru Supabase: trigger database memperbarui jam
// terverifikasi tetapi tidak mengubah status beasiswa. Status hanya berubah
// bila usecase memanggil UpdateRecipientStatus.
type triggerOnlyRepo struct {
	repository.BeasiswaRepository
	completed string
}

func (r *triggerOnlyRepo) FindRecipientByID(id string) (*model.ScholarshipRecipient, error) {
	rec, err := r.BeasiswaRepository.FindRecipientByID(id)
	if err != nil || rec == nil {
		return rec, err
	}
	if r.completed == "" {
		rec.Status = "AKTIF"
	}
	return rec, nil
}

func (r *triggerOnlyRepo) UpdateRecipientStatus(id, status string) (*model.ScholarshipRecipient, error) {
	r.completed = status
	return r.BeasiswaRepository.UpdateRecipientStatus(id, status)
}

func TestBeasiswa_CompletesWhenTargetHoursVerified(t *testing.T) {
	repo := &triggerOnlyRepo{BeasiswaRepository: repository.NewMemoryBeasiswaRepository()}
	uc := usecase.NewBeasiswaUsecase(repo)

	rec, err := uc.CreateRecipient(&model.ScholarshipRecipient{MahasiswaNIM: "2300000009", MahasiswaNama: "Uji", JenisBeasiswa: "KIP", KewajibanJam: 4})
	if err != nil {
		t.Fatalf("create recipient: %v", err)
	}
	log, err := uc.CreateWorkLog(&model.WorkLog{PenerimaID: rec.ID, JumlahJam: 4, DeskripsiKegiatan: "Uji"}, "")
	if err != nil {
		t.Fatalf("create work log: %v", err)
	}
	if _, err := uc.VerifyWorkLog(log.ID, &model.VerifyWorkLogRequest{Status: "TERVERIFIKASI"}, ""); err != nil {
		t.Fatalf("verify work log: %v", err)
	}
	if repo.completed != "SELESAI" {
		t.Fatalf("scholarship must be marked SELESAI once target hours are verified, got %q", repo.completed)
	}
	_, err = uc.CreateWorkLog(&model.WorkLog{PenerimaID: rec.ID, JumlahJam: 1, DeskripsiKegiatan: "Lebih"}, "")
	if err == nil {
		t.Fatalf("logging hours after completion must fail, got %v", err)
	}
}
