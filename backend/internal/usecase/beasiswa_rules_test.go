package usecase_test

import (
	"errors"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestBeasiswa_RecipientRules(t *testing.T) {
	uc := usecase.NewBeasiswaUsecase(repository.NewMemoryBeasiswaRepository())
	base := model.ScholarshipRecipient{MahasiswaNIM: "2300000021", MahasiswaNama: "Uji", JenisBeasiswa: "KIP", Periode: "2026/2027 Ganjil", KewajibanJam: 10}

	zero := base
	zero.KewajibanJam = 0
	if _, err := uc.CreateRecipient(&zero); err == nil {
		t.Fatal("recipient without required hours must be rejected")
	}
	first := base
	rec, err := uc.CreateRecipient(&first)
	if err != nil {
		t.Fatalf("create recipient: %v", err)
	}
	dup := base
	dup.JenisBeasiswa = "kip " // beda huruf/spasi tetap dianggap sama
	if _, err := uc.CreateRecipient(&dup); !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("duplicate recipient must be a conflict, got %v", err)
	}
	next := base
	next.Periode = "2026/2027 Genap"
	if _, err := uc.CreateRecipient(&next); err != nil {
		t.Fatalf("same student in another period must be allowed: %v", err)
	}

	if _, err := uc.UpdateRecipientStatus(rec.ID, "SELESAI"); !errors.Is(err, usecase.ErrInvalidState) {
		t.Fatalf("SELESAI before hours are met must be a conflict, got %v", err)
	}
	if _, err := uc.UpdateRecipientStatus(rec.ID, "DICABUT"); err != nil {
		t.Fatalf("revoke: %v", err)
	}
	if _, err := uc.UpdateRecipientStatus(rec.ID, "AKTIF"); err != nil {
		t.Fatalf("reactivating a revoked scholarship (correction) must be allowed: %v", err)
	}
}

func TestBeasiswa_VerifierSeesOnlyAssignedStudents(t *testing.T) {
	uc := usecase.NewBeasiswaUsecase(repository.NewMemoryBeasiswaRepository())
	assigned := "verif-a"
	rec, err := uc.CreateRecipient(&model.ScholarshipRecipient{MahasiswaNIM: "2300000031", MahasiswaNama: "Bimbingan A", JenisBeasiswa: "KIP", Periode: "P1", KewajibanJam: 10, DosenVerifikatorID: &assigned})
	if err != nil {
		t.Fatalf("create recipient: %v", err)
	}
	log, err := uc.CreateWorkLog(&model.WorkLog{PenerimaID: rec.ID, JumlahJam: 2, DeskripsiKegiatan: "Uji"}, "")
	if err != nil {
		t.Fatalf("create work log: %v", err)
	}

	contains := func(list []*model.ScholarshipRecipient) bool {
		for _, r := range list {
			if r.ID == rec.ID {
				return true
			}
		}
		return false
	}
	if list, _ := uc.GetRecipients("", "verif-b"); contains(list) {
		t.Fatal("another verifier must not see the assigned student")
	}
	if list, _ := uc.GetRecipients("", assigned); !contains(list) {
		t.Fatal("assigned verifier must see the student")
	}
	logs, _ := uc.GetWorkLogs("", "", "", "verif-b")
	for _, l := range logs {
		if l.ID == log.ID {
			t.Fatal("another verifier must not see the student's work log")
		}
	}
	req := &model.VerifyWorkLogRequest{Status: "TERVERIFIKASI"}
	if _, err := uc.VerifyWorkLog(log.ID, req, "verif-b"); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("another verifier must be denied, got %v", err)
	}
	if _, err := uc.VerifyWorkLog(log.ID, req, assigned); err != nil {
		t.Fatalf("assigned verifier must be able to verify: %v", err)
	}

	// Fail-closed: penerima tanpa verifikator tidak terlihat dan tidak bisa diverifikasi.
	unassignedRec, err := uc.CreateRecipient(&model.ScholarshipRecipient{MahasiswaNIM: "2300000032", MahasiswaNama: "Tanpa Verifikator", JenisBeasiswa: "KIP", Periode: "P1", KewajibanJam: 10})
	if err != nil {
		t.Fatalf("create unassigned recipient: %v", err)
	}
	unassignedLog, err := uc.CreateWorkLog(&model.WorkLog{PenerimaID: unassignedRec.ID, JumlahJam: 2, DeskripsiKegiatan: "Uji"}, "")
	if err != nil {
		t.Fatalf("create unassigned work log: %v", err)
	}
	if list, _ := uc.GetRecipients("", "verif-b"); func() bool {
		for _, r := range list {
			if r.ID == unassignedRec.ID {
				return true
			}
		}
		return false
	}() {
		t.Fatal("verifier must not see unassigned recipient (fail-closed)")
	}
	if _, err := uc.VerifyWorkLog(unassignedLog.ID, req, "verif-b"); !errors.Is(err, usecase.ErrAccessDenied) {
		t.Fatalf("verifier must be denied on unassigned recipient, got %v", err)
	}
}
