package usecase

import (
	"errors"
	"strings"
	"time"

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

	ActivateTemplate(id string) error
	DuplicateTemplate(id string, createdBy string) (*model.PartnerSurvey, error)
	ArchiveTemplate(id string) error
	SendInvitation(id string) error
	RemindInvitation(id string) error
	ResendInvitation(id string) error
	CancelInvitation(id string) error
	CheckInvitationScope(id string, role model.Role) error
	GetPlacements(program, academicPeriodID string) ([]*model.StudentPlacement, error)
	VoidResponse(id string, voidedBy, alasan string) error
	GetResponses(surveyID string) ([]*model.PartnerResponseSubmission, error)
}

type surveyUsecase struct {
	repo repository.SurveyRepository
}

func NewSurveyUsecase(repo repository.SurveyRepository) SurveyUsecase {
	return &surveyUsecase{repo: repo}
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
	survey.IsActive = true
	return u.repo.CreateSurvey(survey)
}

func (u *surveyUsecase) UpdateSurvey(id string, survey *model.PartnerSurvey) (*model.PartnerSurvey, error) {
	return u.repo.UpdateSurvey(id, survey)
}

func (u *surveyUsecase) DeleteSurvey(id string) error {
	return u.repo.DeleteSurvey(id)
}

func (u *surveyUsecase) CreateInvitation(inv *model.PartnerInvitation) (*model.PartnerInvitation, error) {
	if inv.SurveyID == "" || inv.EmailTujuan == "" {
		return nil, errors.New("survey_id dan email_tujuan wajib diisi")
	}
	if inv.PartnerID == "" {
		return nil, errors.New("partner_id (mitra penempatan) wajib diisi")
	}
	return u.repo.CreateInvitation(inv)
}

func (u *surveyUsecase) GetInvitations(surveyID string) ([]*model.PartnerInvitation, error) {
	list, err := u.repo.FindInvitations()
	if err != nil {
		return nil, err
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
	survey, err := u.repo.FindSurveyByID(inv.SurveyID)
	if err != nil {
		return nil, nil, err
	}
	return survey, inv, nil
}

func (u *surveyUsecase) SubmitPublicResponse(sub *model.PartnerResponseSubmission) error {
	if sub.InvitationToken == "" {
		return errors.New("token undangan wajib disertakan")
	}
	return u.repo.SubmitResponse(sub)
}

func (u *surveyUsecase) SubmitManualResponse(userID string, sub *model.PartnerResponseSubmission) error {
	if sub.SurveyID == "" {
		return errors.New("survey_id wajib disertakan")
	}
	sub.DiinputOleh = userID
	sub.Sumber = "INPUT_KOORDINATOR"
	return u.repo.SubmitManualResponse(sub)
}

func (u *surveyUsecase) GetRecap(surveyID string) (*model.SurveyRecap, error) {
	return u.repo.GetRecap(surveyID)
}

func (u *surveyUsecase) ActivateTemplate(id string) error {
	return u.repo.ActivateTemplate(id)
}

func (u *surveyUsecase) DuplicateTemplate(id string, createdBy string) (*model.PartnerSurvey, error) {
	return u.repo.DuplicateTemplate(id, createdBy)
}

func (u *surveyUsecase) ArchiveTemplate(id string) error {
	return u.repo.ArchiveTemplate(id)
}

// Status undangan mengikuti siklus DIBUAT → TERKIRIM → DIISI, dengan cabang KEDALUWARSA dan DIBATALKAN.
const (
	invitationCreated   = "DIBUAT"
	invitationSent      = "TERKIRIM"
	invitationFilled    = "DIISI"
	invitationExpired   = "KEDALUWARSA"
	invitationCancelled = "DIBATALKAN"
	invitationValidity  = 30 * 24 * time.Hour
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
	if invitationLapsed(inv) {
		return errors.New("tautan undangan sudah kedaluwarsa; gunakan Kirim Ulang")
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
	// Pengingat tidak mengubah status: undangan tetap TERKIRIM sampai diisi atau kedaluwarsa.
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
		if err := u.repo.ExtendInvitation(id, time.Now().Add(invitationValidity)); err != nil {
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
	survey, err := u.repo.FindSurveyByID(inv.SurveyID)
	if err != nil {
		return err
	}
	for _, p := range allowed {
		if survey.Program == p {
			return nil
		}
	}
	return ErrInvitationOutOfScope
}

// ErrInvitationOutOfScope menandai undangan milik program koordinator lain.
var ErrInvitationOutOfScope = errors.New("undangan ini milik program koordinator lain")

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
