package usecase

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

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

// checkActivitySchedules memastikan jadwal kegiatan berada di tahun anggarannya, karena serapan
// per triwulan dan penanda kegiatan terlambat dihitung dari tanggal itu.
func checkActivitySchedules(doc *model.RkaDocument, year string) error {
	for _, act := range doc.Activities {
		var dates []string
		for _, raw := range []string{act.JadwalMulai, act.JadwalSelesai} {
			if len(raw) < 10 {
				continue
			}
			if _, err := time.Parse("2006-01-02", raw[:10]); err != nil {
				return fmt.Errorf("jadwal kegiatan %s tidak valid", act.NamaKegiatan)
			}
			if raw[:4] != year {
				return fmt.Errorf("jadwal kegiatan %s harus berada di tahun anggaran %s", act.NamaKegiatan, year)
			}
			dates = append(dates, raw[:10])
		}
		if len(dates) == 2 && dates[1] < dates[0] {
			return fmt.Errorf("jadwal selesai kegiatan %s mendahului jadwal mulai", act.NamaKegiatan)
		}
	}
	return nil
}

// collectActivityItems menyalin pos yang hanya ditulis di dalam kegiatan ke daftar pos dokumen,
// karena realisasi dan serapan dihitung dari daftar itu.
func collectActivityItems(doc *model.RkaDocument) {
	listed := map[string]bool{}
	for _, item := range doc.BudgetItems {
		listed[item.ID] = item.ID != ""
	}
	for _, act := range doc.Activities {
		for _, item := range act.BudgetItems {
			if item.ID == "" || listed[item.ID] {
				continue
			}
			listed[item.ID] = true
			if item.ActivityID == "" {
				item.ActivityID = act.ID
			}
			doc.BudgetItems = append(doc.BudgetItems, item)
		}
	}
}

func (u *rkaUsecase) CreateRka(doc *model.RkaDocument) (*model.RkaDocument, error) {
	if strings.TrimSpace(string(doc.TahunAnggaran)) == "" {
		return nil, errors.New("tahun anggaran wajib diisi")
	}
	year, err := strconv.Atoi(strings.TrimSpace(string(doc.TahunAnggaran)))
	if err != nil || year < 2000 || year > 2100 {
		return nil, errors.New("tahun anggaran harus berupa tahun yang valid, misalnya 2026")
	}
	doc.TahunAnggaran = model.FlexString(strconv.Itoa(year))
	if existing, findErr := u.repo.FindByYear(string(doc.TahunAnggaran)); findErr == nil && existing != nil {
		return nil, fmt.Errorf("dokumen RKA tahun anggaran %d sudah ada", year)
	}
	if err := checkActivitySchedules(doc, strconv.Itoa(year)); err != nil {
		return nil, err
	}
	total, err := recomputeAndValidateDocPagu(doc)
	if err != nil {
		return nil, err
	}
	doc.PaguTotal = total
	collectActivityItems(doc)
	doc.Status = model.BudgetStatusDraf
	return u.repo.Create(doc)
}

func (u *rkaUsecase) UpdateRka(tahun string, doc *model.RkaDocument) (*model.RkaDocument, error) {
	total, err := recomputeAndValidateDocPagu(doc)
	if err != nil {
		return nil, err
	}
	doc.PaguTotal = total
	collectActivityItems(doc)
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
	if ratifiedBudget(existingStatus) {
		switch normalizeBudgetStatus(doc.Status) {
		case model.BudgetStatusDraf, model.BudgetStatusDiajukan:
			return nil, errors.New("RKA yang sudah disahkan tidak dapat dikembalikan ke draf; buat revisi baru")
		}
		if !approvalChanged && budgetPlanChanged(existing, doc) {
			return nil, errors.New("kegiatan dan pagu RKA yang sudah disahkan hanya dapat diubah melalui revisi yang disetujui Kaprodi")
		}
	}
	if len(doc.Activities) == 0 && len(doc.BudgetItems) == 0 {
		// Pembaruan status/metadata saja: pagu yang tersimpan tidak boleh ikut menjadi nol.
		doc.PaguTotal = existing.PaguTotal
		return u.repo.Update(tahun, doc)
	}
	// Dokumen lama yang sudah disahkan tetap dapat ditutup walau jadwalnya belum rapi.
	if !ratifiedBudget(existingStatus) || approvalChanged {
		if err := checkActivitySchedules(doc, strings.TrimSpace(string(existing.TahunAnggaran))); err != nil {
			return nil, err
		}
	}
	return u.UpdateRka(tahun, doc)
}

func ratifiedBudget(s model.BudgetStatus) bool {
	return s == model.BudgetStatusAktif || s == model.BudgetStatusDisetujui
}

// allBudgetItems menggabungkan pos pada dokumen dan pos di dalam kegiatan tanpa duplikasi.
func allBudgetItems(doc *model.RkaDocument) map[string]*model.RkaBudgetItem {
	items := map[string]*model.RkaBudgetItem{}
	for _, act := range doc.Activities {
		for _, item := range act.BudgetItems {
			items[item.ID] = item
		}
	}
	for _, item := range doc.BudgetItems {
		items[item.ID] = item
	}
	return items
}

// budgetPlanChanged membandingkan kegiatan dan alokasi pos. Status pelaksanaan boleh berubah
// karena diperbarui saat realisasi dicatat.
func budgetPlanChanged(existing, next *model.RkaDocument) bool {
	before, after := allBudgetItems(existing), allBudgetItems(next)
	if len(before) > 0 && len(after) > 0 {
		for id, item := range after {
			old := before[id]
			if old == nil || math.Abs(old.AnggaranAlokasi-item.AnggaranAlokasi) >= 0.01 {
				return true
			}
		}
		for id, item := range before {
			if item.IsActive && after[id] == nil {
				return true
			}
		}
	}
	if len(existing.Activities) == 0 || len(next.Activities) == 0 {
		return false
	}
	names := map[string]string{}
	for _, act := range existing.Activities {
		names[act.ID] = strings.TrimSpace(act.NamaKegiatan)
	}
	for _, act := range next.Activities {
		name, known := names[act.ID]
		if !known || name != strings.TrimSpace(act.NamaKegiatan) {
			return true
		}
	}
	return false
}

func (u *rkaUsecase) GetRealizations(tahun string) ([]*model.RkaRealization, error) {
	return u.repo.FindRealizations(tahun)
}

func (u *rkaUsecase) AddRealization(tahun string, realization *model.RkaRealization) error {
	if realization.BudgetItemId == "" || realization.Nominal <= 0 {
		return errors.New("budget_item_id dan nominal valid wajib diisi")
	}
	doc, err := u.repo.FindByYear(tahun)
	if err != nil {
		if doc, err = u.repo.FindByID(tahun); err != nil {
			return err
		}
	}
	if !ratifiedBudget(normalizeBudgetStatus(doc.Status)) {
		return errors.New("realisasi hanya dapat dicatat pada RKA yang sudah disahkan dan belum ditutup")
	}
	if allBudgetItems(doc)[realization.BudgetItemId] == nil {
		return errors.New("pos anggaran tidak ditemukan pada RKA tahun ini")
	}
	realization.Uraian = strings.TrimSpace(realization.Uraian)
	if realization.Uraian == "" {
		return errors.New("uraian realisasi wajib diisi")
	}
	date, err := time.Parse("2006-01-02", realization.TanggalRealisasi)
	if err != nil {
		return errors.New("tanggal realisasi wajib diisi dengan format YYYY-MM-DD")
	}
	if strconv.Itoa(date.Year()) != string(doc.TahunAnggaran) {
		return fmt.Errorf("tanggal realisasi harus berada pada tahun anggaran %s", doc.TahunAnggaran)
	}
	if realization.TanggalRealisasi > time.Now().Format("2006-01-02") {
		return errors.New("tanggal realisasi tidak boleh di masa depan")
	}
	// Realisasi perjalanan dinas hanya berasal dari konfirmasi perjalanan, bukan input manual.
	realization.SumberPencatatan, realization.TravelOrderID = "MANUAL", ""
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
