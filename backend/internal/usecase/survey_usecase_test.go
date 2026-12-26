package usecase_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func TestSurveyUsecase(t *testing.T) {
	repo := repository.NewMemorySurveyRepository()
	uc := usecase.NewSurveyUsecase(repo)

	// 1. Create Survey Template
	s := &model.PartnerSurvey{
		Judul:         "Survei KP 2024",
		Program:       model.ProgramKerjaPraktik,
		TahunAkademik: "2024/2025",
		Questions: []*model.SurveyQuestion{
			{Aspek: "Teknis", Pertanyaan: "Kemampuan koding", Urutan: 1, SkalaMin: 1, SkalaMax: 5},
		},
	}
	created, err := uc.CreateSurvey(s)
	if err != nil {
		t.Fatalf("CreateSurvey failed: %v", err)
	}

	// 2. Template Lifecycle: Activate, Duplicate, Archive
	err = uc.ActivateTemplate(created.ID)
	if err != nil {
		t.Fatalf("ActivateTemplate failed: %v", err)
	}

	dup, err := uc.DuplicateTemplate(created.ID, "koordinator-1")
	if err != nil || dup.ID == created.ID {
		t.Fatalf("DuplicateTemplate failed: %v", err)
	}

	err = uc.ArchiveTemplate(created.ID)
	if err != nil {
		t.Fatalf("ArchiveTemplate failed: %v", err)
	}

	// 3. Placements Picker Integration
	placements, err := uc.GetPlacements("KP", runningPeriod(t, repository.NewMemoryReferenceRepository()))
	if err != nil || len(placements) != 0 {
		t.Fatalf("penempatan contoh tidak boleh ada: %d data, err %v", len(placements), err)
	}

	if err := uc.ActivateTemplate(dup.ID); err != nil {
		t.Fatalf("ActivateTemplate duplikat failed: %v", err)
	}

	// 4. Create Invitation & Actions (Send, Remind, Resend, Cancel)
	inv, err := uc.CreateInvitation(&model.PartnerInvitation{
		SurveyID:       dup.ID,
		PartnerID:      "p1",
		NamaPembimbing: "Pak Pembimbing",
		EmailTujuan:    "mitra@telkom.co.id",
	})
	if err != nil {
		t.Fatalf("CreateInvitation failed: %v", err)
	}
	if inv.Token == "" {
		t.Fatalf("expected auto-generated token")
	}

	if err := uc.SendInvitation(inv.ID); err != nil {
		t.Fatalf("SendInvitation failed: %v", err)
	}
	if err := uc.RemindInvitation(inv.ID); err != nil {
		t.Fatalf("RemindInvitation failed: %v", err)
	}
	if err := uc.ResendInvitation(inv.ID); err != nil {
		t.Fatalf("ResendInvitation failed: %v", err)
	}

	// 5. Get Public Survey by Token
	survey, invitation, err := uc.GetPublicSurvey(inv.Token)
	if err != nil || invitation.EmailTujuan != "mitra@telkom.co.id" {
		t.Fatalf("GetPublicSurvey failed: %v", err)
	}

	// 6. Submit response
	err = uc.SubmitPublicResponse(&model.PartnerResponseSubmission{
		InvitationToken: inv.Token,
		NamaPengisi:     "Pak Pembimbing",
		Answers: []*model.PartnerResponseAnswer{
			{QuestionID: survey.Questions[0].ID, Nilai: 5},
		},
	})
	if err != nil {
		t.Fatalf("SubmitPublicResponse failed: %v", err)
	}

	// Double submit should fail
	err = uc.SubmitPublicResponse(&model.PartnerResponseSubmission{
		InvitationToken: inv.Token,
		NamaPengisi:     "Pak Pembimbing",
	})
	if err == nil {
		t.Errorf("expected error on double submission, got nil")
	}

	// 7. Void Response
	err = uc.VoidResponse(inv.Token, "koordinator-1", "Pengisian uji coba tidak valid")
	if err != nil {
		t.Fatalf("VoidResponse failed: %v", err)
	}

	// 8. Recap
	recap, err := uc.GetRecap(dup.ID)
	if err != nil {
		t.Fatalf("GetRecap failed: %v", err)
	}
	_ = recap
}

func TestSurveyInvitationLifecycleRules(t *testing.T) {
	repo := repository.NewMemorySurveyRepository()
	uc := usecase.NewSurveyUsecase(repo)
	survey, err := uc.CreateSurvey(&model.PartnerSurvey{Judul: "Survei PSI", Program: model.ProgramPSI})
	if err != nil {
		t.Fatalf("CreateSurvey failed: %v", err)
	}
	inv, err := uc.CreateInvitation(&model.PartnerInvitation{SurveyID: survey.ID, PartnerID: "p1", EmailTujuan: "mitra@contoh.id"})
	if err != nil {
		t.Fatalf("CreateInvitation failed: %v", err)
	}

	if err := uc.RemindInvitation(inv.ID); err == nil {
		t.Fatal("pengingat sebelum undangan dikirim harus ditolak")
	}
	if err := uc.SendInvitation(inv.ID); err != nil {
		t.Fatalf("SendInvitation failed: %v", err)
	}
	if err := uc.RemindInvitation(inv.ID); err != nil {
		t.Fatalf("RemindInvitation failed: %v", err)
	}

	if err := uc.CheckInvitationScope(inv.ID, model.RoleKoordKP); err != usecase.ErrInvitationOutOfScope {
		t.Fatalf("koordinator KP tidak boleh mengubah undangan PSI, got %v", err)
	}
	for _, role := range []model.Role{model.RoleKoordPSI, model.RoleKoordKP_PSI_PDLK, model.RoleKaprodi} {
		if err := uc.CheckInvitationScope(inv.ID, role); err != nil {
			t.Fatalf("%s seharusnya boleh, got %v", role, err)
		}
	}

	if err := uc.CancelInvitation(inv.ID); err != nil {
		t.Fatalf("CancelInvitation failed: %v", err)
	}
	for name, action := range map[string]func(string) error{
		"kirim": uc.SendInvitation, "ingatkan": uc.RemindInvitation, "kirim ulang": uc.ResendInvitation, "batalkan": uc.CancelInvitation,
	} {
		if err := action(inv.ID); err == nil {
			t.Errorf("%s pada undangan yang dibatalkan harus ditolak", name)
		}
	}
}

func TestSurveyArchiveAndDeleteRules(t *testing.T) {
	repo := repository.NewMemorySurveyRepository()
	uc := usecase.NewSurveyUsecase(repo)
	newDraft := func() *model.PartnerSurvey {
		t.Helper()
		s, err := uc.CreateSurvey(&model.PartnerSurvey{Judul: "Survei KP", Program: model.ProgramKP, Status: "DRAF",
			Questions: []*model.SurveyQuestion{{Aspek: "Etika", Bobot: 100, IsActive: true}}})
		if err != nil {
			t.Fatalf("CreateSurvey failed: %v", err)
		}
		return s
	}

	draft := newDraft()
	if err := uc.ArchiveTemplate(draft.ID); err == nil {
		t.Error("draf tidak boleh diarsipkan")
	}
	if err := uc.DeleteSurvey(draft.ID); err != nil {
		t.Errorf("draf tanpa undangan harus dapat dihapus: %v", err)
	}
	if _, err := uc.GetSurveyByID(draft.ID); err == nil {
		t.Error("draf masih ada setelah dihapus")
	}

	active := newDraft()
	if err := uc.ActivateTemplate(active.ID); err != nil {
		t.Fatal(err)
	}
	if err := uc.DeleteSurvey(active.ID); err == nil {
		t.Error("instrumen aktif tidak boleh dihapus")
	}
	if err := uc.ArchiveTemplate(active.ID); err != nil {
		t.Errorf("instrumen aktif harus dapat diarsipkan: %v", err)
	}
	if err := uc.ArchiveTemplate(active.ID); err == nil {
		t.Error("instrumen terarsip tidak boleh diarsipkan ulang")
	}
	if err := uc.DeleteSurvey(active.ID); err == nil {
		t.Error("instrumen terarsip tidak boleh dihapus")
	}

	invited := newDraft()
	if _, err := repo.CreateInvitation(&model.PartnerInvitation{SurveyID: invited.ID, PartnerID: "p1", EmailTujuan: "mitra@contoh.id"}); err != nil {
		t.Fatal(err)
	}
	if err := uc.DeleteSurvey(invited.ID); err == nil {
		t.Error("draf yang sudah punya undangan tidak boleh dihapus")
	}
}
