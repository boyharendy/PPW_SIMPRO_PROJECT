package usecase_test

import (
	"errors"
	"slices"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
)

const (
	kaprodiID = "a0000000-0000-0000-0000-000000000001"
	gkmID     = "a0000000-0000-0000-0000-000000000002"
	adminID   = "a0000000-0000-0000-0000-000000000003"
	dosenID   = "a0000000-0000-0000-0000-000000000004"
)

func linkedAdmin(t *testing.T) (usecase.AdminUsecase, repository.UserRepository) {
	t.Helper()
	users := repository.NewMemoryUserRepository()
	return usecase.NewAdminUsecase(repository.NewLinkedMemoryAdminRepository(users), nil), users
}

func rolesOf(t *testing.T, users repository.UserRepository, id string) []string {
	t.Helper()
	u, err := users.FindByID(id)
	if err != nil {
		t.Fatal(err)
	}
	out := []string{}
	for _, r := range u.Roles {
		out = append(out, string(r))
	}
	slices.Sort(out)
	return out
}

func TestAdminProdiSetsOperationalRolesOfAnAccount(t *testing.T) {
	uc, users := linkedAdmin(t)
	before := rolesOf(t, users, dosenID)

	desired := append(append([]string{}, before...), "GKM")
	desired = slices.DeleteFunc(desired, func(r string) bool { return r == "DOSEN_PEMBINA" })
	acc, err := uc.SetAccountRoles(adminID, model.RoleAdminProdi, dosenID, model.AccountRolesUpdate{Roles: desired})
	if err != nil {
		t.Fatalf("Admin Prodi should manage operational roles: %v", err)
	}
	got := rolesOf(t, users, dosenID)
	if !slices.Contains(got, "GKM") || slices.Contains(got, "DOSEN_PEMBINA") {
		t.Fatalf("login roles not updated: %v", got)
	}
	if !slices.Equal(acc.Roles, got) {
		t.Fatalf("response %v differs from stored %v", acc.Roles, got)
	}
	// Mandate held by the account (DOSEN_VERIFIKATOR) stays untouched.
	if !slices.Contains(got, "DOSEN_VERIFIKATOR") {
		t.Fatal("unchanged mandate must be preserved")
	}
	logs, _, _ := uc.GetAuditLogs(1, 10)
	if len(logs) == 0 || logs[len(logs)-1].Aksi != "SET_ACCOUNT_ROLES" {
		t.Fatal("role change must be audited")
	}
	last := logs[len(logs)-1]
	if !slices.Equal(last.DataBaru["ditambah"].([]string), []string{"GKM"}) ||
		!slices.Equal(last.DataBaru["dicabut"].([]string), []string{"DOSEN_PEMBINA"}) ||
		last.DataLama["roles"] == nil {
		t.Fatalf("audit detail: lama=%v baru=%v", last.DataLama, last.DataBaru)
	}
}

func TestAdminProdiRoleGuardrails(t *testing.T) {
	uc, users := linkedAdmin(t)
	forbidden := func(name string, err error) {
		t.Helper()
		if !errors.Is(err, usecase.ErrForbiddenRoleAction) {
			t.Fatalf("%s: want forbidden, got %v", name, err)
		}
	}
	dosen := rolesOf(t, users, dosenID)

	_, err := uc.SetAccountRoles(adminID, model.RoleAdminProdi, adminID, model.AccountRolesUpdate{Roles: []string{"ADMIN_PRODI", "GKM"}})
	forbidden("own account", err)

	_, err = uc.SetAccountRoles(adminID, model.RoleAdminProdi, dosenID, model.AccountRolesUpdate{Roles: append(dosen, "KAPRODI")})
	forbidden("grant KAPRODI", err)

	_, err = uc.SetAccountRoles(adminID, model.RoleAdminProdi, dosenID, model.AccountRolesUpdate{Roles: append(dosen, "ADMIN_PRODI")})
	forbidden("grant ADMIN_PRODI", err)

	_, err = uc.SetAccountRoles(adminID, model.RoleAdminProdi, dosenID, model.AccountRolesUpdate{Roles: append(dosen, "PENGELOLA_ADUAN")})
	forbidden("appoint Pengelola Aduan", err)

	withoutVerifier := slices.DeleteFunc(append([]string{}, dosen...), func(r string) bool { return r == "DOSEN_VERIFIKATOR" })
	_, err = uc.SetAccountRoles(adminID, model.RoleAdminProdi, dosenID, model.AccountRolesUpdate{Roles: withoutVerifier})
	forbidden("revoke Dosen Verifikator", err)

	kaprodi := rolesOf(t, users, kaprodiID)
	_, err = uc.SetAccountRoles(adminID, model.RoleAdminProdi, kaprodiID, model.AccountRolesUpdate{Roles: slices.DeleteFunc(kaprodi, func(r string) bool { return r == "KAPRODI" })})
	forbidden("remove KAPRODI", err)

	gkm := rolesOf(t, users, gkmID)
	_, err = uc.SetAccountRoles(adminID, model.RoleAdminProdi, gkmID, model.AccountRolesUpdate{Roles: gkm, PenangananKekerasan: false})
	forbidden("withdraw PGL-K", err)

	if _, err = uc.SetAccountRoles(adminID, model.RoleAdminProdi, dosenID, model.AccountRolesUpdate{Roles: nil}); err == nil {
		t.Fatal("an account needs at least one role")
	}
	if _, err = uc.SetAccountRoles(adminID, model.RoleDosen, dosenID, model.AccountRolesUpdate{Roles: dosen}); !errors.Is(err, usecase.ErrForbiddenRoleAction) {
		t.Fatal("only Kaprodi and Admin Prodi manage roles")
	}
	if got := rolesOf(t, users, dosenID); !slices.Equal(got, dosen) {
		t.Fatalf("rejected requests must not change roles: %v", got)
	}
}

func TestKaprodiAppointsMandatesThroughAccountEditor(t *testing.T) {
	uc, users := linkedAdmin(t)
	dosen := rolesOf(t, users, dosenID)
	acc, err := uc.SetAccountRoles(kaprodiID, model.RoleKaprodi, dosenID, model.AccountRolesUpdate{Roles: append(dosen, "PENGELOLA_ADUAN"), PenangananKekerasan: true})
	if err != nil {
		t.Fatal(err)
	}
	if !acc.PenangananKekerasan || !slices.Contains(acc.Roles, "PENGELOLA_ADUAN") {
		t.Fatalf("PGL-K appointment not stored: %+v", acc)
	}
	// Withdrawing only the PGL-K mandate keeps the Pengelola Aduan role.
	acc, err = uc.SetAccountRoles(kaprodiID, model.RoleKaprodi, dosenID, model.AccountRolesUpdate{Roles: acc.Roles, PenangananKekerasan: false})
	if err != nil {
		t.Fatal(err)
	}
	if acc.PenangananKekerasan || !slices.Contains(acc.Roles, "PENGELOLA_ADUAN") {
		t.Fatalf("PGL-K withdrawal wrong: %+v", acc)
	}
	_, err = uc.SetAccountRoles(kaprodiID, model.RoleKaprodi, adminID, model.AccountRolesUpdate{Roles: []string{"PENGELOLA_ADUAN", "KAPRODI"}})
	if !errors.Is(err, usecase.ErrForbiddenRoleAction) {
		t.Fatal("KAPRODI is never granted from role settings")
	}
	accounts, err := uc.ListAccounts(model.RoleAdminProdi, "hendra")
	if err != nil || len(accounts) != 1 || accounts[0].ID != dosenID {
		t.Fatalf("account search: %v %+v", err, accounts)
	}
}
