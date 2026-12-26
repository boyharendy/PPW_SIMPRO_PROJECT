package usecase

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"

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
	SubmitPublication(id, userID, bukti string) error
	ForwardToKinerja(id string) error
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
	refs repository.ReferenceRepository
}

// NewPublicationUsecase menerima referensi dosen agar reviewer dan verifikator
// yang ditetapkan benar-benar dosen terdaftar.
func NewPublicationUsecase(repo repository.PublicationRepository, refs ...repository.ReferenceRepository) PublicationUsecase {
	u := &publicationUsecase{repo: repo}
	if len(refs) > 0 {
		u.refs = refs[0]
	}
	return u
}

// publicationTransitions mengikuti urutan Draf → Review Internal → Diajukan →
// Dalam Review → Revisi → Diterima → Terbit, atau Ditolak.
var publicationTransitions = map[model.PublicationStatus][]model.PublicationStatus{
	model.PubStatusDraft:              {model.PubStatusReviewInternal, model.PubStatusDiajukan},
	model.PubStatusDraf:               {model.PubStatusReviewInternal, model.PubStatusDiajukan},
	model.PubStatusReviewInternal:     {model.PubStatusDiajukan},
	model.PubStatusMenungguVerifikasi: {model.PubStatusDalamReview, model.PubStatusDitolak},
	model.PubStatusDiajukan:           {model.PubStatusDalamReview, model.PubStatusDitolak},
	model.PubStatusDalamReview:        {model.PubStatusRevisi, model.PubStatusDiterima, model.PubStatusDitolak},
	model.PubStatusRevisi:             {model.PubStatusDiajukan, model.PubStatusDalamReview, model.PubStatusDiterima, model.PubStatusDitolak},
	model.PubStatusDiterima:           {model.PubStatusTerbit},
}

// publicationEvidence adalah bukti yang wajib dilampirkan saat memasuki suatu tahap.
var publicationEvidence = map[model.PublicationStatus]struct{ jenis, label string }{
	model.PubStatusDiajukan: {"BUKTI_SUBMIT", "bukti submit"},
	model.PubStatusDiterima: {"LOA", "Letter of Acceptance (LoA)"},
	model.PubStatusTerbit:   {"DOI_URL", "DOI atau URL publikasi"},
}

var doiPattern = regexp.MustCompile(`^10\.\d{4,9}/\S+$`)

func isWebLink(value string) bool {
	lower := strings.ToLower(value)
	return strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "http://")
}

func canMoveStage(from, to model.PublicationStatus) bool {
	for _, next := range publicationTransitions[from] {
		if next == to {
			return true
		}
	}
	return false
}

func validatePublicationYear(year int) error {
	if year < 1950 || year > time.Now().Year()+5 {
		return errors.New("tahun publikasi tidak valid")
	}
	return nil
}

func (u *publicationUsecase) checkLecturer(id string) error {
	if u.refs == nil {
		return nil
	}
	lecturers, err := u.refs.Lecturers()
	if err != nil {
		return err
	}
	for _, l := range lecturers {
		if l.ID == id {
			return nil
		}
	}
	return errors.New("dosen yang dipilih tidak terdaftar pada data dosen")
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

var errInvalidPubType = errors.New("jenis publikasi tidak dikenal; pilih Jurnal, Prosiding, Buku, atau HKI")

func (u *publicationUsecase) CreatePublication(userID string, pub *model.Publication) (*model.Publication, error) {
	if strings.TrimSpace(pub.Judul) == "" {
		return nil, errors.New("judul publikasi wajib diisi")
	}
	if pub.TahunTerbit == 0 {
		pub.TahunTerbit = pub.Tahun
	}
	if err := validatePublicationYear(pub.TahunTerbit); err != nil {
		return nil, err
	}
	if pub.Tipe == "" {
		pub.Tipe = model.PublicationType(pub.Jenis)
	}
	if !pub.Tipe.Valid() {
		return nil, errInvalidPubType
	}
	pub.CreatedBy = userID
	if u.refs != nil && len(pub.Authors) == 0 {
		return nil, errors.New("publikasi wajib memiliki minimal satu penulis")
	}
	for _, a := range pub.Authors {
		if a == nil || strings.TrimSpace(a.NamaPenulis) == "" {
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
	if !pub.Tipe.Valid() {
		return nil, errInvalidPubType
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
	if err := validatePublicationYear(pub.TahunTerbit); err != nil {
		return nil, err
	}
	return u.repo.Update(id, pub)
}

func (u *publicationUsecase) UpdatePublicationStatus(id string, userID string, status model.PublicationStatus, catatan string, bukti string) (*model.Publication, error) {
	if err := u.AddStageLog(id, userID, &model.PublicationStageLog{Tahap: status, Catatan: catatan, TautanBukti: bukti}); err != nil {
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

func (u *publicationUsecase) SubmitPublication(id, userID, bukti string) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	verified := existing.StatusVerifikasi == "TERVERIFIKASI"
	if err := u.AddStageLog(id, userID, &model.PublicationStageLog{Tahap: model.PubStatusDiajukan, TautanBukti: bukti}); err != nil {
		return err
	}
	// Publikasi yang melibatkan mahasiswa masuk antrean dosen verifikator lebih dulu.
	if !verified && hasMahasiswaAuthorOrUploader(existing) {
		return u.repo.UpdateStatus(id, model.PubStatusMenungguVerifikasi)
	}
	return nil
}

// ForwardToKinerja menandai publikasi dosen yang sudah diterima/terbit sebagai data kinerja dosen.
func (u *publicationUsecase) ForwardToKinerja(id string) error {
	pub, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if pub.IsForwardedToKinerja {
		return nil
	}
	hasLecturer := false
	for _, a := range pub.Authors {
		if a != nil && strings.EqualFold(a.TipePenulis, "DOSEN") {
			hasLecturer = true
		}
	}
	if !hasLecturer {
		return errors.New("hanya publikasi yang memiliki penulis dosen yang dapat diteruskan ke data kinerja dosen")
	}
	if pub.StatusVerifikasi == "MENUNGGU" || pub.StatusVerifikasi == "DITOLAK" {
		return errors.New("publikasi belum terverifikasi")
	}
	if pub.Status != model.PubStatusDiterima && pub.Status != model.PubStatusTerbit && pub.Status != model.PubStatusTerverifikasi {
		return errors.New("hanya publikasi berstatus Diterima atau Terbit yang dapat diteruskan ke data kinerja dosen")
	}
	return u.repo.ForwardToKinerja(id)
}

func (u *publicationUsecase) AddStageLog(id string, userID string, log *model.PublicationStageLog) error {
	existing, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}
	if !isPublisher(existing, userID) {
		return errors.New("hanya pihak yang mempublikasikan karya yang dapat memperbarui status publikasi")
	}
	if !model.IsValidPublicationStageStatus(log.Tahap) {
		return errors.New("status tahapan publikasi tidak valid")
	}
	if !canMoveStage(existing.Status, log.Tahap) {
		return fmt.Errorf("status publikasi tidak dapat diubah dari %s ke %s", stageLabel(existing.Status), stageLabel(log.Tahap))
	}
	if err := checkStageDate(existing, log); err != nil {
		return err
	}
	if err := checkStageEvidence(existing, log); err != nil {
		return err
	}

	needsVerifier := hasMahasiswaAuthorOrUploader(existing)
	if log.Tahap == model.PubStatusDiajukan {
		for _, r := range existing.Reviews {
			if r != nil && r.Status == "DITUGASKAN" {
				return errors.New("review internal belum selesai; tunggu catatan reviewer sebelum mengajukan naskah")
			}
		}
		if needsVerifier && existing.VerifikatorID == "" {
			return errors.New("publikasi yang dicatat oleh atau melibatkan mahasiswa wajib memiliki dosen verifikator")
		}
		// Pengajuan ulang setelah ditolak verifikator membuka kembali verifikasi.
		if needsVerifier && existing.StatusVerifikasi == "DITOLAK" {
			if err := u.repo.UpdateStatus(id, model.PubStatusMenungguVerifikasi); err != nil {
				return err
			}
			existing.StatusVerifikasi = "MENUNGGU"
		}
	}
	if log.Tahap == model.PubStatusTerbit && existing.DOI == "" && existing.URLPublikasi == "" {
		// Bukti terbit sekaligus menjadi tautan resmi karya.
		if isWebLink(log.TautanBukti) {
			existing.URLPublikasi = log.TautanBukti
		} else {
			existing.DOI = log.TautanBukti
			existing.URLPublikasi = "https://doi.org/" + log.TautanBukti
		}
		if _, err := u.repo.Update(id, existing); err != nil {
			return err
		}
	}

	if err := u.repo.UpdateStatus(id, log.Tahap); err != nil {
		return err
	}
	log.PublicationID = id
	log.DicatatOleh = userID
	log.ID = ""
	log.StatusVerifikasi = "TIDAK_PERLU"
	// Tahap sesudah karya terverifikasi tidak ikut diklaim sudah diperiksa verifikator.
	if needsVerifier && existing.StatusVerifikasi != "TERVERIFIKASI" {
		log.StatusVerifikasi = existing.StatusVerifikasi
	}
	return u.repo.AddStageLog(log)
}

func stageLabel(s model.PublicationStatus) string {
	return strings.ToLower(strings.ReplaceAll(string(s), "_", " "))
}

func checkStageDate(pub *model.Publication, log *model.PublicationStageLog) error {
	const layout = "2006-01-02"
	today := time.Now().Format(layout)
	if log.TanggalTahap == "" {
		log.TanggalTahap = today
	}
	if _, err := time.Parse(layout, log.TanggalTahap); err != nil {
		return errors.New("tanggal tahap tidak valid")
	}
	if log.TanggalTahap > today {
		return errors.New("tanggal tahap tidak boleh melewati hari ini")
	}
	for _, prev := range pub.StageLogs {
		if prev != nil && len(prev.TanggalTahap) >= len(layout) && log.TanggalTahap < prev.TanggalTahap[:len(layout)] {
			return errors.New("tanggal tahap tidak boleh mendahului tahap sebelumnya")
		}
	}
	return nil
}

func checkStageEvidence(pub *model.Publication, log *model.PublicationStageLog) error {
	log.TautanBukti = strings.TrimSpace(log.TautanBukti)
	required, ok := publicationEvidence[log.Tahap]
	if !ok {
		return nil
	}
	if log.Tahap == model.PubStatusTerbit && log.TautanBukti == "" {
		log.TautanBukti = strings.TrimSpace(pub.DOI)
		if log.TautanBukti == "" {
			log.TautanBukti = strings.TrimSpace(pub.URLPublikasi)
		}
	}
	if log.TautanBukti == "" {
		return fmt.Errorf("%s wajib dilampirkan untuk tahap %s", required.label, stageLabel(log.Tahap))
	}
	if log.Tahap == model.PubStatusTerbit && !isWebLink(log.TautanBukti) && !doiPattern.MatchString(log.TautanBukti) {
		return errors.New("bukti terbit harus berupa DOI (10.xxxx/...) atau tautan http(s)")
	}
	log.JenisBukti = required.jenis
	return nil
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
	if !p.Submitted() {
		return errors.New("publikasi masih berupa draf dan belum diajukan untuk verifikasi")
	}
	if p.StatusVerifikasi != "MENUNGGU" {
		return errors.New("publikasi ini tidak sedang menunggu verifikasi")
	}
	if err := u.repo.VerifyPublicationRecord(id, reviewerID, string(status), catatan); err != nil {
		return err
	}
	// Penolakan mengembalikan karya ke tahap revisi agar dapat diperbaiki dan diajukan ulang.
	if status == model.PubStatusDitolak {
		return u.repo.UpdateStatus(id, model.PubStatusRevisi)
	}
	return nil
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
	if pub.Submitted() && pub.Status != model.PubStatusRevisi {
		return errors.New("reviewer internal hanya dapat ditetapkan sebelum naskah diajukan")
	}
	for _, r := range pub.Reviews {
		if r != nil && r.ReviewerID == review.ReviewerID && r.Status == "DITUGASKAN" {
			return errors.New("dosen ini sudah ditugaskan sebagai reviewer dan belum menyelesaikan reviewnya")
		}
	}
	if err := u.checkLecturer(review.ReviewerID); err != nil {
		return err
	}
	if review.TenggatReview != "" {
		if _, err := time.Parse("2006-01-02", review.TenggatReview); err != nil {
			return errors.New("tenggat review tidak valid")
		}
		if review.TenggatReview < time.Now().Format("2006-01-02") {
			return errors.New("tenggat review tidak boleh sudah lewat")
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
	rows, err := u.repo.GetVerificationQueue(verifierID)
	if err != nil {
		return nil, err
	}
	// Draf belum diajukan sehingga belum menjadi tugas verifikator.
	queue := make([]*model.Publication, 0, len(rows))
	for _, p := range rows {
		if p.Submitted() {
			queue = append(queue, p)
		}
	}
	return queue, nil
}

func (u *publicationUsecase) AssignVerifier(id string, verifierID string, kaprodi ...bool) error {
	pub, err := u.repo.FindByID(id)
	if err != nil {
		return err
	}

	if pub.CreatedBy == verifierID || (!(len(kaprodi) > 0 && kaprodi[0]) && !pub.Supervisor(verifierID)) {
		return errors.New("pilih dosen pembimbing atau penulis pendamping")
	}
	if err := u.checkLecturer(verifierID); err != nil {
		return err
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
	if strings.TrimSpace(catatan) == "" {
		return errors.New("catatan review internal wajib diisi")
	}
	if rekomendasi != "LAYAK_DIAJUKAN" && rekomendasi != "PERLU_PERBAIKAN" {
		return errors.New("rekomendasi review internal (LAYAK_DIAJUKAN / PERLU_PERBAIKAN) wajib dipilih")
	}
	return u.repo.CompleteReview(reviewID, rekomendasi, catatan)
}

func (u *publicationUsecase) GetRecap() (*model.PublicationRecap, error) {
	return u.repo.GetRecap()
}
