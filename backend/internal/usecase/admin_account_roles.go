package usecase

import (
	"errors"
	"fmt"
	"slices"
	"sort"
	"strings"

	"simpro-backend/internal/model"
)

// CanManageRole reports whether actorRole may add or remove role on another
// account through Pengaturan > Peran.
//
//   - Admin Prodi and Kaprodi manage every operational role (operationalBaseRoles).
//   - Pengelola Aduan (incl. the PGL-K mandate) and Dosen Verifikator stay
//     Kaprodi appointments.
//   - KAPRODI and ADMIN_PRODI are structural positions and are kept as they are
//     here. Kaprodi changes hands only through ReplaceKaprodi.
func CanManageRole(actorRole model.Role, role string) bool {
	role = strings.ToUpper(strings.TrimSpace(role))
	switch actorRole {
	case model.RoleKaprodi:
		return operationalBaseRoles[role] || kaprodiExclusiveRoles[role]
	case model.RoleAdminProdi:
		return operationalBaseRoles[role]
	}
	return false
}

const (
	accountStudent  = "MAHASISWA"
	accountLecturer = "DOSEN"
	accountStaff    = "TENDIK"
)

// rolesByAccountType lists the roles that fit each type of account. Structural
// positions are left out: they come from master data, not from this page.
var rolesByAccountType = map[string][]string{
	accountStudent: {"MAHASISWA", "KETUA_KELAS", "PENGURUS_HIMPUNAN"},
	accountLecturer: {"DOSEN", "DOSEN_WALI", "DOSEN_PEMBINA", "GKM", "KOORDINATOR_KP_PSI_PDLK",
		"KOORDINATOR_KP", "KOORDINATOR_PSI", "KOORDINATOR_PDLK", "DOSEN_VERIFIKATOR", "PENGELOLA_ADUAN"},
	accountStaff: {"PENGELOLA_ADUAN"},
}

var accountTypeLabels = map[string]string{
	accountStudent:  "mahasiswa",
	accountLecturer: "dosen",
	accountStaff:    "tenaga kependidikan",
}

// accountType returns the type stored on the profile. Accounts without one (local
// mode) are recognised from their current roles; "" means it cannot be told, for
// example the demo account that holds every role.
func accountType(stored string, roles []string) string {
	stored = strings.ToUpper(strings.TrimSpace(stored))
	if rolesByAccountType[stored] != nil {
		return stored
	}
	var student, lecturer, staff bool
	for _, r := range roles {
		r = strings.ToUpper(r)
		switch {
		case r == string(model.RoleHimpunan) || slices.Contains(rolesByAccountType[accountStudent], r):
			student = true
		case r == string(model.RoleAdminProdi) || slices.Contains(rolesByAccountType[accountStaff], r):
			staff = true
		case r == string(model.RoleKaprodi) || slices.Contains(rolesByAccountType[accountLecturer], r):
			lecturer = true
		}
	}
	switch {
	case student && (lecturer || staff):
		return ""
	case student:
		return accountStudent
	case lecturer:
		return accountLecturer
	case staff:
		return accountStaff
	}
	return ""
}

// checkRoleFitsAccount refuses to add a role that does not belong to the type of
// account, for example Dosen on a student. Existing roles may still be removed.
func checkRoleFitsAccount(account *model.AccountRoles, role string) error {
	kind := accountType(account.TipePengguna, account.Roles)
	if kind == "" || slices.Contains(rolesByAccountType[kind], role) {
		return nil
	}
	return fmt.Errorf("peran %s tidak dapat diberikan kepada akun %s", strings.ReplaceAll(role, "_", " "), accountTypeLabels[kind])
}

func (u *adminUsecase) ListAccounts(actorRole model.Role, search string) ([]*model.AccountRoles, error) {
	if actorRole != model.RoleKaprodi && actorRole != model.RoleAdminProdi {
		return nil, ErrForbiddenRoleAction
	}
	accounts, err := u.repo.ListAccounts(search)
	if err != nil {
		return nil, err
	}
	for _, a := range accounts {
		a.TipePengguna = accountType(a.TipePengguna, a.Roles)
	}
	return accounts, nil
}

var errAccountNotFound = errors.New("akun tidak terdaftar")

func (u *adminUsecase) findAccount(userID string) (*model.AccountRoles, error) {
	accounts, err := u.repo.ListAccounts("")
	if err != nil {
		return nil, err
	}
	for _, a := range accounts {
		if a.ID == userID {
			return a, nil
		}
	}
	return nil, errAccountNotFound
}

func (u *adminUsecase) SetAccountRoles(actorID string, actorRole model.Role, userID string, update model.AccountRolesUpdate) (*model.AccountRoles, error) {
	if actorRole != model.RoleKaprodi && actorRole != model.RoleAdminProdi {
		return nil, ErrForbiddenRoleAction
	}
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil, errors.New("akun wajib dipilih")
	}
	if actorID != "" && userID == actorID {
		return nil, fmt.Errorf("%w: peran akun sendiri tidak dapat diubah", ErrForbiddenRoleAction)
	}

	desired := map[string]bool{}
	for _, r := range update.Roles {
		if r = strings.ToUpper(strings.TrimSpace(r)); r != "" {
			desired[r] = true
		}
	}
	if len(desired) == 0 {
		return nil, errors.New("akun minimal memiliki satu peran")
	}
	pglk := update.PenangananKekerasan && desired[string(model.RolePengelolaAduan)]

	assignments, err := u.repo.GetUserRoles()
	if err != nil {
		return nil, err
	}
	current := map[string]*model.UserRoleAssignment{}
	for _, a := range assignments {
		if a.UserID == userID {
			current[strings.ToUpper(a.Role)] = a
		}
	}
	account, err := u.findAccount(userID)
	if err != nil {
		return nil, err
	}

	var toAdd, toRemove []string
	for r := range desired {
		if current[r] == nil {
			toAdd = append(toAdd, r)
		}
	}
	for r := range current {
		if !desired[r] {
			toRemove = append(toRemove, r)
		}
	}
	sort.Strings(toAdd)
	sort.Strings(toRemove)
	for _, r := range append(append([]string{}, toAdd...), toRemove...) {
		if !CanManageRole(actorRole, r) {
			return nil, fmt.Errorf("%w: peran %s tidak dapat diubah oleh %s", ErrForbiddenRoleAction, r, actorRole)
		}
	}

	for _, r := range toAdd {
		if err := checkRoleFitsAccount(account, r); err != nil {
			return nil, err
		}
	}

	// Changing the PGL-K mandate on a Pengelola Aduan that stays is a Kaprodi act.
	pgl := current[string(model.RolePengelolaAduan)]
	reappoint := pgl != nil && desired[string(model.RolePengelolaAduan)] && pgl.PenangananKekerasan != pglk
	if reappoint && actorRole != model.RoleKaprodi {
		return nil, fmt.Errorf("%w: penunjukan PGL-K hanya oleh Kaprodi", ErrForbiddenRoleAction)
	}
	if reappoint {
		toRemove = append(toRemove, string(model.RolePengelolaAduan))
		toAdd = append(toAdd, string(model.RolePengelolaAduan))
	}
	if len(toAdd) == 0 && len(toRemove) == 0 {
		account.TipePengguna = accountType(account.TipePengguna, account.Roles)
		return account, nil
	}

	before := append([]string{}, account.Roles...)
	for _, r := range toRemove {
		if err := u.repo.RevokeUserRole(current[r].ID); err != nil {
			return nil, fmt.Errorf("gagal mencabut peran %s: %w", r, err)
		}
	}
	for _, r := range toAdd {
		if err := u.repo.AssignUserRole(&model.UserRoleAssignment{
			UserID:              userID,
			NamaLengkap:         account.NamaLengkap,
			Email:               account.Email,
			Role:                r,
			PenangananKekerasan: r == string(model.RolePengelolaAduan) && pglk,
		}); err != nil {
			return nil, fmt.Errorf("gagal menetapkan peran %s: %w", r, err)
		}
	}

	updated, err := u.findAccount(userID)
	if err != nil {
		return nil, err
	}
	updated.TipePengguna = accountType(account.TipePengguna, account.Roles)
	_ = u.repo.LogAudit(&model.AuditLog{
		UserID:   actorID,
		NamaUser: string(actorRole),
		Aksi:     "SET_ACCOUNT_ROLES",
		Tabel:    "user_roles",
		RecordID: userID,
		DataLama: map[string]interface{}{"roles": before, "penanganan_kekerasan": account.PenangananKekerasan},
		DataBaru: map[string]interface{}{
			"nama_lengkap":         account.NamaLengkap,
			"roles":                updated.Roles,
			"penanganan_kekerasan": updated.PenangananKekerasan,
			"ditambah":             changedRoles(updated.Roles, before),
			"dicabut":              changedRoles(before, updated.Roles),
		},
	})
	return updated, nil
}

// changedRoles returns the roles in a that are not in b (sorted, never nil).
func changedRoles(a, b []string) []string {
	out := []string{}
	for _, r := range a {
		if !slices.Contains(b, r) {
			out = append(out, r)
		}
	}
	sort.Strings(out)
	return out
}
