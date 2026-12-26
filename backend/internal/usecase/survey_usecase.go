package usecase

import (
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type SurveyUsecase interface {
	GetSurveys() ([]*model.PartnerSurvey, error)
	GetSurveyByID(id string) (*model.PartnerSurvey, error)
	CreateSurvey(survey *model.PartnerSurvey) (*model.PartnerSurvey, error)
	UpdateSurvey(id string, survey *model.PartnerSurvey) (*model.PartnerSurvey, error)
	DeleteSurvey(id string) error
	CreateInvitation(inv *model.PartnerInvitation) (*model.PartnerInvitation, error)
	GetInvitations(surveyID string) ([]*model.PartnerInvitation, error)
	GetPublicSurvey(token string) (*model.PartnerSurvey, *model.PartnerInvitation, error)
	SubmitPublicResponse(sub *model.PartnerResponseSubmission) error
	SubmitManualResponse(userID string, sub *model.PartnerResponseSubmission) error
	GetRecap(surveyID string) (*model.SurveyRecap, error)
	GetSatisfaction(role model.Role) (model.SatisfactionScore, error)

	ActivateTemplate(id string) error
	DuplicateTemplate(id string, createdBy string) (*model.PartnerSurvey, error)
	ArchiveTemplate(id string) error
	SendInvitation(id string) error
	RemindInvitation(id string) error
	ResendInvitation(id string) error
	CancelInvitation(id string) error
	CheckInvitationScope(id string, role model.Role) error
	CheckSurveyScope(id string, role model.Role) error
	CheckProgramScope(program model.PartnerProgramType, role model.Role) error
	CheckResponseScope(id string, role model.Role) error
	SurveyProgram(id string) (model.PartnerProgramType, error)
	GetPlacements(program, academicPeriodID string) ([]*model.StudentPlacement, error)
	VoidResponse(id string, voidedBy, alasan string) error
	GetResponses(surveyID string) ([]*model.PartnerResponseSubmission, error)
}

type surveyUsecase struct {
	repo     repository.SurveyRepository
	settings repository.SettingReader
}

// NewSurveyUsecase menerima pengaturan sistem untuk masa berlaku tautan; tanpa itu dipakai nilai bawaan.
func NewSurveyUsecase(repo repository.SurveyRepository, settings ...repository.SettingReader) SurveyUsecase {
	u := &surveyUsecase{repo: repo}
	if len(settings) > 0 {
		u.settings = settings[0]
	}
	return u
}

// invitationDeadline adalah batas berlaku tautan yang dibuat atau dikirim ulang sekarang.
func (u *surveyUsecase) invitationDeadline() time.Time {
	return time.Now().AddDate(0, 0, repository.SettingDays(u.settings, model.SettingSurveyExpiryDays))
}

// GetSatisfaction menggabungkan skor seluruh respons pada program yang boleh dilihat peran ini.
func (u *surveyUsecase) GetSatisfaction(role model.Role) (model.SatisfactionScore, error) {
	programs, err := u.repo.SatisfactionByProgram()
	if err != nil {
		return model.SatisfactionScore{}, err
	}
	var total model.SatisfactionScore
	for program, s := range programs {
		if u.CheckProgramScope(model.PartnerProgramType(program), role) != nil {
			continue
		}
		total.Skor += s.Skor * float64(s.Responden)
		total.Responden += s.Responden
	}
	if total.Responden > 0 {
		total.Skor /= float64(total.Responden)
	}
	return total, nil
}

func (u *surveyUsecase) GetSurveys() ([]*model.PartnerSurvey, error) {
	return u.repo.FindSurveys()
}

func (u *surveyUsecase) GetSurveyByID(id string) (*model.PartnerSurvey, error) {
	return u.repo.FindSurveyByID(id)
}

func (u *surveyUsecase) CreateSurvey(survey *model.PartnerSurvey) (*model.PartnerSurvey, error) {
	if strings.TrimSpace(survey.Judul) == "" {
		return nil, errors.New("judul survei wajib diisi")
	}
	if survey.Program == "" {
		survey.Program = model.ProgramKerjaPraktik
	}
	// Instrumen yang dibuat sebagai draf baru dipakai setelah diaktifkan.
	survey.IsActive = survey.Status != surveyDraft
	if err := prepareQuestions(survey, nil); err != nil {
		return nil, err
	}
	return u.repo.CreateSurvey(survey)
}

const (
	surveyDraft    = "DRAF"
	surveyArchived = "DIARSIPKAN"
)

// prepareQuestions memeriksa susunan aspek dan memberi ID pada butir baru. Butir yang sudah
// tersimpan mempertahankan ID-nya; ID asing dianggap butir baru.
func prepareQuestions(survey *model.PartnerSurvey, existing []*model.SurveyQuestion) error {
	if survey.SkalaMaks < 0 || survey.SkalaMaks > 5 || survey.SkalaMaks == 1 {
		return errors.New("skala penilaian harus antara 1–2 sampai 1–5")
	}
	known := map[string]bool{}
	for _, q := range existing {
		known[q.ID] = true
	}
	for i, q := range survey.Questions {
		if q == nil || strings.TrimSpace(q.Aspek) == "" {
			return errors.New("nama aspek penilaian wajib diisi")
		}
		if q.Bobot < 0 || q.Bobot > 100 {
			return fmt.Errorf("bobot aspek %q harus antara 0 dan 100", q.Aspek)
		}
		if q.ID == "" || !known[q.ID] {
			q.ID = uuid.NewString()
		}
		if survey.ID != "" {
			q.SurveyID = survey.ID
		}
		if q.Urutan == 0 {
			q.Urutan = i + 1
		}
		if q.SkalaMin == 0 {
			q.SkalaMin = 1
		}
		if q.SkalaMax == 0 {
			q.SkalaMax = survey.SkalaMaks
			if q.SkalaMax == 0 {
				q.SkalaMax = 5
			}
		}
	}
	return nil
}

// UpdateSurvey hanya mengubah isi instrumen. Pengaktifan dan pengarsipan lewat aksi tersendiri,
// dan instrumen yang sudah punya respons dikunci supaya nilainya tetap dapat dibandingkan.
func (u *surveyUsecase) UpdateSurvey(id string, survey *model.PartnerSurvey) (*model.PartnerSurvey, error) {
	existing, err := u.repo.FindSurveyByID(id)
	if err != nil {
		return nil, err
	}
	if existing.Status == surveyArchived || existing.Status == "ARSIP" {
		return nil, errors.New("instrumen yang diarsipkan tidak dapat diubah")
	}
	responses, err := u.repo.FindResponses(id)
	if err != nil {
		return nil, err
	}
	if len(responses) > 0 {
		return nil, errors.New("instrumen sudah memiliki respons mitra; duplikasi sebagai draf baru untuk mengubahnya")
	}
	survey.ID = id
	survey.IsActive = existing.IsActive
	survey.Status = existing.Status
	if strings.TrimSpace(survey.Judul) == "" {
		survey.Judul = existing.Judul
	}
	if survey.Program == "" {
		survey.Program = existing.Program
	}
	if strings.TrimSpace(survey.TahunAkademik) == "" {
		survey.TahunAkademik = existing.TahunAkademik
	}
	if survey.SkalaMaks == 0 {
		survey.SkalaMaks = existing.SkalaMaks
	}
	if err := prepareQuestions(survey, existing.Questions); err != nil {
		return nil, err
	}
	return u.repo.UpdateSurvey(id, survey)
}

// DeleteSurvey hanya untuk draf yang belum dipakai: penghapusan ikut membuang undangan dan respons.
func (u *surveyUsecase) DeleteSurvey(id string) error {
	survey, err := u.repo.FindSurveyByID(id)
	if err != nil {
		return err
	}
	responses, err := u.repo.FindResponses(id)
	if err != nil {
		return err
	}
	if len(responses) > 0 {
		return errors.New("instrumen sudah memiliki respons mitra; arsipkan instrumen ini sebagai gantinya")
	}
	if survey.IsActive || survey.Status != "" && survey.Status != surveyDraft {
		return errors.New("hanya instrumen draf yang dapat dihapus; arsipkan instrumen yang sudah aktif")
	}
	invitations, err := u.GetInvitations(id)
	if err != nil {
		return err
	}
	if len(invitations) > 0 {
		return errors.New("instrumen sudah memiliki undangan mitra dan tidak dapat dihapus")
	}
	return u.repo.DeleteSurvey(id)
}

func (u *surveyUsecase) CreateInvitation(inv *model.PartnerInvitation) (*model.PartnerInvitation, error) {
	if inv.SurveyID == "" {
		return nil, errors.New("survey_id wajib diisi")
	}
	if inv.PartnerID == "" {
		return nil, errors.New("partner_id (mitra penempatan) wajib diisi")
	}
	inv.EmailTujuan = strings.TrimSpace(inv.EmailTujuan)
	if inv.EmailTujuan == "" {
		// Tautan bisa dibagikan lewat WhatsApp, jadi email hanya wajib bila salurannya email.
		if inv.DikirimVia == "" || inv.DikirimVia == "EMAIL" {
			return nil, errors.New("email pembimbing mitra wajib diisi bila undangan dikirim lewat email")
		}
	} else if addr, err := mail.ParseAddress(inv.EmailTujuan); err != nil || addr.Address != inv.EmailTujuan {
		return nil, errors.New("format email pembimbing mitra tidak valid")
	}
	survey, err := u.repo.FindSurveyByID(inv.SurveyID)
	if err != nil {
		return nil, err
	}
	if !surveyUsable(survey) {
		return nil, errors.New("instrumen belum aktif atau sudah diarsipkan; aktifkan instrumen sebelum membuat undangan")
	}
	inv.NamaMahasiswa = strings.TrimSpace(inv.NamaMahasiswa)
	inv.NIM = strings.TrimSpace(inv.NIM)
	if len(inv.NIM) > 30 {
		return nil, errors.New("NIM mahasiswa maksimal 30 karakter")
	}
	inv.Program = string(survey.Program)
	if strings.TrimSpace(inv.Periode) == "" {
		inv.Periode = survey.TahunAkademik
	}
	// Undangan baru dianggap terkirim setelah koordinator membagikan tautannya.
	inv.Status, inv.IsCompleted = invitationCreated, false
	deadline := u.invitationDeadline()
	inv.ExpiredAt = &deadline
	return u.repo.CreateInvitation(inv)
}

func (u *surveyUsecase) GetInvitations(surveyID string) ([]*model.PartnerInvitation, error) {
	list, err := u.repo.FindInvitations()
	if err != nil {
		return nil, err
	}
	// Program undangan mengikuti instrumennya; tabel undangan tidak menyimpannya sendiri.
	programs := map[string]string{}
	for i, inv := range list {
		if inv.Program != "" {
			continue
		}
		if len(programs) == 0 {
			surveys, err := u.repo.FindSurveys()
			if err != nil {
				return nil, err
			}
			for _, s := range surveys {
				programs[s.ID] = string(s.Program)
			}
		}
		row := *inv
		row.Program = programs[inv.SurveyID]
		list[i] = &row
	}
	if surveyID == "" {
		return list, nil
	}
	var filtered []*model.PartnerInvitation
	for _, inv := range list {
		if inv.SurveyID == surveyID {
			filtered = append(filtered, inv)
		}
	}
	return filtered, nil
}

func (u *surveyUsecase) GetPublicSurvey(token string) (*model.PartnerSurvey, *model.PartnerInvitation, error) {
	inv, err := u.repo.FindInvitationByToken(token)
	if err != nil {
		return nil, nil, err
	}
	if inv.Status == invitationCancelled || !inv.IsCompleted && invitationLapsed(inv) {
		return nil, nil, errors.New("tautan survei sudah dibatalkan atau kedaluwarsa")
	}
	survey, err := u.repo.FindSurveyByID(inv.SurveyID)
	if err != nil {
		return nil, nil, err
	}
	return survey, inv, nil
}

func surveyUsable(s *model.PartnerSurvey) bool {
	return s.IsActive && s.Status != surveyDraft && s.Status != surveyArchived && s.Status != "ARSIP"
}

// validateAnswers memastikan setiap aspek dinilai tepat satu kali dan nilainya sesuai skala instrumen.
func validateAnswers(survey *model.PartnerSurvey, answers []*model.PartnerResponseAnswer) error {
	if len(survey.Questions) == 0 {
		return errors.New("instrumen belum memiliki aspek penilaian")
	}
	byID := make(map[string]*model.SurveyQuestion, len(survey.Questions))
	anyActive := false
	for _, q := range survey.Questions {
		byID[q.ID] = q
		anyActive = anyActive || q.IsActive
	}
	seen := map[string]bool{}
	for _, a := range answers {
		if a == nil {
			return errors.New("jawaban kuesioner kosong")
		}
		q := byID[a.QuestionID]
		if q == nil {
			return errors.New("jawaban merujuk aspek yang tidak ada pada instrumen ini")
		}
		if seen[a.QuestionID] {
			return fmt.Errorf("aspek %q dinilai lebih dari satu kali", q.Aspek)
		}
		seen[a.QuestionID] = true
		lowest, highest := q.SkalaMin, q.SkalaMax
		if lowest < 1 {
			lowest = 1
		}
		if highest < 1 {
			highest = survey.SkalaMaks
		}
		if highest < 1 {
			highest = 5
		}
		if a.Nilai < lowest || a.Nilai > highest {
			return fmt.Errorf("nilai aspek %q harus antara %d dan %d", q.Aspek, lowest, highest)
		}
		a.Aspek = q.Aspek
	}
	for _, q := range survey.Questions {
		if (q.IsActive || !anyActive) && !seen[q.ID] {
			return fmt.Errorf("aspek %q belum dinilai", q.Aspek)
		}
	}
	return nil
}

// linkToInvitation menyalin data mitra, program, periode, dan mahasiswa dari undangan supaya
// respons tidak bergantung pada data yang dikirim pengisi.
func linkToInvitation(sub *model.PartnerResponseSubmission, inv *model.PartnerInvitation, survey *model.PartnerSurvey) {
	sub.InvitationID = inv.ID
	sub.SurveyID = inv.SurveyID
	sub.PartnerID = inv.PartnerID
	sub.PlacementID = inv.PlacementID
	if inv.NamaMitra != "" {
		sub.NamaMitra = inv.NamaMitra
	}
	if inv.NamaMahasiswa != "" {
		sub.NamaMahasiswa = inv.NamaMahasiswa
	}
	sub.Program = string(survey.Program)
	if inv.Periode != "" {
		sub.Periode = inv.Periode
	} else if sub.Periode == "" {
		sub.Periode = survey.TahunAkademik
	}
}

func (u *surveyUsecase) SubmitPublicResponse(sub *model.PartnerResponseSubmission) error {
	if sub.InvitationToken == "" {
		return errors.New("token undangan wajib disertakan")
	}
	survey, inv, err := u.GetPublicSurvey(sub.InvitationToken)
	if err != nil {
		return err
	}
	if inv.IsCompleted || inv.Status == invitationFilled {
		return errors.New("survei ini sudah pernah diisi sebelumnya")
	}
	if strings.TrimSpace(sub.NamaPengisi) == "" {
		return errors.New("nama pengisi wajib diisi")
	}
	if err := validateAnswers(survey, sub.Answers); err != nil {
		return err
	}
	linkToInvitation(sub, inv, survey)
	sub.ID, sub.Status, sub.Sumber, sub.DiinputOleh = "", "", "TAUTAN_MITRA", ""
	sub.SkorRataRata = model.WeightedScore(survey.Questions, sub.Answers)
	return u.repo.SubmitResponse(sub)
}

func (u *surveyUsecase) SubmitManualResponse(userID string, sub *model.PartnerResponseSubmission) error {
	if sub.SurveyID == "" {
		return errors.New("survey_id wajib disertakan")
	}
	survey, err := u.repo.FindSurveyByID(sub.SurveyID)
	if err != nil {
		return err
	}
	if strings.TrimSpace(sub.NamaPengisi) == "" {
		return errors.New("nama penilai mitra wajib diisi")
	}
	if strings.TrimSpace(sub.AlasanInputManual) == "" {
		return errors.New("alasan input manual wajib diisi")
	}
	if err := validateAnswers(survey, sub.Answers); err != nil {
		return err
	}
	if sub.InvitationID != "" {
		inv, err := u.openInvitation(sub.InvitationID)
		if err != nil {
			return err
		}
		if inv.SurveyID != sub.SurveyID {
			return errors.New("instrumen tidak sesuai dengan undangan mitra")
		}
		linkToInvitation(sub, inv, survey)
	} else if sub.PartnerID == "" {
		return errors.New("mitra yang dinilai wajib dipilih")
	}
	sub.ID, sub.Status = "", ""
	sub.DiinputOleh = userID
	sub.Sumber = "INPUT_KOORDINATOR"
	sub.SkorRataRata = model.WeightedScore(survey.Questions, sub.Answers)
	return u.repo.SubmitManualResponse(sub)
}

func (u *surveyUsecase) GetRecap(surveyID string) (*model.SurveyRecap, error) {
	return u.repo.GetRecap(surveyID)
}

func (u *surveyUsecase) ActivateTemplate(id string) error {
	survey, err := u.repo.FindSurveyByID(id)
	if err != nil {
		return err
	}
	if len(survey.Questions) == 0 {
		return errors.New("tambahkan minimal satu aspek penilaian sebelum mengaktifkan instrumen")
	}
	return u.repo.ActivateTemplate(id)
}

func (u *surveyUsecase) DuplicateTemplate(id string, createdBy string) (*model.PartnerSurvey, error) {
	return u.repo.DuplicateTemplate(id, createdBy)
}

// ArchiveTemplate hanya berlaku untuk instrumen aktif; draf dihapus, bukan diarsipkan.
func (u *surveyUsecase) ArchiveTemplate(id string) error {
	survey, err := u.repo.FindSurveyByID(id)
	if err != nil {
		return err
	}
	if !surveyUsable(survey) {
		return errors.New("hanya instrumen aktif yang dapat diarsipkan")
	}
	return u.repo.ArchiveTemplate(id)
}

// Status undangan mengikuti siklus DIBUAT → TERKIRIM → DIISI, dengan cabang KEDALUWARSA dan DIBATALKAN.
const (
	invitationCreated   = "DIBUAT"
	invitationSent      = "TERKIRIM"
	invitationFilled    = "DIISI"
	invitationExpired   = "KEDALUWARSA"
	invitationCancelled = "DIBATALKAN"
)

func (u *surveyUsecase) openInvitation(id string) (*model.PartnerInvitation, error) {
	inv, err := u.repo.FindInvitationByID(id)
	if err != nil {
		return nil, err
	}
	if inv.IsCompleted || inv.Status == invitationFilled {
		return nil, errors.New("undangan sudah diisi mitra dan tidak dapat diubah lagi")
	}
	if inv.Status == invitationCancelled {
		return nil, errors.New("undangan sudah dibatalkan")
	}
	return inv, nil
}

func invitationLapsed(inv *model.PartnerInvitation) bool {
	return inv.Status == invitationExpired || (inv.ExpiredAt != nil && time.Now().After(*inv.ExpiredAt))
}

func (u *surveyUsecase) SendInvitation(id string) error {
	inv, err := u.openInvitation(id)
	if err != nil {
		return err
	}
	if inv.Status != "" && inv.Status != invitationCreated && inv.Status != invitationSent {
		return errors.New("undangan hanya dapat dikirim saat berstatus Dibuat")
	}
	if inv.Status == invitationSent && invitationLapsed(inv) {
		return errors.New("tautan undangan sudah kedaluwarsa; gunakan Kirim Ulang")
	}
	if inv.Status != invitationSent {
		// Masa berlaku dihitung sejak tautan dikirim, bukan sejak undangan disiapkan.
		if err := u.repo.ExtendInvitation(id, u.invitationDeadline()); err != nil {
			return err
		}
	}
	return u.repo.UpdateInvitationStatus(id, invitationSent)
}

func (u *surveyUsecase) RemindInvitation(id string) error {
	inv, err := u.openInvitation(id)
	if err != nil {
		return err
	}
	if inv.Status != invitationSent {
		return errors.New("pengingat hanya dapat dikirim untuk undangan yang sudah terkirim")
	}
	if invitationLapsed(inv) {
		return errors.New("tautan undangan sudah kedaluwarsa; gunakan Kirim Ulang")
	}
	// Sistem belum mengirim email; koordinator membagikan tautannya sendiri. Status tetap TERKIRIM
	// sampai diisi atau kedaluwarsa.
	return nil
}

func (u *surveyUsecase) ResendInvitation(id string) error {
	inv, err := u.openInvitation(id)
	if err != nil {
		return err
	}
	if inv.Status != invitationSent && inv.Status != invitationExpired {
		return errors.New("kirim ulang hanya untuk undangan yang sudah terkirim atau kedaluwarsa")
	}
	if invitationLapsed(inv) {
		if err := u.repo.ExtendInvitation(id, u.invitationDeadline()); err != nil {
			return err
		}
	}
	return u.repo.UpdateInvitationStatus(id, invitationSent)
}

func (u *surveyUsecase) CancelInvitation(id string) error {
	if _, err := u.openInvitation(id); err != nil {
		return err
	}
	return u.repo.UpdateInvitationStatus(id, invitationCancelled)
}

// programsForCoordinator memetakan peran koordinator per program ke kode program yang dipegangnya.
// Koordinator gabungan (KP/PSI/PDLK) dan Kaprodi tidak dibatasi.
func programsForCoordinator(role model.Role) []model.PartnerProgramType {
	switch role {
	case model.RoleKoordKP:
		return []model.PartnerProgramType{model.ProgramKP, model.ProgramKerjaPraktik}
	case model.RoleKoordPSI:
		return []model.PartnerProgramType{model.ProgramPSI, model.ProgramProyekSistemInformasi}
	case model.RoleKoordPDLK:
		return []model.PartnerProgramType{model.ProgramPDLK, model.ProgramPembelajaranLuarKampus}
	}
	return nil
}

func (u *surveyUsecase) CheckInvitationScope(id string, role model.Role) error {
	allowed := programsForCoordinator(role)
	if allowed == nil {
		return nil
	}
	inv, err := u.repo.FindInvitationByID(id)
	if err != nil {
		return err
	}
	return u.CheckSurveyScope(inv.SurveyID, role)
}

func (u *surveyUsecase) SurveyProgram(id string) (model.PartnerProgramType, error) {
	survey, err := u.repo.FindSurveyByID(id)
	if err != nil {
		return "", err
	}
	return survey.Program, nil
}

func (u *surveyUsecase) CheckSurveyScope(id string, role model.Role) error {
	if programsForCoordinator(role) == nil {
		return nil
	}
	program, err := u.SurveyProgram(id)
	if err != nil {
		return err
	}
	return u.CheckProgramScope(program, role)
}

func (u *surveyUsecase) CheckResponseScope(id string, role model.Role) error {
	if programsForCoordinator(role) == nil {
		return nil
	}
	responses, err := u.repo.FindResponses("")
	if err != nil {
		return err
	}
	for _, r := range responses {
		if r.ID == id {
			return u.CheckSurveyScope(r.SurveyID, role)
		}
	}
	return errors.New("respons survei tidak ditemukan")
}

// CheckProgramScope menolak koordinator per program yang membuka data program lain.
func (u *surveyUsecase) CheckProgramScope(program model.PartnerProgramType, role model.Role) error {
	allowed := programsForCoordinator(role)
	if allowed == nil {
		return nil
	}
	if program == "" {
		program = model.ProgramKerjaPraktik
	}
	for _, p := range allowed {
		if program == p {
			return nil
		}
	}
	return ErrInvitationOutOfScope
}

// ErrInvitationOutOfScope menandai instrumen, undangan, atau respons milik program koordinator lain.
var ErrInvitationOutOfScope = errors.New("data ini milik program koordinator lain")

func (u *surveyUsecase) GetPlacements(program, academicPeriodID string) ([]*model.StudentPlacement, error) {
	return u.repo.FindPlacements(program, academicPeriodID)
}

func (u *surveyUsecase) VoidResponse(id string, voidedBy, alasan string) error {
	if strings.TrimSpace(alasan) == "" {
		return errors.New("alasan pembatalan (void) respons survei wajib diisi")
	}
	return u.repo.VoidResponse(id, voidedBy, alasan)
}

func (u *surveyUsecase) GetResponses(surveyID string) ([]*model.PartnerResponseSubmission, error) {
	return u.repo.FindResponses(surveyID)
}
