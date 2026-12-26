package usecase

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"simpro-backend/internal/model"
)

// ReplaceKaprodi moves the Kaprodi position to another lecturer. Admin Prodi only.
//
// Kaprodi is a position on a lecturer's own account: the new holder also keeps
// (or gets) Dosen, the previous holder loses Kaprodi and carries on as Dosen.
// Existing accounts, other roles and mandates are not touched.
//
// With a database transaction a failure rolls everything back. Without one (REST
// or memory) the steps already done are undone here, so the position is never
// left empty: it is added to the new holder before it leaves the previous one.
func (u *adminUsecase) ReplaceKaprodi(actorID string, actorRole model.Role, userID string) (*model.AccountRoles, error) {
	if actorRole != model.RoleAdminProdi {
		return nil, ErrForbiddenRoleAction
	}
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil, errors.New("dosen pengganti wajib dipilih")
	}
	if userID == actorID {
		return nil, fmt.Errorf("%w: akun sendiri tidak dapat diangkat menjadi Kaprodi", ErrForbiddenRoleAction)
	}
	next, err := u.findAccount(userID)
	if err != nil {
		return nil, err
	}
	if accountType(next.TipePengguna, next.Roles) != accountLecturer {
		return nil, errors.New("Kaprodi harus dipilih dari akun dosen")
	}
	if !next.IsActive {
		return nil, errors.New("akun dosen ini tidak aktif")
	}

	assignments, err := u.repo.GetUserRoles()
	if err != nil {
		return nil, err
	}
	const kaprodi, dosen = string(model.RoleKaprodi), string(model.RoleDosen)
	var previous []*model.UserRoleAssignment
	lecturers := map[string]bool{}
	alreadyHolds := false
	for _, a := range assignments {
		switch strings.ToUpper(a.Role) {
		case dosen:
			lecturers[a.UserID] = true
		case kaprodi:
			if a.UserID == userID {
				alreadyHolds = true
			} else {
				previous = append(previous, a)
			}
		}
	}
	if alreadyHolds && len(previous) == 0 {
		return nil, fmt.Errorf("%s sudah menjabat sebagai Kaprodi", next.NamaLengkap)
	}

	var undo []func()
	fail := func(err error) (*model.AccountRoles, error) {
		for _, step := range slices.Backward(undo) {
			step()
		}
		return nil, err
	}
	assign := func(id, nama, email, role string) error {
		a := &model.UserRoleAssignment{UserID: id, NamaLengkap: nama, Email: email, Role: role}
		if err := u.repo.AssignUserRole(a); err != nil {
			return fmt.Errorf("gagal menetapkan peran %s: %w", role, err)
		}
		undo = append(undo, func() { _ = u.repo.RevokeUserRole(a.ID) })
		return nil
	}

	if !lecturers[userID] {
		if err := assign(userID, next.NamaLengkap, next.Email, dosen); err != nil {
			return fail(err)
		}
	}
	if !alreadyHolds {
		if err := assign(userID, next.NamaLengkap, next.Email, kaprodi); err != nil {
			return fail(err)
		}
	}
	names := make([]string, 0, len(previous))
	for _, old := range previous {
		names = append(names, old.NamaLengkap)
		if !lecturers[old.UserID] {
			if err := assign(old.UserID, old.NamaLengkap, old.Email, dosen); err != nil {
				return fail(err)
			}
		}
	}
	for _, old := range previous {
		if err := u.repo.RevokeUserRole(old.ID); err != nil {
			return fail(fmt.Errorf("gagal mencabut jabatan Kaprodi sebelumnya: %w", err))
		}
		restored := *old
		undo = append(undo, func() { _ = u.repo.AssignUserRole(&restored) })
	}

	// This change must leave a trace: without its audit row it does not happen.
	if err := u.repo.LogAudit(&model.AuditLog{
		UserID:   actorID,
		NamaUser: string(actorRole),
		Aksi:     "GANTI_KAPRODI",
		Tabel:    "user_roles",
		RecordID: userID,
		DataLama: map[string]interface{}{"kaprodi": strings.Join(names, "; ")},
		DataBaru: map[string]interface{}{"kaprodi": next.NamaLengkap},
	}); err != nil {
		return fail(fmt.Errorf("gagal mencatat log audit: %w", err))
	}

	updated, err := u.findAccount(userID)
	if err != nil {
		return fail(err)
	}
	updated.TipePengguna = accountLecturer
	return updated, nil
}
