package usecase_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/scheduler"
	"simpro-backend/internal/usecase"
)

func TestAdminUsecase(t *testing.T) {
	adminRepo := repository.NewMemoryAdminRepository()
	surveyRepo := repository.NewMemorySurveyRepository()
	pubRepo := repository.NewMemoryPublicationRepository()
	tripRepo := repository.NewMemoryTripRepository()
	rkaRepo := repository.NewMemoryRkaRepository()
	rpsRepo := repository.NewMemoryRpsRepository()
	evalRepo := repository.NewMemoryEvaluationRepository()
	complaintRepo := repository.NewMemoryComplaintRepository()

	sched := scheduler.NewScheduler(
		surveyRepo,
		pubRepo,
		tripRepo,
		rkaRepo,
		rpsRepo,
		evalRepo,
		complaintRepo,
		adminRepo,
	)

	uc := usecase.NewAdminUsecase(adminRepo, sched)

	// 1. Settings
	settings, err := uc.GetSettings()
	if err != nil || len(settings) == 0 {
		t.Fatalf("GetSettings failed: %v", err)
	}

	err = uc.UpdateSetting("sla_verifikasi_aduan_hari", "7")
	if err != nil {
		t.Fatalf("UpdateSetting failed: %v", err)
	}

	s, err := uc.GetSettingByKey("sla_verifikasi_aduan_hari")
	if err != nil || s.Value != "7" {
		t.Fatalf("expected updated value 7, got %v", s)
	}

	// 2. User Roles Assignment
	assignment := &model.UserRoleAssignment{
		UserID:              "dosen-test-1",
		NamaLengkap:         "Dosen Penguji",
		Email:               "penguji@simpro.ac.id",
		Role:                "DOSEN_VERIFIKATOR",
		PenangananKekerasan: false,
	}
	err = uc.AssignUserRole(assignment)
	if err != nil {
		t.Fatalf("AssignUserRole failed: %v", err)
	}

	roles, err := uc.GetUserRoles()
	if err != nil || len(roles) == 0 {
		t.Fatalf("GetUserRoles failed: %v", err)
	}

	err = uc.RevokeUserRole(assignment.ID)
	if err != nil {
		t.Fatalf("RevokeUserRole failed: %v", err)
	}

	// 3. Audit Logs
	_ = adminRepo.LogAudit(&model.AuditLog{
		UserID:   "admin-1",
		NamaUser: "Admin Prodi",
		Aksi:     "UPDATE",
		Tabel:    "app_settings",
		RecordID: "sla_verifikasi_aduan_hari",
	})

	logs, total, err := uc.GetAuditLogs(1, 10)
	if err != nil || total == 0 || len(logs) == 0 {
		t.Fatalf("GetAuditLogs failed: %v", err)
	}

	// 4. Trigger Scheduler Batch Execution
	results := uc.RunSchedulerJobs()
	if len(results) != 8 {
		t.Errorf("expected 8 scheduler jobs, got %d", len(results))
	}
}

func TestAdminUsecaseRoleAssignmentRBAC(t *testing.T) {
	adminRepo := repository.NewMemoryAdminRepository()
	uc := usecase.NewAdminUsecase(adminRepo, nil)

	// Admin Prodi CAN assign operational base roles (e.g., MAHASISWA, DOSEN, GKM, KOORDINATOR_KP_PSI_PDLK)
	baseAssign := &model.UserRoleAssignment{
		UserID:      "new-user-001",
		NamaLengkap: "Akun Dosen Baru",
		Email:       "dosen.baru@univ.ac.id",
		Role:        string(model.RoleDosen),
	}
	if err := uc.AssignUserRoleByActor("admin-001", model.RoleAdminProdi, baseAssign); err != nil {
		t.Fatalf("Admin Prodi should be allowed to assign DOSEN role, got err: %v", err)
	}

	// Admin Prodi CANNOT escalate to KAPRODI
	kaprodiEscalation := &model.UserRoleAssignment{
		UserID: "new-user-002",
		Role:   string(model.RoleKaprodi),
	}
	if err := uc.AssignUserRoleByActor("admin-001", model.RoleAdminProdi, kaprodiEscalation); err == nil {
		t.Fatalf("expected error when Admin Prodi tries to assign KAPRODI")
	}

	// Admin Prodi CANNOT assign Kaprodi-exclusive mandates (PENGELOLA_ADUAN / PGL-K / DOSEN_VERIFIKATOR)
	pglkEscalation := &model.UserRoleAssignment{
		UserID:              "new-user-003",
		Role:                string(model.RolePengelolaAduan),
		PenangananKekerasan: true,
	}
	if err := uc.AssignUserRoleByActor("admin-001", model.RoleAdminProdi, pglkEscalation); err == nil {
		t.Fatalf("expected error when Admin Prodi tries to assign PENGELOLA_ADUAN/PGL-K")
	}

	// Admin Prodi CANNOT modify own account roles
	selfAssign := &model.UserRoleAssignment{
		UserID: "admin-001",
		Role:   string(model.RoleGKM),
	}
	if err := uc.AssignUserRoleByActor("admin-001", model.RoleAdminProdi, selfAssign); err == nil {
		t.Fatalf("expected error when Admin Prodi tries to assign role to self")
	}

	// Kaprodi CAN assign PENGELOLA_ADUAN with PGL-K and DOSEN_VERIFIKATOR
	kaprodiPglk := &model.UserRoleAssignment{
		UserID:              "dosen-pglk-1",
		NamaLengkap:         "Dr. Petugas Khusus",
		Role:                string(model.RolePengelolaAduan),
		PenangananKekerasan: true,
	}
	if err := uc.AssignUserRoleByActor("kaprodi-001", model.RoleKaprodi, kaprodiPglk); err != nil {
		t.Fatalf("Kaprodi should be allowed to assign PENGELOLA_ADUAN PGL-K, got err: %v", err)
	}

	// Admin Prodi CANNOT revoke a Kaprodi-exclusive PENGELOLA_ADUAN mandate
	if err := uc.RevokeUserRoleByActor("admin-001", model.RoleAdminProdi, kaprodiPglk.ID); err == nil {
		t.Fatalf("expected error when Admin Prodi tries to revoke PENGELOLA_ADUAN")
	}

	// Admin Prodi CAN revoke an operational base role assignment of another user
	if err := uc.RevokeUserRoleByActor("admin-001", model.RoleAdminProdi, baseAssign.ID); err != nil {
		t.Fatalf("Admin Prodi should be allowed to revoke DOSEN assignment, got err: %v", err)
	}

	// Audit logs must record the role assignments & revocations
	logs, total, err := uc.GetAuditLogs(1, 20)
	if err != nil || total < 3 || len(logs) < 3 {
		t.Fatalf("expected at least 3 audit logs for role changes, got total=%d len=%d err=%v", total, len(logs), err)
	}
}

