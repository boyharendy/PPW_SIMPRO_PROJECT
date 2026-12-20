package usecase

import (
	"encoding/json"
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type RkaUsecase interface {
	GetRkaList() ([]*model.RkaDocument, error)
	GetRkaByYear(tahun string) (*model.RkaDocument, error)
	GetRkaByID(id string) (*model.RkaDocument, error)
	CreateRka(doc *model.RkaDocument) (*model.RkaDocument, error)
	UpdateRka(tahun string, doc *model.RkaDocument) (*model.RkaDocument, error)
	// UpdateRkaAs = UpdateRka dengan pemeriksaan peran: hanya Kaprodi yang boleh mengesahkan,
	// mengubah status, atau menutup dokumen. Dokumen yang sudah ditutup tidak bisa diubah.
	UpdateRkaAs(tahun string, doc *model.RkaDocument, role model.Role) (*model.RkaDocument, error)
	AddRealization(tahun string, realization *model.RkaRealization) error
	GetRealizations(tahun string) ([]*model.RkaRealization, error)
	GetSerapan(tahun string) (*model.RkaSerapan, error)

	GetWorkingVersion(rkaIDOrYear string) (*model.RkaVersion, error)
	UpdateWorkingVersion(rkaIDOrYear string, ifMatchVersion int, payload map[string]interface{}) (*model.RkaVersion, error)
	SubmitWorkingVersion(rkaIDOrYear string) error
	GetVersionDiff(rkaIDOrYear string, nomorVersi int) (map[string]interface{}, error)
	DecideVersion(rkaIDOrYear string, nomorVersi int, approved bool, actorID string) error
	CloseRka(rkaIDOrYear string) error
}

type rkaUsecase struct {
	repo repository.RkaRepository
}

func NewRkaUsecase(repo repository.RkaRepository) RkaUsecase {
	return &rkaUsecase{repo: repo}
}

func (u *rkaUsecase) GetRkaList() ([]*model.RkaDocument, error) {
	return u.repo.FindAll()
}

func (u *rkaUsecase) GetRkaByYear(tahun string) (*model.RkaDocument, error) {
	return u.repo.FindByYear(tahun)
}

func (u *rkaUsecase) GetRkaByID(id string) (*model.RkaDocument, error) {
	return u.repo.FindByID(id)
}

func recomputeAndValidateDocPagu(doc *model.RkaDocument) (float64, error) {
	var total float64
	seen := make(map[string]bool)

	for _, act := range doc.Activities {
		for _, item := range act.BudgetItems {
			if item.AnggaranAlokasi < 0 {
				return 0, errors.New("anggaran alokasi tidak boleh bernilai negatif")
			}
			total += item.AnggaranAlokasi
			if item.ID != "" {
				seen[item.ID] = true
			}
		}
	}

	for _, item := range doc.BudgetItems {
		if item.AnggaranAlokasi < 0 {
			return 0, errors.New("anggaran alokasi tidak boleh bernilai negatif")
		}
		if item.ID == "" || !seen[item.ID] {
			total += item.AnggaranAlokasi
		}
	}
	return total, nil
}

func (u *rkaUsecase) CreateRka(doc *model.RkaDocument) (*model.RkaDocument, error) {
	if strings.TrimSpace(string(doc.TahunAnggaran)) == "" {
		return nil, errors.New("tahun anggaran wajib diisi")
	}
	total, err := recomputeAndValidateDocPagu(doc)
	if err != nil {
		return nil, err
	}
	doc.PaguTotal = total
	doc.Status = model.BudgetStatusDraf
	return u.repo.Create(doc)
}

func (u *rkaUsecase) UpdateRka(tahun string, doc *model.RkaDocument) (*model.RkaDocument, error) {
	total, err := recomputeAndValidateDocPagu(doc)
	if err != nil {
		return nil, err
	}
	doc.PaguTotal = total
	return u.repo.Update(tahun, doc)
}

func normalizeBudgetStatus(s model.BudgetStatus) model.BudgetStatus {
	if s == model.BudgetStatusDraft {
		return model.BudgetStatusDraf
	}
	return s
}

func workflowActiveVersion(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var wf struct {
		VersiAktifID string `json:"versi_aktif_id"`
	}
	_ = json.Unmarshal(raw, &wf)
	return wf.VersiAktifID
}

func (u *rkaUsecase) UpdateRkaAs(tahun string, doc *model.RkaDocument, role model.Role) (*model.RkaDocument, error) {
	existing, err := u.repo.FindByYear(tahun)
	if err != nil {
		existing, err = u.repo.FindByID(tahun)
		if err != nil {
			return nil, err
		}
	}
	existingStatus := normalizeBudgetStatus(existing.Status)
	if existingStatus == model.BudgetStatusDitutup || existingStatus == model.BudgetStatusArsip {
		return nil, errors.New("dokumen RKA sudah ditutup/diarsipkan dan tidak dapat diubah")
	}
	if doc.Status == "" {
		doc.Status = existing.Status
	}
	if strings.TrimSpace(doc.Judul) != "" &&
		strings.TrimSpace(doc.Judul) != strings.TrimSpace(existing.Judul) &&
		existingStatus != model.BudgetStatusDraf {
		return nil, errors.New("judul atau metadata dokumen RKA hanya dapat diubah saat status masih Draf")
	}
	statusChanged := normalizeBudgetStatus(doc.Status) != existingStatus
	approvalChanged := workflowActiveVersion(doc.WorkflowState) != workflowActiveVersion(existing.WorkflowState)
	if (statusChanged || approvalChanged) && role != model.RoleKaprodi {
		return nil, errors.New("hanya Kaprodi yang dapat mengesahkan, mengubah status, atau menutup RKA")
	}
	return u.UpdateRka(tahun, doc)
}

func (u *rkaUsecase) GetRealizations(tahun string) ([]*model.RkaRealization, error) {
	return u.repo.FindRealizations(tahun)
}

func (u *rkaUsecase) AddRealization(tahun string, realization *model.RkaRealization) error {
	if realization.BudgetItemId == "" || realization.Nominal <= 0 {
		return errors.New("budget_item_id dan nominal valid wajib diisi")
	}
	return u.repo.AddRealization(realization)
}

func (u *rkaUsecase) GetSerapan(tahun string) (*model.RkaSerapan, error) {
	return u.repo.GetSerapan(tahun)
}

func (u *rkaUsecase) GetWorkingVersion(rkaIDOrYear string) (*model.RkaVersion, error) {
	return u.repo.GetWorkingVersion(rkaIDOrYear)
}

func (u *rkaUsecase) UpdateWorkingVersion(rkaIDOrYear string, ifMatchVersion int, payload map[string]interface{}) (*model.RkaVersion, error) {
	doc, err := u.repo.FindByYear(rkaIDOrYear)
	if err != nil {
		doc, err = u.repo.FindByID(rkaIDOrYear)
	}
	if err != nil {
		return nil, err
	}
	docStatus := normalizeBudgetStatus(doc.Status)
	if docStatus == model.BudgetStatusDitutup || docStatus == model.BudgetStatusArsip {
		return nil, errors.New("dokumen RKA sudah ditutup/diarsipkan dan versi kerjanya tidak dapat diubah")
	}
	if rawJudul, ok := payload["judul"].(string); ok && strings.TrimSpace(rawJudul) != "" {
		if strings.TrimSpace(rawJudul) != strings.TrimSpace(doc.Judul) && docStatus != model.BudgetStatusDraf {
			return nil, errors.New("judul atau metadata dokumen RKA hanya dapat diubah saat status masih Draf")
		}
	}
	return u.repo.UpdateWorkingVersion(rkaIDOrYear, ifMatchVersion, payload)
}

func (u *rkaUsecase) SubmitWorkingVersion(rkaIDOrYear string) error {
	return u.repo.SubmitWorkingVersion(rkaIDOrYear)
}

func (u *rkaUsecase) GetVersionDiff(rkaIDOrYear string, nomorVersi int) (map[string]interface{}, error) {
	return u.repo.GetVersionDiff(rkaIDOrYear, nomorVersi)
}

func (u *rkaUsecase) DecideVersion(rkaIDOrYear string, nomorVersi int, approved bool, actorID string) error {
	if approved {
		doc, err := u.repo.FindByYear(rkaIDOrYear)
		if err != nil {
			doc, err = u.repo.FindByID(rkaIDOrYear)
		}
		if err == nil && doc != nil {
			if _, valErr := recomputeAndValidateDocPagu(doc); valErr != nil {
				return valErr
			}
			for _, act := range doc.Activities {
				if len(act.BudgetItems) == 0 && len(doc.BudgetItems) == 0 {
					return errors.New("setiap kegiatan wajib memiliki pos anggaran sebelum disahkan")
				}
			}
		}
	}
	return u.repo.DecideVersion(rkaIDOrYear, nomorVersi, approved, actorID)
}

func (u *rkaUsecase) CloseRka(rkaIDOrYear string) error {
	return u.repo.CloseRka(rkaIDOrYear)
}
