package usecase

import (
	"errors"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type HimpunanUsecase interface {
	GetProkers(periode, status string) ([]*model.HimpunanProker, error)
	CreateProker(p *model.HimpunanProker) (*model.HimpunanProker, error)
	GetProposals(prokerID, status string) ([]*model.HimpunanProposal, error)
	CreateProposal(p *model.HimpunanProposal) (*model.HimpunanProposal, error)
	VerifyProposalByKaprodi(id string, req *model.VerifyHimpunanRequest) (*model.HimpunanProposal, error)
	GetLpjs(prokerID, status string) ([]*model.HimpunanLpj, error)
	CreateLpj(l *model.HimpunanLpj) (*model.HimpunanLpj, error)
	VerifyLpjByKaprodi(id string, req *model.VerifyHimpunanRequest) (*model.HimpunanLpj, error)
	GetDeviationAnalysis() ([]*model.HimpunanDeviationReport, error)
	ReviseProposal(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanProposal, error)
	ReviseLpj(id string, req *model.ReviseHimpunanRequest) (*model.HimpunanLpj, error)
}

type himpunanUsecase struct {
	repo repository.HimpunanRepository
}

func NewHimpunanUsecase(repo repository.HimpunanRepository) HimpunanUsecase {
	return &himpunanUsecase{repo: repo}
}

func (u *himpunanUsecase) GetProkers(periode, status string) ([]*model.HimpunanProker, error) {
	return u.repo.FindAllProkers(periode, status)
}

func (u *himpunanUsecase) CreateProker(p *model.HimpunanProker) (*model.HimpunanProker, error) {
	if strings.TrimSpace(p.NamaKegiatan) == "" || strings.TrimSpace(p.Tujuan) == "" {
		return nil, errors.New("nama kegiatan dan tujuan proker wajib diisi")
	}
	// Proker baru selalu mulai dari TERDAFTAR; tahap berikutnya mengikuti proposal & LPJ.
	p.Status = "TERDAFTAR"
	return u.repo.CreateProker(p)
}

func (u *himpunanUsecase) GetProposals(prokerID, status string) ([]*model.HimpunanProposal, error) {
	return u.repo.FindAllProposals(prokerID, status)
}

func (u *himpunanUsecase) CreateProposal(p *model.HimpunanProposal) (*model.HimpunanProposal, error) {
	if strings.TrimSpace(p.ProkerID) == "" || strings.TrimSpace(p.NomorSurat) == "" {
		return nil, errors.New("proker_id dan nomor surat proposal wajib diisi")
	}
	if err := u.ensureProposalAllowed(p.ProkerID); err != nil {
		return nil, err
	}
	if !hasFile(p.BerkasProposalURL) {
		return nil, errors.New("unggah berkas naskah proposal sebelum mengajukan")
	}
	if err := checkEvidence(p.BerkasProposalURL, "naskah proposal"); err != nil {
		return nil, err
	}
	created, err := u.repo.CreateProposal(p)
	if err != nil {
		return nil, err
	}
	if err := u.syncProkerStatus(p.ProkerID, "PROPOSAL_DIAJUKAN"); err != nil {
		return nil, err
	}
	return created, nil
}

func (u *himpunanUsecase) VerifyProposalByKaprodi(id string, req *model.VerifyHimpunanRequest) (*model.HimpunanProposal, error) {
	act := strings.ToUpper(strings.TrimSpace(req.Action))
	if act != "APPROVE" && act != "REVISE" && act != "REJECT" {
		return nil, errors.New("aksi verifikasi harus APPROVE, REVISE, atau REJECT")
	}
	if (act == "REVISE" || act == "REJECT") && strings.TrimSpace(req.Catatan) == "" {
		return nil, errors.New("catatan Kaprodi wajib diisi saat meminta revisi atau menolak")
	}
	existing, err := u.repo.FindProposalByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		err = ensureAwaitingDecision(false, "", "proposal")
	} else {
		err = ensureAwaitingDecision(true, existing.Status, "proposal")
	}
	if err != nil {
		return nil, err
	}
	updated, err := u.repo.VerifyProposalByKaprodi(id, act, req.Catatan, req.KaprodiNama)
	if err != nil {
		return nil, err
	}
	if err := u.syncProkerStatus(existing.ProkerID, proposalDecisionProkerStatus[act]); err != nil {
		return nil, err
	}
	return updated, nil
}

func (u *himpunanUsecase) GetLpjs(prokerID, status string) ([]*model.HimpunanLpj, error) {
	return u.repo.FindAllLpjs(prokerID, status)
}

func (u *himpunanUsecase) CreateLpj(l *model.HimpunanLpj) (*model.HimpunanLpj, error) {
	if strings.TrimSpace(l.ProposalID) == "" {
		return nil, errors.New("proposal_id wajib diisi")
	}
	if err := u.ensureLpjAllowed(l); err != nil {
		return nil, err
	}
	if err := applyLpjDeadline(l); err != nil {
		return nil, err
	}
	if !hasFile(l.BerkasLpjURL) {
		return nil, errors.New("unggah berkas LPJ sebelum mengajukan")
	}
	if err := checkEvidence(l.BerkasLpjURL, "LPJ"); err != nil {
		return nil, err
	}
	created, err := u.repo.CreateLpj(l)
	if err != nil {
		return nil, err
	}
	if err := u.syncProkerStatus(l.ProkerID, "LPJ_DIAJUKAN"); err != nil {
		return nil, err
	}
	return created, nil
}

func (u *himpunanUsecase) VerifyLpjByKaprodi(id string, req *model.VerifyHimpunanRequest) (*model.HimpunanLpj, error) {
	act := strings.ToUpper(strings.TrimSpace(req.Action))
	if act != "APPROVE" && act != "REVISE" && act != "REJECT" {
		return nil, errors.New("aksi verifikasi harus APPROVE, REVISE, atau REJECT")
	}
	if (act == "REVISE" || act == "REJECT") && strings.TrimSpace(req.Catatan) == "" {
		return nil, errors.New("catatan Kaprodi wajib diisi saat meminta revisi atau menolak LPJ")
	}
	existing, err := u.repo.FindLpjByID(id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		err = ensureAwaitingDecision(false, "", "LPJ")
	} else {
		err = ensureAwaitingDecision(true, existing.Status, "LPJ")
	}
	if err != nil {
		return nil, err
	}
	updated, err := u.repo.VerifyLpjByKaprodi(id, act, req.Catatan, req.KaprodiNama)
	if err != nil {
		return nil, err
	}
	if err := u.syncProkerStatus(existing.ProkerID, lpjDecisionProkerStatus[act]); err != nil {
		return nil, err
	}
	return updated, nil
}

func (u *himpunanUsecase) GetDeviationAnalysis() ([]*model.HimpunanDeviationReport, error) {
	return u.repo.GetDeviationAnalysis()
}
