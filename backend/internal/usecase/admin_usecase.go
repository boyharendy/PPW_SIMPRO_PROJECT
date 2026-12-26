package usecase

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/scheduler"
)

var ErrForbiddenRoleAction = errors.New("akses ditolak: peran tidak berwenang melakukan penugasan ini")

// operationalBaseRoles are account roles that Admin Prodi & Kaprodi may manage for new/active accounts.
var operationalBaseRoles = map[string]bool{
	string(model.RoleMahasiswa):        true,
	string(model.RoleDosen):            true,
	string(model.RoleGKM):              true,
	"KOORDINATOR_KP":                   true,
	"KOORDINATOR_PSI":                  true,
	"KOORDINATOR_PDLK":                 true,
	"KOORDINATOR_KP_PSI_PDLK":          true,
	"DOSEN_WALI":                       true,
	"DOSEN_PEMBINA":                    true,
	"KETUA_KELAS":                      true,
	"PENGURUS_HIMPUNAN":                true,
}

// kaprodiExclusiveRoles are special mandates reserved strictly for Kaprodi.
var kaprodiExclusiveRoles = map[string]bool{
	string(model.RolePengelolaAduan):   true,
	string(model.RoleDosenVerifikator): true,
}

type AdminUsecase interface {
	GetSettings() ([]*model.AppSetting, error)
	GetSettingByKey(key string) (*model.AppSetting, error)
	UpdateSetting(key, value string) error
	GetUserRoles() ([]*model.UserRoleAssignment, error)
	AssignUserRole(assignment *model.UserRoleAssignment) error
	AssignUserRoleByActor(actorID string, actorRole model.Role, assignment *model.UserRoleAssignment) error
	RevokeUserRole(id string) error
	RevokeUserRoleByActor(actorID string, actorRole model.Role, id string) error
	GetAuditLogs(page, limit int) ([]*model.AuditLog, int, error)
	RunSchedulerJobs() map[string]int
	ListAccounts(actorRole model.Role, search string) ([]*model.AccountRoles, error)
	SetAccountRoles(actorID string, actorRole model.Role, userID string, update model.AccountRolesUpdate) (*model.AccountRoles, error)
	ReplaceKaprodi(actorID string, actorRole model.Role, userID string) (*model.AccountRoles, error)
}

type adminUsecase struct {
	repo      repository.AdminRepository
	scheduler scheduler.Scheduler
}

func NewAdminUsecase(repo repository.AdminRepository, sched scheduler.Scheduler) AdminUsecase {
	return &adminUsecase{
		repo:      repo,
		scheduler: sched,
	}
}

func (u *adminUsecase) GetSettings() ([]*model.AppSetting, error) {
	return u.repo.GetSettings()
}

func (u *adminUsecase) GetSettingByKey(key string) (*model.AppSetting, error) {
	return u.repo.GetSettingByKey(key)
}

func (u *adminUsecase) UpdateSetting(key, value string) error {
	if strings.TrimSpace(key) == "" {
		return errors.New("key konfigurasi tidak boleh kosong")
	}
	value = strings.TrimSpace(value)
	if err := validateSetting(key, value); err != nil {
		return err
	}
	return u.repo.UpdateSetting(key, value)
}

// validateSetting hanya menerima pengaturan yang benar-benar dipakai sistem, dalam rentang wajarnya.
func validateSetting(key, value string) error {
	if key == model.SettingComplaintVerify {
		var days model.ComplaintVerifyDays
		if json.Unmarshal([]byte(value), &days) != nil || !days.Valid() {
			return errors.New("batas verifikasi aduan harus 1 sampai 30 hari untuk aduan umum dan sensitif")
		}
		return nil
	}
	rule, ok := model.SettingRules[key]
	if !ok {
		return errors.New("pengaturan tidak dikenal: " + key)
	}
	n, err := strconv.Atoi(value)
	if err != nil || n < rule.Min || n > rule.Max {
		return fmt.Errorf("%s harus berupa angka %d sampai %d", rule.Label, rule.Min, rule.Max)
	}
	return nil
}

func (u *adminUsecase) GetUserRoles() ([]*model.UserRoleAssignment, error) {
	return u.repo.GetUserRoles()
}

func (u *adminUsecase) AssignUserRole(assignment *model.UserRoleAssignment) error {
	if strings.TrimSpace(assignment.UserID) == "" || strings.TrimSpace(assignment.Role) == "" {
		return errors.New("user_id dan role wajib diisi")
	}
	assignment.Role = strings.ToUpper(strings.TrimSpace(assignment.Role))
	if assignment.PenangananKekerasan && assignment.Role != string(model.RolePengelolaAduan) {
		return errors.New("mandat penanganan kekerasan (PGL-K) hanya berlaku untuk peran PENGELOLA_ADUAN")
	}
	return u.repo.AssignUserRole(assignment)
}

func (u *adminUsecase) AssignUserRoleByActor(actorID string, actorRole model.Role, assignment *model.UserRoleAssignment) error {
	if strings.TrimSpace(assignment.UserID) == "" || strings.TrimSpace(assignment.Role) == "" {
		return errors.New("user_id dan role wajib diisi")
	}
	role := strings.ToUpper(strings.TrimSpace(assignment.Role))
	assignment.Role = role

	if assignment.PenangananKekerasan && role != string(model.RolePengelolaAduan) {
		return errors.New("mandat penanganan kekerasan (PGL-K) hanya berlaku untuk peran PENGELOLA_ADUAN")
	}

	switch actorRole {
	case model.RoleKaprodi:
		if !operationalBaseRoles[role] && !kaprodiExclusiveRoles[role] {
			return errors.New("role target tidak diizinkan untuk ditetapkan melalui pengaturan peran")
		}
	case model.RoleAdminProdi:
		if actorID != "" && assignment.UserID == actorID {
			return ErrForbiddenRoleAction
		}
		if assignment.PenangananKekerasan || !operationalBaseRoles[role] {
			return ErrForbiddenRoleAction
		}
	default:
		return ErrForbiddenRoleAction
	}
	if account, err := u.findAccount(assignment.UserID); err == nil {
		if err := checkRoleFitsAccount(account, role); err != nil {
			return err
		}
	} else if !errors.Is(err, errAccountNotFound) {
		return err
	}

	if err := u.repo.AssignUserRole(assignment); err != nil {
		return err
	}

	_ = u.repo.LogAudit(&model.AuditLog{
		UserID:   actorID,
		NamaUser: string(actorRole),
		Aksi:     "ASSIGN_ROLE",
		Tabel:    "user_roles",
		RecordID: assignment.ID,
		DataBaru: map[string]interface{}{
			"user_id":              assignment.UserID,
			"nama_lengkap":         assignment.NamaLengkap,
			"role":                 assignment.Role,
			"penanganan_kekerasan": assignment.PenangananKekerasan,
		},
	})
	return nil
}

func (u *adminUsecase) RevokeUserRole(id string) error {
	return u.repo.RevokeUserRole(id)
}

func (u *adminUsecase) RevokeUserRoleByActor(actorID string, actorRole model.Role, id string) error {
	if strings.TrimSpace(id) == "" {
		return errors.New("id penugasan peran wajib diisi")
	}

	roles, err := u.repo.GetUserRoles()
	if err != nil {
		return err
	}
	var target *model.UserRoleAssignment
	for _, r := range roles {
		if r.ID == id {
			target = r
			break
		}
	}

	if actorRole == model.RoleAdminProdi {
		if target == nil {
			return errors.New("penugasan peran tidak ditemukan")
		}
		if actorID != "" && target.UserID == actorID {
			return ErrForbiddenRoleAction
		}
		if !operationalBaseRoles[strings.ToUpper(target.Role)] {
			return ErrForbiddenRoleAction
		}
	} else if actorRole != model.RoleKaprodi {
		return ErrForbiddenRoleAction
	} else if target == nil {
		return errors.New("penugasan peran tidak ditemukan")
	} else if role := strings.ToUpper(target.Role); role == string(model.RoleKaprodi) || role == string(model.RoleAdminProdi) {
		return fmt.Errorf("%w: jabatan struktural mengikuti data induk prodi", ErrForbiddenRoleAction)
	}

	if err := u.repo.RevokeUserRole(id); err != nil {
		return err
	}

	oldData := map[string]interface{}{"id": id}
	if target != nil {
		oldData["user_id"] = target.UserID
		oldData["role"] = target.Role
		oldData["nama_lengkap"] = target.NamaLengkap
	}
	_ = u.repo.LogAudit(&model.AuditLog{
		UserID:   actorID,
		NamaUser: string(actorRole),
		Aksi:     "REVOKE_ROLE",
		Tabel:    "user_roles",
		RecordID: id,
		DataLama: oldData,
	})
	return nil
}

func (u *adminUsecase) GetAuditLogs(page, limit int) ([]*model.AuditLog, int, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	offset := (page - 1) * limit
	return u.repo.GetAuditLogs(limit, offset)
}

func (u *adminUsecase) RunSchedulerJobs() map[string]int {
	if u.scheduler != nil {
		return u.scheduler.RunAllJobs()
	}
	return make(map[string]int)
}
