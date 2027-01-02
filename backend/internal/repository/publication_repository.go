package repository

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/parallel"
)

type PublicationRepository interface {
	FindAll(status string, tipe string, tahun int, limit, offset int, viewer ...string) ([]*model.Publication, int, error)
	FindByID(id string) (*model.Publication, error)
	Create(pub *model.Publication) (*model.Publication, error)
	Update(id string, pub *model.Publication) (*model.Publication, error)
	Delete(id string) error
	UpdateStatus(id string, status model.PublicationStatus) error
	AddStageLog(log *model.PublicationStageLog) error
	AddReview(review *model.PublicationReview) error
	GetReviews(reviewerID string) ([]*model.PublicationReview, error)
	UpdateAuthors(id string, authors []*model.PublicationAuthor) error
	GetVerificationQueue(verifierID string) ([]*model.Publication, error)
	AssignVerifier(id string, verifierID string) error
	VerifyPublicationRecord(id string, verifierID string, statusVerifikasi string, catatan string) error
	VerifyStage(stageID string, verifierID string, status string, catatan string) error
	CompleteReview(reviewID string, rekomendasi string, catatan string) error
	ForwardToKinerja(id string) error
	GetRecap() (*model.PublicationRecap, error)
}

// ============================================================
// Supabase Implementation
// ============================================================

type supabasePublicationRepository struct {
	client database.Store
}

func NewSupabasePublicationRepository(client database.Store) PublicationRepository {
	return &supabasePublicationRepository{client: client}
}

func (r *supabasePublicationRepository) FindAll(status string, tipe string, tahun int, limit, offset int, viewer ...string) ([]*model.Publication, int, error) {
	if limit <= 0 {
		limit = 20
	}
	params := map[string]string{
		"order":  "created_at.desc",
		"limit":  fmt.Sprintf("%d", limit),
		"offset": fmt.Sprintf("%d", offset),
	}
	countParams := map[string]string{}

	if status != "" {
		params["status"] = fmt.Sprintf("eq.%s", status)
		countParams["status"] = params["status"]
	}
	if tipe != "" {
		params["tipe"] = fmt.Sprintf("eq.%s", tipe)
		countParams["tipe"] = params["tipe"]
	}
	if tahun > 0 {
		params["tahun_terbit"] = fmt.Sprintf("eq.%d", tahun)
		countParams["tahun_terbit"] = params["tahun_terbit"]
	}
	var visible []string
	if len(viewer) > 0 && viewer[0] != "" {
		var err error
		visible, err = r.visibleIDs(viewer[0])
		if err != nil {
			return nil, 0, err
		}
		if len(visible) == 0 {
			return []*model.Publication{}, 0, nil
		}
		params["id"] = "in.(" + strings.Join(visible, ",") + ")"
		countParams["id"] = params["id"]
	}

	// Bila daftar ID sudah diketahui dan muat dalam satu halaman, baca publikasi, penulis,
	// dan riwayat tahap bersamaan sehingga menghemat 1 roundtrip HTTPS penuh ke Supabase.
	if len(visible) > 0 && offset == 0 && len(visible) <= limit && database.ConcurrentReads(r.client) {
		var (
			publications []*model.Publication
			authors      []*model.PublicationAuthor
			logs         []*model.PublicationStageLog
			total        int
			errP, errA, errL error
		)
		parallel.Run(true,
			func() {
				total, errP = database.SelectWithCount(r.client, "publications", params, countParams, &publications)
			},
			func() {
				authors, errA = loadRelated[model.PublicationAuthor](r.client, "publication_authors", "publication_id", "urutan.asc", visible)
			},
			func() {
				logs, errL = loadRelated[model.PublicationStageLog](r.client, "publication_stage_logs", "publication_id", "created_at.asc", visible)
			},
		)
		if errP != nil {
			return nil, 0, fmt.Errorf("gagal query publications: %w", errP)
		}
		if errA != nil {
			return nil, 0, errA
		}
		if errL != nil {
			return nil, 0, errL
		}
		if total == 0 {
			total = len(publications)
		}
		byID := make(map[string]*model.Publication, len(publications))
		for _, p := range publications {
			byID[p.ID] = p
		}
		for _, a := range authors {
			if p := byID[a.PublicationID]; p != nil {
				p.Authors = append(p.Authors, a)
			}
		}
		for _, l := range logs {
			if p := byID[l.PublicationID]; p != nil {
				p.StageLogs = append(p.StageLogs, l)
			}
		}
		for _, p := range publications {
			fillRecorderType(p)
		}
		return publications, total, nil
	}

	var publications []*model.Publication
	total, err := database.SelectWithCount(r.client, "publications", params, countParams, &publications)
	if err != nil {
		return nil, 0, fmt.Errorf("gagal query publications: %w", err)
	}
	if total == 0 {
		total = len(publications)
	}
	if err := r.attachListDetails(publications); err != nil {
		return nil, 0, err
	}

	return publications, total, nil
}

// visibleIDs mengumpulkan publikasi yang boleh dilihat pengguna: sebagai pencatat,
// verifikator, penulis, atau reviewer (aturan yang sama dengan model.Publication.Visible).
func (r *supabasePublicationRepository) visibleIDs(viewer string) ([]string, error) {
	if !isUUID(viewer) {
		return nil, nil
	}
	var (
		createdBy, verifier []*model.Publication
		authored            []*model.PublicationAuthor
		reviews             []*model.PublicationReview
		err1, err2, err3, err4 error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			err1 = r.client.Select("publications", map[string]string{"select": "id", "created_by": "eq." + viewer}, &createdBy)
		},
		func() {
			err2 = r.client.Select("publications", map[string]string{"select": "id", "verifikator_id": "eq." + viewer}, &verifier)
		},
		func() {
			err3 = r.client.Select("publication_authors", map[string]string{"select": "publication_id", "user_id": "eq." + viewer}, &authored)
		},
		func() {
			err4 = r.client.Select("publication_reviews", map[string]string{"select": "publication_id,status", "reviewer_id": "eq." + viewer}, &reviews)
		},
	)
	for _, err := range []error{err1, err2, err3, err4} {
		if err != nil {
			return nil, fmt.Errorf("gagal query visibilitas publikasi: %w", err)
		}
	}
	seen := map[string]bool{}
	var ids []string
	add := func(id string) {
		if id != "" && !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	for _, p := range createdBy {
		add(p.ID)
	}
	for _, p := range verifier {
		add(p.ID)
	}
	for _, a := range authored {
		add(a.PublicationID)
	}
	for _, rev := range reviews {
		if rev.Status != "DIBATALKAN" {
			add(rev.PublicationID)
		}
	}
	return ids, nil
}

// attachListDetails melengkapi daftar dengan penulis dan riwayat tahap.
func (r *supabasePublicationRepository) attachListDetails(list []*model.Publication) error {
	if len(list) == 0 {
		return nil
	}
	ids := make([]string, len(list))
	byID := make(map[string]*model.Publication, len(list))
	for i, p := range list {
		ids[i] = p.ID
		byID[p.ID] = p
	}
	var (
		authors []*model.PublicationAuthor
		logs    []*model.PublicationStageLog
		errA    error
		errL    error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			authors, errA = loadRelated[model.PublicationAuthor](r.client, "publication_authors", "publication_id", "urutan.asc", ids)
		},
		func() {
			logs, errL = loadRelated[model.PublicationStageLog](r.client, "publication_stage_logs", "publication_id", "created_at.asc", ids)
		},
	)
	if errA != nil {
		return errA
	}
	if errL != nil {
		return errL
	}
	for _, a := range authors {
		if p := byID[a.PublicationID]; p != nil {
			p.Authors = append(p.Authors, a)
		}
	}
	for _, l := range logs {
		if p := byID[l.PublicationID]; p != nil {
			p.StageLogs = append(p.StageLogs, l)
		}
	}
	for _, p := range list {
		fillRecorderType(p)
	}
	return nil
}

// fillRecorderType menentukan apakah publikasi dicatat mahasiswa atau dosen. Tabel tidak
// menyimpannya, jadi diambil dari pencatat di daftar penulis, atau dari penulis pertama.
func fillRecorderType(p *model.Publication) {
	if p.TipePencatat != "" || len(p.Authors) == 0 {
		return
	}
	recorder := p.Authors[0]
	for _, a := range p.Authors {
		if a.UserID != "" && a.UserID == p.CreatedBy {
			recorder = a
			break
		}
	}
	if strings.EqualFold(recorder.TipePenulis, "MAHASISWA") {
		p.TipePencatat = "MAHASISWA"
	} else {
		p.TipePencatat = "DOSEN"
	}
}

func (r *supabasePublicationRepository) FindByID(id string) (*model.Publication, error) {
	var (
		list      []*model.Publication
		authors   []*model.PublicationAuthor
		reviews   []*model.PublicationReview
		stageLogs []*model.PublicationStageLog
		pubErr    error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			pubErr = r.client.Select("publications", map[string]string{
				"id":    fmt.Sprintf("eq.%s", id),
				"limit": "1",
			}, &list)
		},
		func() {
			_ = r.client.Select("publication_authors", map[string]string{
				"publication_id": fmt.Sprintf("eq.%s", id),
				"order":          "urutan.asc",
			}, &authors)
		},
		func() {
			_ = r.client.Select("publication_reviews", map[string]string{
				"publication_id": fmt.Sprintf("eq.%s", id),
				"order":          "reviewed_at.desc",
			}, &reviews)
		},
		func() {
			_ = r.client.Select("publication_stage_logs", map[string]string{
				"publication_id": fmt.Sprintf("eq.%s", id),
				"order":          "created_at.asc",
			}, &stageLogs)
		},
	)
	if pubErr != nil || len(list) == 0 {
		return nil, errors.New("publikasi tidak ditemukan")
	}

	pub := list[0]
	pub.Authors = authors
	fillRecorderType(pub)
	pub.Reviews = reviews
	pub.StageLogs = stageLogs
	return pub, nil
}

func (r *supabasePublicationRepository) Create(pub *model.Publication) (*model.Publication, error) {
	if pub.ID == "" {
		pub.ID = uuid.New().String()
	}
	if pub.Status == "" {
		pub.Status = model.PubStatusDraf
	}
	if pub.NamaJurnalKonferensi == "" && pub.NamaTarget != "" {
		pub.NamaJurnalKonferensi = pub.NamaTarget
	}
	if pub.TahunTerbit == 0 && pub.Tahun > 0 {
		pub.TahunTerbit = pub.Tahun
	}
	if pub.Tipe == "" && pub.Jenis != "" {
		pub.Tipe = model.PublicationType(pub.Jenis)
	}
	if pub.Peringkat == "" {
		pub.Peringkat = "NON_PERINGKAT"
	}
	if pub.StatusVerifikasi == "" {
		if strings.EqualFold(pub.TipePencatat, "MAHASISWA") || pub.VerifikatorID != "" {
			pub.StatusVerifikasi = "MENUNGGU"
		} else {
			pub.StatusVerifikasi = "TIDAK_PERLU"
		}
	}

	payload := map[string]interface{}{
		"id":                     pub.ID,
		"judul":                  pub.Judul,
		"tipe":                   string(pub.Tipe),
		"status":                 string(pub.Status),
		"nama_jurnal_konferensi": pub.NamaJurnalKonferensi,
		"peringkat":              pub.Peringkat,
		"tahun_terbit":           pub.TahunTerbit,
		"doi":                    pub.DOI,
		"url_publikasi":          pub.URLPublikasi,
		"file_naskah_url":        pub.FileNaskahURL,
		"status_verifikasi":      pub.StatusVerifikasi,
		"created_by":             pub.CreatedBy,
	}
	if pub.VerifikatorID != "" {
		payload["verifikator_id"] = pub.VerifikatorID
	}

	var inserted []*model.Publication
	if err := r.client.Insert("publications", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal membuat publikasi: %w", err)
	}

	authorRows := make([]map[string]interface{}, 0, len(pub.Authors))
	for _, a := range pub.Authors {
		if a.ID == "" {
			a.ID = uuid.New().String()
		}
		if a.TipePenulis == "" {
			a.TipePenulis = "DOSEN"
		}
		if a.Peran == "" {
			a.Peran = "PENULIS_UTAMA"
		}
		aPayload := map[string]interface{}{
			"id":                    a.ID,
			"publication_id":        pub.ID,
			"nama_penulis":          a.NamaPenulis,
			"tipe_penulis":          a.TipePenulis,
			"peran":                 a.Peran,
			"afiliasi":              a.Afiliasi,
			"urutan":                a.Urutan,
			"is_corresponding":      a.IsCorresponding,
			"persentase_kontribusi": a.PersentaseKontribusi,
		}
		if a.UserID != "" {
			aPayload["user_id"] = a.UserID
		}
		authorRows = append(authorRows, aPayload)
	}

	stageRows := make([]map[string]interface{}, 0, len(pub.StageLogs))
	for _, log := range pub.StageLogs {
		if log.ID == "" {
			log.ID = uuid.New().String()
		}
		log.PublicationID = pub.ID
		if log.TanggalTahap == "" {
			log.TanggalTahap = time.Now().Format("2006-01-02")
		}
		sPayload := map[string]interface{}{
			"id":                log.ID,
			"publication_id":    log.PublicationID,
			"tahap":             string(log.Tahap),
			"tanggal_tahap":     log.TanggalTahap,
			"jenis_bukti":       log.JenisBukti,
			"tautan_bukti":      log.TautanBukti,
			"nama_berkas_bukti": log.NamaBerkasBukti,
			"catatan":           log.Catatan,
		}
		if log.DicatatOleh != "" {
			sPayload["dicatat_oleh"] = log.DicatatOleh
		}
		if log.StatusVerifikasi != "" {
			sPayload["status_verifikasi"] = log.StatusVerifikasi
		}
		stageRows = append(stageRows, sPayload)
	}

	var authorErr error
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			if len(authorRows) > 0 {
				authorErr = insertBatch(r.client, "publication_authors", authorRows)
			}
		},
		func() {
			if len(stageRows) > 0 {
				_ = insertBatch(r.client, "publication_stage_logs", stageRows)
			}
		},
	)
	if authorErr != nil {
		return nil, authorErr
	}

	pub.CreatedAt = time.Now()
	pub.UpdatedAt = time.Now()
	return pub, nil
}

func (r *supabasePublicationRepository) Update(id string, pub *model.Publication) (*model.Publication, error) {
	if pub.Tipe == "" && pub.Jenis != "" {
		pub.Tipe = model.PublicationType(pub.Jenis)
	}
	if pub.NamaJurnalKonferensi == "" && pub.NamaTarget != "" {
		pub.NamaJurnalKonferensi = pub.NamaTarget
	}
	if pub.TahunTerbit == 0 && pub.Tahun > 0 {
		pub.TahunTerbit = pub.Tahun
	}
	payload := map[string]interface{}{
		"judul":                  pub.Judul,
		"tipe":                   string(pub.Tipe),
		"nama_jurnal_konferensi": pub.NamaJurnalKonferensi,
		"tahun_terbit":           pub.TahunTerbit,
		"doi":                    pub.DOI,
		"url_publikasi":          pub.URLPublikasi,
	}
	if pub.Peringkat != "" {
		payload["peringkat"] = pub.Peringkat
	}
	if pub.Status != "" {
		payload["status"] = string(pub.Status)
	}
	if err := r.client.Update("publications", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil); err != nil {
		return nil, err
	}
	updated, err := r.FindByID(id)
	if err != nil {
		pub.ID = id
		return pub, nil
	}
	return updated, nil
}

func (r *supabasePublicationRepository) Delete(id string) error {
	return r.client.Delete("publications", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	})
}

func (r *supabasePublicationRepository) UpdateStatus(id string, status model.PublicationStatus) error {
	payload := map[string]interface{}{
		"status": string(status),
	}
	if status == model.PubStatusMenungguVerifikasi {
		payload["status_verifikasi"] = "MENUNGGU"
	} else if status == model.PubStatusDitolak {
		// Ditolak penerbit bukan berarti verifikasi dosen gugur; karya terverifikasi tetap masuk rekap.
		if pub, err := r.FindByID(id); err != nil {
			return err
		} else if pub.StatusVerifikasi != "TERVERIFIKASI" {
			payload["status_verifikasi"] = "DITOLAK"
		}
	} else if status == model.PubStatusTerverifikasi {
		now := time.Now()
		payload["status_verifikasi"] = "TERVERIFIKASI"
		payload["diverifikasi_at"] = now
		payload["is_forwarded_to_kinerja"] = true
		payload["forwarded_to_kinerja_at"] = now
	}
	return r.client.Update("publications", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabasePublicationRepository) AddStageLog(log *model.PublicationStageLog) error {
	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	if log.TanggalTahap == "" {
		log.TanggalTahap = time.Now().Format("2006-01-02")
	}
	payload := map[string]interface{}{
		"id":                log.ID,
		"publication_id":    log.PublicationID,
		"tahap":             string(log.Tahap),
		"tanggal_tahap":     log.TanggalTahap,
		"jenis_bukti":       log.JenisBukti,
		"tautan_bukti":      log.TautanBukti,
		"nama_berkas_bukti": log.NamaBerkasBukti,
		"catatan":           log.Catatan,
	}
	if log.DicatatOleh != "" {
		payload["dicatat_oleh"] = log.DicatatOleh
	}
	if log.StatusVerifikasi != "" {
		payload["status_verifikasi"] = log.StatusVerifikasi
	}
	return r.client.Insert("publication_stage_logs", payload, nil)
}

func (r *supabasePublicationRepository) AddReview(review *model.PublicationReview) error {
	if review.ID == "" {
		review.ID = uuid.New().String()
	}
	if review.Status == "" {
		if strings.TrimSpace(review.Catatan) == "" {
			review.Status = "DITUGASKAN"
		} else {
			review.Status = "SELESAI_REVIEW"
		}
	}
	payload := map[string]interface{}{
		"id":             review.ID,
		"publication_id": review.PublicationID,
		"reviewer_id":    review.ReviewerID,
		"catatan":        review.Catatan,
		"rekomendasi":    review.Rekomendasi,
		"status":         review.Status,
	}
	if review.DitetapkanOleh != "" {
		payload["ditetapkan_oleh"] = review.DitetapkanOleh
	}
	if review.TenggatReview != "" {
		payload["tenggat_review"] = review.TenggatReview
	}
	if err := r.client.Insert("publication_reviews", payload, nil); err != nil {
		return err
	}
	if pub, err := r.FindByID(review.PublicationID); err == nil {
		if pub.Status == model.PubStatusDraf || pub.Status == model.PubStatusDraft {
			_ = r.UpdateStatus(review.PublicationID, model.PubStatusReviewInternal)
		}
	}
	return nil
}

func (r *supabasePublicationRepository) GetReviews(reviewerID string) ([]*model.PublicationReview, error) {
	params := map[string]string{
		"order": "reviewed_at.desc",
	}
	if reviewerID != "" {
		params["reviewer_id"] = fmt.Sprintf("eq.%s", reviewerID)
	}
	var list []*model.PublicationReview
	if err := r.client.Select("publication_reviews", params, &list); err != nil {
		return nil, fmt.Errorf("gagal query review publikasi: %w", err)
	}
	return list, nil
}

func (r *supabasePublicationRepository) UpdateAuthors(id string, authors []*model.PublicationAuthor) error {
	if err := r.client.Delete("publication_authors", map[string]string{"publication_id": fmt.Sprintf("eq.%s", id)}); err != nil {
		return err
	}
	if len(authors) == 0 {
		return nil
	}
	for _, a := range authors {
		if a.ID == "" {
			a.ID = uuid.New().String()
		}
		a.PublicationID = id
	}
	if err := insertBatch(r.client, "publication_authors", authors); err != nil {
		return fmt.Errorf("gagal insert publication author: %w", err)
	}
	return nil
}

func (r *supabasePublicationRepository) GetVerificationQueue(verifierID string) ([]*model.Publication, error) {
	params := map[string]string{
		"or":    fmt.Sprintf("(status_verifikasi.eq.MENUNGGU,status.eq.%s)", model.PubStatusMenungguVerifikasi),
		"order": "created_at.desc",
	}
	if verifierID != "" {
		params["verifikator_id"] = fmt.Sprintf("eq.%s", verifierID)
	}
	var list []*model.Publication
	err := r.client.Select("publications", params, &list)
	if err != nil {
		return nil, fmt.Errorf("gagal query antrean verifikasi: %w", err)
	}
	if err := r.attachListDetails(list); err != nil {
		return nil, err
	}
	return list, nil
}

func (r *supabasePublicationRepository) AssignVerifier(id string, verifierID string) error {
	return r.client.Update("publications", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, map[string]interface{}{
		"verifikator_id": verifierID,
	}, nil)
}

func (r *supabasePublicationRepository) VerifyPublicationRecord(id string, verifierID string, statusVerifikasi string, catatan string) error {
	pub, err := r.FindByID(id)
	if err != nil {
		return err
	}
	now := time.Now()
	payload := map[string]interface{}{
		"status_verifikasi":  statusVerifikasi,
		"verifikator_id":     verifierID,
		"catatan_verifikasi": catatan,
		"diverifikasi_at":    now.Format(time.RFC3339),
	}
	if pub.Status == model.PubStatusMenungguVerifikasi {
		payload["status"] = string(model.PubStatusDiajukan)
	}
	return r.client.Update("publications", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	}, payload, nil)
}

func (r *supabasePublicationRepository) VerifyStage(stageID string, verifierID string, status string, catatan string) error {
	now := time.Now()
	payload := map[string]interface{}{
		"status_verifikasi":  status,
		"diverifikasi_oleh":  verifierID,
		"diverifikasi_at":    now.Format(time.RFC3339),
		"catatan_verifikasi": catatan,
	}
	return r.client.Update("publication_stage_logs", map[string]string{
		"id": fmt.Sprintf("eq.%s", stageID),
	}, payload, nil)
}

func (r *supabasePublicationRepository) CompleteReview(reviewID string, rekomendasi string, catatan string) error {
	payload := map[string]interface{}{
		"status":      "SELESAI_REVIEW",
		"rekomendasi": rekomendasi,
		"catatan":     catatan,
	}
	return r.client.Update("publication_reviews", map[string]string{
		"id": fmt.Sprintf("eq.%s", reviewID),
	}, payload, nil)
}

func (r *supabasePublicationRepository) ForwardToKinerja(id string) error {
	return r.client.Update("publications", map[string]string{"id": "eq." + id}, map[string]interface{}{
		"is_forwarded_to_kinerja": true,
		"forwarded_to_kinerja_at": time.Now().Format(time.RFC3339),
	}, nil)
}

func (r *supabasePublicationRepository) GetRecap() (*model.PublicationRecap, error) {
	var (
		list       []*model.Publication
		allAuthors []*model.PublicationAuthor
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() {
			_ = r.client.Select("publications", map[string]string{"select": "id,status,status_verifikasi,tipe,peringkat,tahun_terbit,is_forwarded_to_kinerja"}, &list)
		},
		func() {
			_ = r.client.Select("publication_authors", map[string]string{"select": "publication_id,tipe_penulis"}, &allAuthors)
		},
	)
	pubHasStudent := make(map[string]bool)
	for _, a := range allAuthors {
		if strings.EqualFold(a.TipePenulis, "MAHASISWA") {
			pubHasStudent[a.PublicationID] = true
		}
	}

	recap := &model.PublicationRecap{
		PerTipe:      make(map[string]int),
		PerStatus:    make(map[string]int),
		PerPeringkat: make(map[string]int),
		PerTahun:     make(map[int]int),
	}

	for _, p := range list {
		if p.StatusVerifikasi == "MENUNGGU" && p.Submitted() {
			recap.MenungguVerifikasi++
		}
		if p.StatusVerifikasi == "MENUNGGU" || p.StatusVerifikasi == "DITOLAK" {
			continue
		}
		recap.TotalPublikasi++
		if p.StatusVerifikasi == "TERVERIFIKASI" || p.Status == model.PubStatusTerverifikasi || p.Status == model.PubStatusTerbit || p.Status == model.PubStatusDiterima {
			recap.Terverifikasi++
		}
		if p.IsForwardedToKinerja {
			recap.DiteruskanKeKinerja++
		}
		if pubHasStudent[p.ID] {
			recap.JumlahLibatMahasiswa++
		}
		recap.PerTipe[string(p.Tipe)]++
		recap.PerStatus[string(p.Status)]++
		peringkat := p.Peringkat
		if peringkat == "" {
			peringkat = "NON_PERINGKAT"
		}
		recap.PerPeringkat[peringkat]++
		recap.PerTahun[p.TahunTerbit]++
	}

	return recap, nil
}

// ============================================================
// In-Memory Implementation
// ============================================================

type memoryPublicationRepository struct {
	mu           sync.RWMutex
	publications map[string]*model.Publication
	reviews      map[string][]*model.PublicationReview
	stageLogs    map[string][]*model.PublicationStageLog
	authors      map[string][]*model.PublicationAuthor
}

func NewMemoryPublicationRepository() PublicationRepository {
	return &memoryPublicationRepository{
		publications: make(map[string]*model.Publication),
		reviews:      make(map[string][]*model.PublicationReview),
		stageLogs:    make(map[string][]*model.PublicationStageLog),
		authors:      make(map[string][]*model.PublicationAuthor),
	}
}

func (r *memoryPublicationRepository) FindAll(status string, tipe string, tahun int, limit, offset int, viewer ...string) ([]*model.Publication, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var filtered []*model.Publication
	for _, p := range r.publications {
		if len(viewer) > 0 && viewer[0] != "" {
			row := *p
			row.Reviews = r.reviews[p.ID]
			if len(r.authors[p.ID]) > 0 {
				row.Authors = r.authors[p.ID]
			}
			if !row.Visible(viewer[0], "") {
				continue
			}
		}
		if status != "" && string(p.Status) != status {
			continue
		}
		if tipe != "" && string(p.Tipe) != tipe {
			continue
		}
		if tahun > 0 && p.TahunTerbit != tahun {
			continue
		}
		filtered = append(filtered, p)
	}

	total := len(filtered)
	if offset >= total {
		return []*model.Publication{}, total, nil
	}
	end := offset + limit
	if end > total || limit <= 0 {
		end = total
	}
	return filtered[offset:end], total, nil
}

func (r *memoryPublicationRepository) FindByID(id string) (*model.Publication, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.publications[id]
	if !ok {
		return nil, errors.New("publikasi tidak ditemukan")
	}
	res := *p
	res.Reviews = r.reviews[id]
	if len(r.authors[id]) > 0 {
		res.Authors = r.authors[id]
	}
	if len(r.stageLogs[id]) > 0 {
		res.StageLogs = r.stageLogs[id]
	}
	return &res, nil
}

func (r *memoryPublicationRepository) Create(pub *model.Publication) (*model.Publication, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if pub.ID == "" {
		pub.ID = uuid.New().String()
	}
	if pub.Status == "" {
		pub.Status = model.PubStatusDraf
	}
	if pub.NamaJurnalKonferensi == "" && pub.NamaTarget != "" {
		pub.NamaJurnalKonferensi = pub.NamaTarget
	}
	if pub.TahunTerbit == 0 && pub.Tahun > 0 {
		pub.TahunTerbit = pub.Tahun
	}
	if pub.Tipe == "" && pub.Jenis != "" {
		pub.Tipe = model.PublicationType(pub.Jenis)
	}
	if pub.Peringkat == "" {
		pub.Peringkat = "NON_PERINGKAT"
	}
	if pub.StatusVerifikasi == "" {
		if strings.EqualFold(pub.TipePencatat, "MAHASISWA") || pub.VerifikatorID != "" {
			pub.StatusVerifikasi = "MENUNGGU"
		} else {
			pub.StatusVerifikasi = "TIDAK_PERLU"
		}
	}
	pub.CreatedAt = time.Now()
	pub.UpdatedAt = time.Now()
	r.publications[pub.ID] = pub
	if len(pub.Authors) > 0 {
		r.authors[pub.ID] = pub.Authors
	}
	if len(pub.Reviews) > 0 {
		r.reviews[pub.ID] = pub.Reviews
	}
	if len(pub.StageLogs) > 0 {
		r.stageLogs[pub.ID] = pub.StageLogs
	}
	return pub, nil
}

func (r *memoryPublicationRepository) Update(id string, pub *model.Publication) (*model.Publication, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.publications[id]
	if !ok {
		return nil, errors.New("publikasi tidak ditemukan")
	}
	existing.Judul = pub.Judul
	if pub.Tipe != "" {
		existing.Tipe = pub.Tipe
		existing.Jenis = string(pub.Tipe)
	} else if pub.Jenis != "" {
		existing.Tipe = model.PublicationType(pub.Jenis)
		existing.Jenis = pub.Jenis
	}
	if pub.NamaJurnalKonferensi != "" {
		existing.NamaJurnalKonferensi = pub.NamaJurnalKonferensi
		existing.NamaTarget = pub.NamaJurnalKonferensi
	} else if pub.NamaTarget != "" {
		existing.NamaJurnalKonferensi = pub.NamaTarget
		existing.NamaTarget = pub.NamaTarget
	}
	if pub.TahunTerbit > 0 {
		existing.TahunTerbit = pub.TahunTerbit
		existing.Tahun = pub.TahunTerbit
	} else if pub.Tahun > 0 {
		existing.TahunTerbit = pub.Tahun
		existing.Tahun = pub.Tahun
	}
	existing.DOI = pub.DOI
	existing.URLPublikasi = pub.URLPublikasi
	if pub.Peringkat != "" {
		existing.Peringkat = pub.Peringkat
	}
	if pub.Status != "" {
		existing.Status = pub.Status
	}
	if len(pub.StageLogs) > 0 {
		existing.StageLogs = pub.StageLogs
		r.stageLogs[id] = pub.StageLogs
	}
	existing.UpdatedAt = time.Now()
	return existing, nil
}

func (r *memoryPublicationRepository) Delete(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.publications, id)
	return nil
}

func (r *memoryPublicationRepository) UpdateStatus(id string, status model.PublicationStatus) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	p, ok := r.publications[id]
	if !ok {
		return errors.New("publikasi tidak ditemukan")
	}
	p.Status = status
	now := time.Now()
	if status == model.PubStatusMenungguVerifikasi {
		p.StatusVerifikasi = "MENUNGGU"
	} else if status == model.PubStatusDiajukan && p.StatusVerifikasi != "MENUNGGU" && !strings.EqualFold(p.TipePencatat, "MAHASISWA") && p.VerifikatorID == "" {
		p.StatusVerifikasi = "TIDAK_PERLU"
	} else if status == model.PubStatusDitolak && p.StatusVerifikasi != "TERVERIFIKASI" {
		p.StatusVerifikasi = "DITOLAK"
	} else if status == model.PubStatusTerverifikasi {
		p.StatusVerifikasi = "TERVERIFIKASI"
		p.DiverifikasiAt = &now
		p.IsForwardedToKinerja = true
		p.ForwardedToKinerjaAt = &now
	} else if status == model.PubStatusTerbit && p.StatusVerifikasi != "MENUNGGU" && p.StatusVerifikasi != "DITOLAK" {
		if p.StatusVerifikasi == "" || p.StatusVerifikasi == "TIDAK_PERLU" {
			p.StatusVerifikasi = "TERVERIFIKASI"
		}
	}
	p.UpdatedAt = now
	return nil
}

func (r *memoryPublicationRepository) AddStageLog(log *model.PublicationStageLog) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	p, ok := r.publications[log.PublicationID]
	if !ok {
		return errors.New("publikasi tidak ditemukan")
	}
	if log.ID == "" {
		log.ID = uuid.New().String()
	}
	log.CreatedAt = time.Now()
	r.stageLogs[log.PublicationID] = append(r.stageLogs[log.PublicationID], log)
	p.Status = log.Tahap
	p.StageLogs = r.stageLogs[log.PublicationID]
	p.UpdatedAt = time.Now()
	return nil
}

func (r *memoryPublicationRepository) AddReview(review *model.PublicationReview) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if review.ID == "" {
		review.ID = uuid.New().String()
	}
	if review.Status == "" {
		if strings.TrimSpace(review.Catatan) == "" {
			review.Status = "DITUGASKAN"
		} else {
			review.Status = "SELESAI_REVIEW"
		}
	}
	review.CreatedAt = time.Now()
	r.reviews[review.PublicationID] = append(r.reviews[review.PublicationID], review)
	if pub, ok := r.publications[review.PublicationID]; ok {
		if pub.Status == model.PubStatusDraf || pub.Status == model.PubStatusDraft {
			pub.Status = model.PubStatusReviewInternal
		}
		pub.UpdatedAt = time.Now()
	}
	return nil
}

func (r *memoryPublicationRepository) GetReviews(reviewerID string) ([]*model.PublicationReview, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var result []*model.PublicationReview
	for _, revs := range r.reviews {
		for _, rev := range revs {
			if reviewerID == "" || rev.ReviewerID == reviewerID {
				result = append(result, rev)
			}
		}
	}
	return result, nil
}

func (r *memoryPublicationRepository) UpdateAuthors(id string, authors []*model.PublicationAuthor) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	pub, ok := r.publications[id]
	if !ok {
		return errors.New("publikasi tidak ditemukan")
	}
	r.authors[id] = authors
	pub.Authors = authors
	pub.UpdatedAt = time.Now()
	return nil
}

func (r *memoryPublicationRepository) GetVerificationQueue(verifierID string) ([]*model.Publication, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var result []*model.Publication
	for _, p := range r.publications {
		if p.Status == model.PubStatusMenungguVerifikasi || p.StatusVerifikasi == "MENUNGGU" {
			if verifierID == "" || p.VerifikatorID == verifierID {
				result = append(result, p)
			}
		}
	}
	return result, nil
}

func (r *memoryPublicationRepository) AssignVerifier(id string, verifierID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	pub, ok := r.publications[id]
	if !ok {
		return errors.New("publikasi tidak ditemukan")
	}
	pub.VerifikatorID = verifierID
	pub.UpdatedAt = time.Now()
	return nil
}

func (r *memoryPublicationRepository) VerifyPublicationRecord(id string, verifierID string, statusVerifikasi string, catatan string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	pub, ok := r.publications[id]
	if !ok {
		return errors.New("publikasi tidak ditemukan")
	}
	now := time.Now()
	pub.StatusVerifikasi = statusVerifikasi
	pub.VerifikatorID = verifierID
	pub.CatatanVerifikasi = catatan
	pub.DiverifikasiAt = &now
	if pub.Status == model.PubStatusMenungguVerifikasi {
		pub.Status = model.PubStatusDiajukan
	}
	pub.UpdatedAt = now
	return nil
}

func (r *memoryPublicationRepository) VerifyStage(stageID string, verifierID string, status string, catatan string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	for _, logs := range r.stageLogs {
		for _, l := range logs {
			if l.ID == stageID {
				p := r.publications[l.PublicationID]
				if p == nil || p.VerifikatorID != verifierID || p.CreatedBy == verifierID {
					return errors.New("verifikator tidak ditugaskan")
				}
				l.StatusVerifikasi = status
				l.Catatan = catatan
				if pub, ok := r.publications[l.PublicationID]; ok {
					if status == "TERVERIFIKASI" {
						pub.Status = l.Tahap
						pub.StatusVerifikasi = "TERVERIFIKASI"
						pub.DiverifikasiAt = &now
					} else if status == "DITOLAK" {
						pub.StatusVerifikasi = "DITOLAK"
					}
					pub.UpdatedAt = now
				}
				return nil
			}
		}
	}
	return errors.New("log tahapan publikasi tidak ditemukan")
}

func (r *memoryPublicationRepository) CompleteReview(reviewID string, rekomendasi string, catatan string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, revs := range r.reviews {
		for _, rev := range revs {
			if rev.ID == reviewID {
				rev.Status = "SELESAI_REVIEW"
				rev.Rekomendasi = rekomendasi
				rev.Catatan = catatan
				return nil
			}
		}
	}
	return errors.New("review publikasi tidak ditemukan")
}

func (r *memoryPublicationRepository) ForwardToKinerja(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	pub, ok := r.publications[id]
	if !ok {
		return errors.New("publikasi tidak ditemukan")
	}
	now := time.Now()
	pub.IsForwardedToKinerja = true
	pub.ForwardedToKinerjaAt = &now
	return nil
}

func (r *memoryPublicationRepository) GetRecap() (*model.PublicationRecap, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	recap := &model.PublicationRecap{
		PerTipe:      make(map[string]int),
		PerStatus:    make(map[string]int),
		PerPeringkat: make(map[string]int),
		PerTahun:     make(map[int]int),
	}

	for _, p := range r.publications {
		if p.StatusVerifikasi == "MENUNGGU" && p.Submitted() {
			recap.MenungguVerifikasi++
		}
		if p.StatusVerifikasi == "MENUNGGU" || p.StatusVerifikasi == "DITOLAK" {
			continue
		}
		recap.TotalPublikasi++
		if p.StatusVerifikasi == "TERVERIFIKASI" || p.Status == model.PubStatusTerverifikasi || p.Status == model.PubStatusTerbit || p.Status == model.PubStatusDiterima {
			recap.Terverifikasi++
		}
		if p.IsForwardedToKinerja {
			recap.DiteruskanKeKinerja++
		}
		hasStudent := false
		for _, a := range p.Authors {
			if strings.EqualFold(a.TipePenulis, "MAHASISWA") {
				hasStudent = true
				break
			}
		}
		if hasStudent {
			recap.JumlahLibatMahasiswa++
		}
		recap.PerTipe[string(p.Tipe)]++
		recap.PerStatus[string(p.Status)]++
		peringkat := p.Peringkat
		if peringkat == "" {
			peringkat = "NON_PERINGKAT"
		}
		recap.PerPeringkat[peringkat]++
		recap.PerTahun[p.TahunTerbit]++
	}

	return recap, nil
}
