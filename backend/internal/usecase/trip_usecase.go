package usecase

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type TripUsecase interface {
	BudgetOptions() ([]model.TripBudgetOption, error)
	GetTrips(status string, userID string, page, limit int) ([]*model.TravelOrder, int, error)
	GetTripByID(id string) (*model.TravelOrder, error)
	CreateTrip(userID string, trip *model.TravelOrder) (*model.TravelOrder, error)
	UpdateTrip(id string, trip *model.TravelOrder) (*model.TravelOrder, error)
	DeleteTrip(id string) error
	SubmitTrip(id string) error
	DecideTrip(id, approverID string, decision model.TripDecision) error
	SubmitReport(id string, userID string, ringkasan, fileURL string, totalRealisasi float64) error
	AddProof(id string, proof *model.TravelProof) error
	GetRecap() (*model.TripRecap, error)

	UpdateCosts(id string, costs []*model.TravelCost) error
	UpdateRealizationCosts(id string, costs []*model.TravelCost) error
	ConfirmTrip(id string, actorID string) (*model.TravelOrder, error)
	MarkIncomplete(id, note string) error
	GetCompleteness(id string) (map[string]interface{}, error)
	GetFlags() ([]map[string]interface{}, error)
}

type tripUsecase struct {
	repo     repository.TripRepository
	rkaRepo  repository.RkaRepository
	settings repository.SettingReader
}

// NewConfiguredTripUsecase juga membaca batas laporan perjalanan dinas dari pengaturan sistem.
func NewConfiguredTripUsecase(repo repository.TripRepository, rka repository.RkaRepository, settings repository.SettingReader) TripUsecase {
	return &tripUsecase{repo: repo, rkaRepo: rka, settings: settings}
}

// setReportDeadline menetapkan batas laporan sejak tanggal kembali; nilai dari pengaju diabaikan.
func (u *tripUsecase) setReportDeadline(trip *model.TravelOrder) {
	trip.BatasLaporan = ""
	if back, err := time.Parse("2006-01-02", trip.TanggalKembali); err == nil {
		days := repository.SettingDays(u.settings, model.SettingTripReportDays)
		trip.BatasLaporan = back.AddDate(0, 0, days).Format("2006-01-02")
	}
}

func NewTripUsecase(repo repository.TripRepository, rkaRepo ...repository.RkaRepository) TripUsecase {
	var rka repository.RkaRepository
	if len(rkaRepo) > 0 {
		rka = rkaRepo[0]
	}
	return &tripUsecase{repo: repo, rkaRepo: rka}
}

func (u *tripUsecase) GetTrips(status string, userID string, page, limit int) ([]*model.TravelOrder, int, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	offset := (page - 1) * limit
	return u.repo.FindAll(status, userID, limit, offset)
}

func (u *tripUsecase) GetTripByID(id string) (*model.TravelOrder, error) {
	return u.repo.FindByID(id)
}

func (u *tripUsecase) CreateTrip(userID string, trip *model.TravelOrder) (*model.TravelOrder, error) {
	if strings.TrimSpace(trip.Tujuan) == "" {
		return nil, errors.New("tujuan perjalanan dinas wajib diisi")
	}
	if strings.TrimSpace(trip.Keperluan) == "" && strings.TrimSpace(trip.MaksudKegiatan) != "" {
		trip.Keperluan = trip.MaksudKegiatan
	}
	if strings.TrimSpace(trip.Keperluan) == "" {
		return nil, errors.New("keperluan dinas wajib diisi")
	}
	if err := validateTripDates(trip, false); err != nil {
		return nil, err
	}
	if err := validateCosts(trip.Costs, false); err != nil {
		return nil, err
	}
	trip.ID = ""
	trip.DiajukanOleh = userID
	trip.Status = model.TripStatusDraft
	trip.TotalEstimasiBiaya = 0
	trip.TotalRealisasiBiaya = 0
	trip.Report = nil
	trip.Proofs = nil
	trip.DisetujuiOleh = ""
	trip.DikonfirmasiOleh = ""
	for _, c := range trip.Costs {
		c.ID = ""
		c.NominalRealisasi = 0
		c.RealisasiBiaya = 0
		c.RealisasiDiisi = false
	}
	if err := validateTripMembers(trip.Members); err != nil {
		return nil, err
	}
	if len(trip.Members) == 0 {
		// Tanpa daftar pelaksana, pengaju sendiri yang berangkat; rekap per pelaksana tetap terisi.
		trip.Members = []*model.TravelMember{{UserID: userID, PeranTugas: "KETUA_ROMBONGAN"}}
	}
	u.setReportDeadline(trip)
	return u.repo.Create(trip)
}

func (u *tripUsecase) UpdateTrip(id string, trip *model.TravelOrder) (*model.TravelOrder, error) {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if !existing.Editable() {
		return nil, errors.New("pengajuan hanya dapat diedit saat status Draf, Diajukan, atau Perlu Revisi")
	}
	if strings.TrimSpace(trip.Tujuan) == "" {
		return nil, errors.New("tujuan perjalanan dinas wajib diisi")
	}
	if strings.TrimSpace(trip.Keperluan) == "" && strings.TrimSpace(trip.MaksudKegiatan) != "" {
		trip.Keperluan = trip.MaksudKegiatan
	}
	if strings.TrimSpace(trip.Keperluan) == "" {
		return nil, errors.New("keperluan dinas wajib diisi")
	}
	if err := validateTripMembers(trip.Members); err != nil {
		return nil, err
	}
	if err := validateTripDates(trip, existing.Status == model.TripStatusDiajukan); err != nil {
		return nil, err
	}
	if existing.Status == model.TripStatusDiajukan {
		sumberDana := trip.SumberDana
		if sumberDana == "" {
			sumberDana = existing.SumberDana
		}
		budgetID := trip.RkaBudgetItemID
		if trip.SumberDana == "" && budgetID == "" {
			budgetID = existing.RkaBudgetItemID
		}
		if (sumberDana == "RKA_PRODI" || sumberDana == "RKAT_PRODI" || sumberDana == "RKA") && budgetID == "" {
			return nil, errors.New("pos anggaran RKA wajib dipilih")
		}
		costs := trip.Costs
		if costs == nil {
			costs = existing.Costs
		}
		if err := u.checkTripBudget(sumberDana, budgetID, costs); err != nil {
			return nil, err
		}
	}
	if trip.Costs != nil {
		if err := validateCosts(trip.Costs, false); err != nil {
			return nil, err
		}
		if existing.Status == model.TripStatusDiajukan {
			if err := requiredTripCosts(trip.Costs, false); err != nil {
				return nil, err
			}
		}
		if err := u.repo.UpdateCosts(id, trip.Costs); err != nil {
			return nil, err
		}
	}
	u.setReportDeadline(trip)
	return u.repo.Update(id, trip)
}

func (u *tripUsecase) DeleteTrip(id string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !existing.Editable() {
		return errors.New("hanya pengajuan perjalanan dinas berstatus Draf, Diajukan, atau Perlu Revisi yang dapat dihapus")
	}
	if strings.TrimSpace(existing.NomorSuratTugas) != "" {
		return errors.New("perjalanan dinas yang sudah memiliki nomor surat tugas tidak dapat dihapus")
	}
	if existing.HasRealization() {
		return errors.New("perjalanan dinas yang sudah memiliki realisasi biaya tidak dapat dihapus")
	}
	return u.repo.Delete(id)
}

func (u *tripUsecase) SubmitTrip(id string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !existing.Draft() {
		return errors.New("pengajuan hanya dapat dikirim dari draf atau usulan yang dikembalikan")
	}
	if (existing.SumberDana == "RKA_PRODI" || existing.SumberDana == "RKAT_PRODI" || existing.SumberDana == "RKA") && existing.RkaBudgetItemID == "" {
		return errors.New("pos anggaran RKA wajib dipilih")
	}
	if err := validateTripDates(existing, true); err != nil {
		return err
	}
	if err := requiredTripCosts(existing.Costs, false); err != nil {
		return err
	}
	if err := u.checkTripBudget(existing.SumberDana, existing.RkaBudgetItemID, existing.Costs); err != nil {
		return err
	}
	return u.repo.UpdateStatus(id, model.TripStatusDiajukan, "", nil)
}

func (u *tripUsecase) DecideTrip(id, approverID string, decision model.TripDecision) error {
	trip, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	// Hanya Kaprodi yang sampai ke sini (dijaga router dan TripHandler.permit). Kaprodi juga
	// memutuskan perjalanannya sendiri karena prodi tidak punya pejabat lain yang menyetujui.
	if trip.Status != model.TripStatusDiajukan {
		return errors.New("keputusan hanya dapat diberikan untuk usulan yang sedang diajukan")
	}
	switch decision.Status {
	case model.TripStatusDisetujuiKaprodi:
	case model.TripStatusDitolak:
		if strings.TrimSpace(decision.Catatan) == "" {
			return errors.New("alasan penolakan wajib diisi")
		}
	case model.TripStatusPerluRevisi:
		if strings.TrimSpace(decision.Catatan) == "" {
			return errors.New("catatan revisi wajib diisi")
		}
	default:
		return errors.New("keputusan tidak valid")
	}
	return u.repo.UpdateStatus(id, decision.Status, approverID, &decision)
}

func (u *tripUsecase) SubmitReport(id string, userID string, ringkasan, fileURL string, totalRealisasi float64) error {
	if totalRealisasi < 0 {
		return errors.New("total realisasi biaya tidak boleh negatif")
	}
	t, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !t.Approved() || !t.Participant(userID) {
		return errors.New("status atau pelaksana laporan tidak valid")
	}
	if back := t.TanggalKembali; len(back) >= 10 && back[:10] > time.Now().Format("2006-01-02") {
		return errors.New("laporan baru dapat dikirim setelah tanggal kembali")
	}
	if err = requiredTripCosts(t.Costs, true); err != nil {
		return err
	}
	report := &model.TravelReport{
		TravelOrderID:  id,
		RingkasanHasil: ringkasan,
		FileLaporanURL: fileURL,
	}
	return u.repo.SubmitReport(report, actualTripCost(t.Costs))
}

func (u *tripUsecase) AddProof(id string, proof *model.TravelProof) error {
	proof.TravelOrderID = id
	return u.repo.AddProof(proof)
}

func (u *tripUsecase) GetRecap() (*model.TripRecap, error) {
	return u.repo.GetRecap()
}

func (u *tripUsecase) UpdateCosts(id string, costs []*model.TravelCost) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !existing.Editable() {
		return errors.New("biaya estimasi hanya dapat diedit saat status Draf, Diajukan, atau Perlu Revisi")
	}
	if err := validateCosts(costs, false); err != nil {
		return err
	}
	return u.repo.UpdateCosts(id, costs)
}

func (u *tripUsecase) UpdateRealizationCosts(id string, costs []*model.TravelCost) error {
	if err := validateCosts(costs, true); err != nil {
		return err
	}
	return u.repo.UpdateRealizationCosts(id, costs)
}

func (u *tripUsecase) ConfirmTrip(id string, actorID string) (*model.TravelOrder, error) {
	// Diperiksa di sini agar alasannya jelas; prosedur database hanya mengembalikan galat umum.
	completeness, err := u.repo.GetCompleteness(id)
	if err != nil {
		return nil, err
	}
	missing := make([]string, 0, 3)
	if completeness["has_report"] != true {
		missing = append(missing, "laporan hasil")
	}
	if completeness["has_photo"] != true {
		missing = append(missing, "foto kegiatan")
	}
	if completeness["costs_complete"] != true {
		missing = append(missing, "bukti atau realisasi biaya")
	}
	if completeness["status"] == model.TripStatusDilaporkan && len(missing) > 0 {
		return nil, errors.New("belum dapat dikonfirmasi, masih kurang: " + strings.Join(missing, ", "))
	}
	return u.repo.ConfirmTrip(id, actorID, u.rkaRepo)
}

func (u *tripUsecase) GetCompleteness(id string) (map[string]interface{}, error) {
	return u.repo.GetCompleteness(id)
}

func (u *tripUsecase) GetFlags() ([]map[string]interface{}, error) {
	return u.repo.GetFlags()
}

// validateTripDates memeriksa urutan tanggal; draf boleh disimpan sebelum tanggalnya lengkap.
func validateTripDates(trip *model.TravelOrder, required bool) error {
	parse := func(value string) (time.Time, bool, error) {
		value = strings.TrimSpace(value)
		if value == "" {
			return time.Time{}, false, nil
		}
		if len(value) > 10 {
			value = value[:10]
		}
		date, err := time.Parse("2006-01-02", value)
		return date, err == nil, err
	}
	departure, hasDeparture, err := parse(trip.TanggalBerangkat)
	if err != nil {
		return errors.New("format tanggal berangkat tidak valid")
	}
	back, hasReturn, err := parse(trip.TanggalKembali)
	if err != nil {
		return errors.New("format tanggal kembali tidak valid")
	}
	if required && (!hasDeparture || !hasReturn) {
		return errors.New("tanggal berangkat dan tanggal kembali wajib diisi")
	}
	if hasDeparture && hasReturn && back.Before(departure) {
		return errors.New("tanggal kembali tidak boleh sebelum tanggal berangkat")
	}
	return nil
}

// checkTripBudget menolak usulan yang estimasinya melebihi sisa pagu pos RKA.
func (u *tripUsecase) checkTripBudget(sumberDana, budgetID string, costs []*model.TravelCost) error {
	if u.rkaRepo == nil || budgetID == "" {
		return nil
	}
	switch sumberDana {
	case "RKA_PRODI", "RKAT_PRODI", "RKA":
	default:
		return nil
	}
	options, err := u.rkaRepo.TripBudgetOptions()
	if err != nil {
		return err
	}
	var estimate float64
	for _, c := range costs {
		if c != nil {
			estimate += math.Max(c.NominalEstimasi, c.EstimasiBiaya)
		}
	}
	for _, option := range options {
		if option.ID == budgetID {
			if estimate > option.SisaAnggaran+0.005 {
				return fmt.Errorf("estimasi biaya Rp %.0f melebihi sisa pagu pos %s (Rp %.0f)", estimate, option.NamaPos, option.SisaAnggaran)
			}
			return nil
		}
	}
	return errors.New("pos anggaran tidak ditemukan pada RKA yang aktif")
}

func validateTripMembers(members []*model.TravelMember) error {
	seen := make(map[string]bool, len(members))
	for _, m := range members {
		if m == nil || m.UserID == "" || seen[m.UserID] {
			return errors.New("pelaksana kosong atau terdaftar dua kali")
		}
		m.ID = ""
		seen[m.UserID] = true
	}
	return nil
}

func validateCosts(costs []*model.TravelCost, actual bool) error {
	seen := map[string]bool{}
	for _, c := range costs {
		if c == nil {
			return errors.New("komponen biaya kosong")
		}
		switch c.Komponen {
		case "TRANSPORTASI", "AKOMODASI", "UANG_HARIAN", "LAINNYA":
		default:
			return errors.New("komponen biaya tidak valid")
		}
		if c.MissingAmount(actual) {
			return errors.New("nominal komponen wajib diisi, termasuk bila nol")
		}
		if seen[c.Komponen] {
			return errors.New("komponen biaya berulang")
		}
		seen[c.Komponen] = true
		for _, n := range []float64{c.NominalEstimasi, c.EstimasiBiaya, c.NominalRealisasi, c.RealisasiBiaya} {
			if n < 0 || math.IsNaN(n) || math.IsInf(n, 0) || n >= 1e13 {
				return errors.New("nominal di luar batas")
			}
		}
		if actual {
			if c.NominalRealisasi == 0 {
				c.NominalRealisasi = c.RealisasiBiaya
			}
			c.NominalRealisasi = math.Round(c.NominalRealisasi*100) / 100
		} else {
			if c.NominalEstimasi == 0 {
				c.NominalEstimasi = c.EstimasiBiaya
			}
			c.NominalEstimasi = math.Round(c.NominalEstimasi*100) / 100
			c.NominalRealisasi = 0
			c.RealisasiDiisi = false
		}
	}
	return nil
}
func requiredTripCosts(costs []*model.TravelCost, actual bool) error {
	seen := map[string]bool{}
	for _, c := range costs {
		if c == nil || actual && !c.RealisasiDiisi {
			return errors.New("lengkapi realisasi setiap komponen")
		}
		seen[c.Komponen] = true
	}
	for _, k := range []string{"TRANSPORTASI", "AKOMODASI", "UANG_HARIAN"} {
		if !seen[k] {
			return errors.New("komponen wajib belum lengkap")
		}
	}
	return nil
}

func (u *tripUsecase) MarkIncomplete(id, note string) error {
	if strings.TrimSpace(note) == "" {
		return errors.New("jelaskan bukti yang belum lengkap")
	}
	return u.repo.MarkIncomplete(id, note)
}

func actualTripCost(costs []*model.TravelCost) float64 {
	var cents int64
	for _, cost := range costs {
		cents += int64(math.Round(cost.NominalRealisasi * 100))
	}
	return float64(cents) / 100
}

func (u *tripUsecase) BudgetOptions() ([]model.TripBudgetOption, error) {
	return u.rkaRepo.TripBudgetOptions()
}
