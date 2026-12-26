package usecase_test

import (
	"errors"
	"slices"
	"testing"

	"simpro-backend/internal/config"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

func kaprodiIDs(t *testing.T, users repository.UserRepository) []string {
	t.Helper()
	all, _, err := users.FindAll("", 1, 1000)
	if err != nil {
		t.Fatal(err)
	}
	ids := []string{}
	for _, u := range all {
		if slices.Contains(u.Roles, model.RoleKaprodi) {
			ids = append(ids, u.ID)
		}
	}
	slices.Sort(ids)
	return ids
}

func TestAdminProdiReplacesKaprodi(t *testing.T) {
	users := repository.NewMemoryUserRepository()
	repo := repository.NewLinkedMemoryAdminRepository(users)
	uc := usecase.NewAdminUsecase(repo, nil)
	before := rolesOf(t, users, gkmID)

	acc, err := uc.ReplaceKaprodi(adminID, model.RoleAdminProdi, gkmID)
	if err != nil {
		t.Fatal(err)
	}
	if got := kaprodiIDs(t, users); !slices.Equal(got, []string{gkmID}) {
		t.Fatalf("exactly one Kaprodi expected, got %v", got)
	}
	if got := rolesOf(t, users, kaprodiID); !slices.Equal(got, []string{"DOSEN"}) {
		t.Fatalf("previous Kaprodi must carry on as Dosen, got %v", got)
	}
	want := append(before, "KAPRODI")
	slices.Sort(want)
	if got := rolesOf(t, users, gkmID); !slices.Equal(got, want) || !slices.Equal(acc.Roles, want) {
		t.Fatalf("new Kaprodi keeps other roles: stored %v, returned %v, want %v", got, acc.Roles, want)
	}
	logs, _, _ := repo.GetAuditLogs(10, 0)
	if len(logs) != 1 || logs[0].Aksi != "GANTI_KAPRODI" || logs[0].UserID != adminID || logs[0].DataBaru["kaprodi"] != acc.NamaLengkap {
		t.Fatalf("audit log missing: %+v", logs)
	}
	if _, err := uc.ReplaceKaprodi(adminID, model.RoleAdminProdi, gkmID); err == nil {
		t.Fatal("the current Kaprodi cannot be chosen again")
	}
}

func TestReplaceKaprodiGivesBothAccountsDosen(t *testing.T) {
	uc, users := linkedAdmin(t)
	w := users.(repository.AccountRoleWriter)
	if err := w.ReplaceRoles(kaprodiID, []model.Role{model.RoleKaprodi}, false); err != nil {
		t.Fatal(err)
	}
	if err := w.ReplaceRoles(gkmID, []model.Role{model.RoleGKM}, false); err != nil {
		t.Fatal(err)
	}
	if _, err := uc.ReplaceKaprodi(adminID, model.RoleAdminProdi, gkmID); err != nil {
		t.Fatal(err)
	}
	if got := rolesOf(t, users, kaprodiID); !slices.Equal(got, []string{"DOSEN"}) {
		t.Fatalf("previous Kaprodi: %v", got)
	}
	if got := rolesOf(t, users, gkmID); !slices.Equal(got, []string{"DOSEN", "GKM", "KAPRODI"}) {
		t.Fatalf("new Kaprodi: %v", got)
	}
}

func TestReplaceKaprodiRefusals(t *testing.T) {
	uc, users := linkedAdmin(t)
	before := kaprodiIDs(t, users)
	for name, c := range map[string]struct {
		actor     string
		role      model.Role
		target    string
		forbidden bool
	}{
		"Kaprodi":     {kaprodiID, model.RoleKaprodi, dosenID, true},
		"Dosen":       {gkmID, model.RoleDosen, dosenID, true},
		"diri":        {dosenID, model.RoleAdminProdi, dosenID, true},
		"mahasiswa":   {adminID, model.RoleAdminProdi, "a0000000-0000-0000-0000-000000000005", false},
		"tendik":      {gkmID, model.RoleAdminProdi, adminID, false},
		"tidak ada":   {adminID, model.RoleAdminProdi, "tidak-ada", false},
		"tanpa pilih": {adminID, model.RoleAdminProdi, " ", false},
	} {
		if _, err := uc.ReplaceKaprodi(c.actor, c.role, c.target); err == nil || errors.Is(err, usecase.ErrForbiddenRoleAction) != c.forbidden {
			t.Errorf("%s: unexpected result %v", name, err)
		}
	}
	if _, err := users.Update(dosenID, &model.User{IsActive: false}); err != nil {
		t.Fatal(err)
	}
	if _, err := uc.ReplaceKaprodi(adminID, model.RoleAdminProdi, dosenID); err == nil {
		t.Error("inactive lecturer must be refused")
	}
	if got := kaprodiIDs(t, users); !slices.Equal(got, before) {
		t.Fatalf("refusals must not change anything: %v", got)
	}
}

// failingAdminRepo breaks one step so the undo path can be checked.
type failingAdminRepo struct {
	repository.AdminRepository
	revoke, audit bool
}

func (r *failingAdminRepo) RevokeUserRole(id string) error {
	if r.revoke && id == kaprodiID+":KAPRODI" {
		return errors.New("putus")
	}
	return r.AdminRepository.RevokeUserRole(id)
}

func (r *failingAdminRepo) LogAudit(l *model.AuditLog) error {
	if r.audit {
		return errors.New("putus")
	}
	return r.AdminRepository.LogAudit(l)
}

func TestReplaceKaprodiUndoesPartialChange(t *testing.T) {
	for name, broken := range map[string]*failingAdminRepo{"cabut": {revoke: true}, "audit": {audit: true}} {
		users := repository.NewMemoryUserRepository()
		broken.AdminRepository = repository.NewLinkedMemoryAdminRepository(users)
		before, target := kaprodiIDs(t, users), rolesOf(t, users, gkmID)
		if _, err := usecase.NewAdminUsecase(broken, nil).ReplaceKaprodi(adminID, model.RoleAdminProdi, gkmID); err == nil {
			t.Fatalf("%s: error expected", name)
		}
		if got := kaprodiIDs(t, users); !slices.Equal(got, before) || !slices.Equal(rolesOf(t, users, gkmID), target) {
			t.Fatalf("%s: position must return to %v, got %v", name, before, got)
		}
	}
}

func TestSessionsFollowKaprodiReplacement(t *testing.T) {
	uc, users := linkedAdmin(t)
	auth := usecase.NewAuthUsecase(users, &config.Config{ServerEnv: "test", JWTSecret: "rahasia-uji-yang-cukup-panjang-1234", JWTExpirationHours: 1, JWTRefreshDays: 1})
	old, err := auth.RoleSession(model.RoleKaprodi)
	if err != nil || old.User.ID != kaprodiID {
		t.Fatalf("persona session: %v", err)
	}
	if _, err := uc.ReplaceKaprodi(adminID, model.RoleAdminProdi, gkmID); err != nil {
		t.Fatal(err)
	}
	if _, err := auth.Authenticate(old.Tokens.AccessToken); err == nil {
		t.Fatal("the previous Kaprodi's session must lose access at once")
	}
	now, err := auth.RoleSession(model.RoleKaprodi)
	if err != nil || now.User.ID != gkmID {
		t.Fatalf("test session must follow the new Kaprodi: %v", err)
	}
}
