package usecase

import (
	"errors"
	"fmt"
	"math"
	"strings"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type PublicationUsecase interface {
	GetPublications(status, tipe string, tahun, page, limit int, viewer ...string) ([]*model.Publication, int, error)
	GetPublicationByID(id string) (*model.Publication, error)
	CreatePublication(userID string, pub *model.Publication) (*model.Publication, error)
	UpdatePublication(id string, pub *model.Publication) (*model.Publication, error)
	UpdatePublicationStatus(id string, userID string, status model.PublicationStatus, catatan string, bukti string) (*model.Publication, error)
	DeletePublication(id string) error
	SubmitPublication(id string) error
	AddStageLog(id string, userID string, log *model.PublicationStageLog) error
	VerifyPublication(id string, status model.PublicationStatus, reviewerID, catatan string) error
	AddReview(id string, reviewerID, catatan, rekomendasi string) error
	AssignReviewer(id string, assignedBy string, review *model.PublicationReview) error
	GetReviews(reviewerID string) ([]*model.PublicationReview, error)
	GetRecap() (*model.PublicationRecap, error)

	UpdateAuthors(id string, authors []*model.PublicationAuthor) error
	GetVerificationQueue(verifierID string) ([]*model.Publication, error)
	AssignVerifier(id string, verifierID string, kaprodi ...bool) error
	VerifyStage(stageID string, verifierID string, status string, catatan string) error
	CompleteReview(reviewID string, rekomendasi string, catatan string) error
}

type publicationUsecase struct {
	repo repository.PublicationRepository
}

func NewPublicationUsecase(repo repository.PublicationRepository) PublicationUsecase {
	return &publicationUsecase{repo: repo}
}

func isPublisher(pub *model.Publication, userID string) bool {
	if userID == "" || pub == nil {
		return false
	}
	if pub.CreatedBy == userID {
		return true
	}
	for _, a := range pub.Authors {
		if a.UserID != "" && a.UserID == userID {
			return true
		}
	}
	return false
}

func (u *publicationUsecase) GetPublications(status, tipe string, tahun, page, limit int, viewer ...string) ([]*model.Publication, int, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	offset := (page - 1) * limit
	return u.repo.FindAll(status, tipe, tahun, limit, offset, viewer...)
}

func (u *publicationUsecase) GetPublicationByID(id string) (*model.Publication, error) {
	return u.repo.FindByID(id)
}

func hasMahasiswaAuthorOrUploader(pub *model.Publication) bool {
	if pub == nil {
		return false
	}
	if strings.EqualFold(pub.TipePencatat, "MAHASISWA") || pub.VerifikatorID != "" {
		return true
	}
	for _, a := range pub.Authors {
		if strings.EqualFold(a.TipePenulis, "MAHASISWA") {
			return true
		}
	}
	return false
}

func (u *publicationUsecase) CreatePublication(userID string, pub *model.Publication) (*model.Publication, error) {
	if strings.TrimSpace(pub.Judul) == "" {
		return nil, errors.New("judul publikasi wajib diisi")
	}
	pub.CreatedBy = userID
	for _, a := range pub.Authors {
		if a == nil {
			return nil, errors.New("data penulis wajib diisi")
		}
		a.ID = ""
	}
	if pub.VerifikatorID != "" && (pub.VerifikatorID == userID || !pub.Supervisor(pub.VerifikatorID)) {
		return nil, errors.New("verifikator bukan dosen pendamping")
	}

	needsVerif := hasMahasiswaAuthorOrUploader(pub)
	if needsVerif {
		if (pub.Status == model.PubStatusDiajukan || pub.Status == model.PubStatusMenungguVerifikasi) && pub.VerifikatorID == "" {
			return nil, errors.New("publikasi yang dicatat oleh atau melibatkan mahasiswa wajib memiliki dosen verifikator")
		}
		if pub.Status == model.PubStatusDiajukan {
			pub.Status = model.PubStatusMenungguVerifikasi
		}
		if pub.StatusVerifikasi == "" {
			pub.StatusVerifikasi = "MENUNGGU"
		}
	} else {
		// Jika murni dosen, verifikator tidak dibutuhkan
		if pub.StatusVerifikasi == "" {
			pub.StatusVerifikasi = "TIDAK_PERLU"
		}
		if pub.Status == model.PubStatusMenungguVerifikasi {
			pub.Status = model.PubStatusDiajukan
		}
	}

	if pub.Status == "" {
		pub.Status = model.PubStatusDraf
	}
	return u.repo.Create(pub)
}

func (u *publicationUsecase) UpdatePublication(id string, pub *model.Publication) (*model.Publication, error) {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if !existing.Editable() {
		return nil, errors.New("publikasi tidak dapat diedit karena status sudah final atau sudah terverifikasi")
	}
	if strings.TrimSpace(pub.Judul) == "" {
		return nil, errors.New("judul publikasi wajib diisi")
	}
	if pub.Tipe == "" && pub.Jenis != "" {
		pub.Tipe = model.PublicationType(pub.Jenis)
	}
	if pub.Tipe == "" {
		pub.Tipe = existing.Tipe
	}
	if pub.NamaJurnalKonferensi == "" && pub.NamaTarget != "" {
		pub.NamaJurnalKonferensi = pub.NamaTarget
	}
	if pub.TahunTerbit == 0 && pub.Tahun > 0 {
		pub.TahunTerbit = pub.Tahun
	}
	if pub.TahunTerbit == 0 {
		pub.TahunTerbit = existing.TahunTerbit
	}
	return u.repo.Update(id, pub)
}

func (u *publicationUsecase) UpdatePublicationStatus(id string, userID string, status model.PublicationStatus, catatan string, bukti string) (*model.Publication, error) {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if !isPublisher(existing, userID) {
		return nil, errors.New("hanya pihak yang mempublikasikan karya yang dapat memperbarui status publikasi")
	}
	if !model.IsValidPublicationStageStatus(status) {
		return nil, errors.New("status tahapan publikasi tidak valid")
	}
	if err := u.repo.UpdateStatus(id, status); err != nil {
		return nil, err
	}
	err = u.repo.AddStageLog(&model.PublicationStageLog{
		PublicationID:    id,
		Tahap:            status,
		TautanBukti:      bukti,
		Catatan:          catatan,
		DicatatOleh:      userID,
		StatusVerifikasi: existing.StatusVerifikasi,
	})
	if err != nil {
		return nil, err
	}
	return u.repo.FindByID(id)
}

func (u *publicationUsecase) DeletePublication(id string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !existing.Deletable() {
		return errors.New("publikasi hanya dapat dihapus pada status Draf, Diajukan, Revisi, atau Menunggu Verifikasi selama belum terverifikasi dan belum terbit")
	}
	return u.repo.Delete(id)
}

func (u *publicationUsecase) SubmitPublication(id string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	switch existing.Status {
	case model.PubStatusDraft, model.PubStatusDraf, model.PubStatusReviewInternal, model.PubStatusRevisi, model.PubStatusDitolak:
		// Status valid untuk diajukan
	default:
		return errors.New("hanya publikasi berstatus DRAF, REVIEW_INTERNAL, REVISI, atau DITOLAK yang dapat diajukan")
	}

	// Publikasi yang dicatat mahasiswa atau melibatkan mahasiswa membutuhkan verifikator
	if hasMahasiswaAuthorOrUploader(existing) {
		if existing.VerifikatorID == "" {
			return errors.New("publikasi yang dicatat oleh atau melibatkan mahasiswa wajib memiliki dosen verifikator")
		}
		return u.repo.UpdateStatus(id, model.PubStatusMenungguVerifikasi)
	}

	// Jika murni dosen, langsung berstatus DIAJUKAN tanpa antrean verifikasi mahasiswa
	return u.repo.UpdateStatus(id, model.PubStatusDiajukan)
}

func (u *publicationUsecase) AddStageLog(id string, userID string, log *model.PublicationStageLog) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !isPublisher(existing, userID) {
		return errors.New("hanya pihak yang mempublikasikan karya yang dapat memperbarui tahapan publikasi")
	}
	if log.Tahap != "" && !model.IsValidPublicationStageStatus(log.Tahap) {
		return errors.New("tahap publikasi tidak valid")
	}
	log.PublicationID = id
	log.DicatatOleh = userID
	log.ID = ""
	log.StatusVerifikasi = "TIDAK_PERLU"
	if existing.StatusVerifikasi == "MENUNGGU" {
		log.StatusVerifikasi = "MENUNGGU"
	}
	return u.repo.AddStageLog(log)
}

func (u *publicationUsecase) VerifyPublication(id string, status model.PublicationStatus, reviewerID, catatan string) error {
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return errors.New("status verifikasi harus TERVERIFIKASI atau DITOLAK")
	}
	if status == model.PubStatusDitolak && strings.TrimSpace(catatan) == "" {
		return errors.New("catatan penolakan verifikasi wajib diisi")
	}
	p, err := u.repo.FindByID(id)
	if err != nil || p.CreatedBy == reviewerID || p.VerifikatorID != reviewerID {
		return errors.New("verifikator tidak ditugaskan")
	}
	return u.repo.VerifyPublicationRecord(id, reviewerID, string(status), catatan)
}

func (u *publicationUsecase) AssignReviewer(id string, assignedBy string, review *model.PublicationReview) error {
	pub, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if strings.TrimSpace(review.ReviewerID) == "" {
		return errors.New("reviewer_id wajib diisi")
	}
	if pub.CreatedBy != "" && pub.CreatedBy == review.ReviewerID {
		return errors.New("dosen reviewer internal tidak boleh merupakan penulis atau pembuat naskah ini")
	}
	for _, a := range pub.Authors {
		if a.UserID != "" && a.UserID == review.ReviewerID {
			return errors.New("dosen reviewer internal tidak boleh merupakan salah satu penulis naskah ini")
		}
	}
	review.PublicationID = id
	review.DitetapkanOleh = assignedBy
	if review.Status == "" {
		if strings.TrimSpace(review.Catatan) == "" {
			review.Status = "DITUGASKAN"
		} else {
			review.Status = "SELESAI_REVIEW"
		}
	}
	return u.repo.AddReview(review)
}

func (u *publicationUsecase) AddReview(id string, reviewerID, catatan, rekomendasi string) error {
	reviews, err := u.repo.GetReviews(reviewerID)
	if err != nil {
		return err
	}
	for _, review := range reviews {
		if review.PublicationID == id && review.ReviewerID == reviewerID && review.Status == "DITUGASKAN" {
			return u.CompleteReview(review.ID, rekomendasi, catatan)
		}
	}
	return errors.New("review aktif tidak ditemukan")

}

func (u *publicationUsecase) GetReviews(reviewerID string) ([]*model.PublicationReview, error) {
	return u.repo.GetReviews(reviewerID)
}

func (u *publicationUsecase) UpdateAuthors(id string, authors []*model.PublicationAuthor) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !existing.Editable() {
		return errors.New("daftar penulis tidak dapat diubah karena publikasi sudah final atau sudah terverifikasi")
	}
	if len(authors) == 0 {
		return errors.New("daftar penulis publikasi tidak boleh kosong")
	}

	var totalPercentage float64
	for i, a := range authors {
		if a == nil {
			return errors.New("data penulis wajib diisi")
		}
		a.ID = ""
		if a.Urutan == 0 {
			a.Urutan = i + 1
		}
		if a.PersentaseKontribusi <= 0 {
			return fmt.Errorf("persentase kontribusi penulis ke-%d (%s) harus lebih dari 0%%", a.Urutan, a.NamaPenulis)
		}
		totalPercentage += a.PersentaseKontribusi
	}

	// Validasi total harus 100% (dengan toleransi pembulatan desimal 0.01)
	if math.Abs(totalPercentage-100.0) > 0.01 {
		return fmt.Errorf("total kontribusi persentase seluruh penulis harus tepat 100%% (saat ini: %.2f%%)", totalPercentage)
	}

	return u.repo.UpdateAuthors(id, authors)
}

func (u *publicationUsecase) GetVerificationQueue(verifierID string) ([]*model.Publication, error) {
	return u.repo.GetVerificationQueue(verifierID)
}

func (u *publicationUsecase) AssignVerifier(id string, verifierID string, kaprodi ...bool) error {
	pub, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}

	if pub.CreatedBy == verifierID || (!(len(kaprodi) > 0 && kaprodi[0]) && !pub.Supervisor(verifierID)) {
		return errors.New("pilih dosen pembimbing atau penulis pendamping")
	}
	return u.repo.AssignVerifier(id, verifierID)
}

func (u *publicationUsecase) VerifyStage(stageID string, verifierID string, status string, catatan string) error {
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return errors.New("status verifikasi tahap harus TERVERIFIKASI atau DITOLAK")
	}
	return u.repo.VerifyStage(stageID, verifierID, status, catatan)
}

func (u *publicationUsecase) CompleteReview(reviewID string, rekomendasi string, catatan string) error {
	if rekomendasi == "" {
		return errors.New("rekomendasi review internal (LAYAK_DIAJUKAN / PERLU_PERBAIKAN) wajib dipilih")
	}
	return u.repo.CompleteReview(reviewID, rekomendasi, catatan)
}

func (u *publicationUsecase) GetRecap() (*model.PublicationRecap, error) {
	return u.repo.GetRecap()
}
