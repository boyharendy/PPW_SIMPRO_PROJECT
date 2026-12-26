package handler

import (
	"net/http"
	"slices"
	"time"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type DashboardHandler struct {
	surveyRepo    repository.SurveyRepository
	pubRepo       repository.PublicationRepository
	tripRepo      repository.TripRepository
	rkaRepo       repository.RkaRepository
	rpsRepo       repository.RpsRepository
	evalRepo      repository.EvaluationRepository
	complaintRepo repository.ComplaintRepository
	notifications usecase.NotificationUsecase
}

func NewDashboardHandler(
	surveyRepo repository.SurveyRepository,
	pubRepo repository.PublicationRepository,
	tripRepo repository.TripRepository,
	rkaRepo repository.RkaRepository,
	rpsRepo repository.RpsRepository,
	evalRepo repository.EvaluationRepository,
	complaintRepo repository.ComplaintRepository,
) *DashboardHandler {
	h := &DashboardHandler{
		surveyRepo:    surveyRepo,
		pubRepo:       pubRepo,
		tripRepo:      tripRepo,
		rkaRepo:       rkaRepo,
		rpsRepo:       rpsRepo,
		evalRepo:      evalRepo,
		complaintRepo: complaintRepo,
	}
	return h.WithReferences(nil, nil)
}

// WithReferences melengkapi notifikasi dengan nama mata kuliah dan tenggat dari pengaturan sistem.
func (h *DashboardHandler) WithReferences(refs repository.ReferenceRepository, settings repository.SettingReader) *DashboardHandler {
	h.notifications = usecase.NewNotificationUsecase(usecase.NotificationSources{
		Surveys: h.surveyRepo, Publications: h.pubRepo, Trips: h.tripRepo, Rka: h.rkaRepo,
		Rps: h.rpsRepo, Evaluations: h.evalRepo, Complaints: h.complaintRepo,
		References: refs, Settings: settings,
	})
	return h
}

// GetDashboardStats hanya mengisi angka tingkat prodi yang menjadi wewenang peran aktif;
// bagian lain dibiarkan nol supaya, misalnya, pagu RKA tidak terkirim ke Dosen Verifikator.
func (h *DashboardHandler) GetDashboardStats(c *gin.Context) {
	stats := &model.DashboardStats{}
	role := middleware.ActiveRole(c)
	is := func(allowed ...model.Role) bool { return slices.Contains(allowed, role) }

	if is(model.RoleKaprodi) {
		if pubRecap, err := h.pubRepo.GetRecap(); err == nil {
			stats.TotalPublikasiTahunIni = pubRecap.TotalPublikasi
			stats.PublikasiMenungguVerifikasi = pubRecap.MenungguVerifikasi
		}
	}

	if is(model.RoleKaprodi, model.RoleAdminProdi) {
		if tripRecap, err := h.tripRepo.GetRecap(); err == nil {
			stats.PerjalananDinasAktif = tripRecap.StatusDistribusi[string(model.TripStatusDiajukan)] + tripRecap.StatusDistribusi[string(model.TripStatusDisetujuiKaprodi)]
		}
		// RKA tahun berjalan; bila belum ada, pakai RKA terbaru yang tersimpan.
		currentYear := time.Now().Format("2006")
		if serapan, err := h.rkaRepo.GetSerapan(currentYear); err == nil {
			stats.TahunAnggaranRka = currentYear
			stats.TotalAnggaranRka = serapan.PaguTotal
			stats.PersentaseSerapanRka = serapan.PersentaseSerapan
		} else if rkaList, err := h.rkaRepo.FindAll(); err == nil && len(rkaList) > 0 {
			stats.TahunAnggaranRka = string(rkaList[0].TahunAnggaran)
			stats.TotalAnggaranRka = rkaList[0].PaguTotal
			stats.PersentaseSerapanRka = rkaList[0].PersentaseSerapan
		}
	}

	if is(model.RoleKaprodi, model.RoleGKM) {
		if rpsRecap, err := h.rpsRepo.GetRecap(); err == nil {
			stats.RpsDisahkanCount = rpsRecap.TotalDisetujui
			stats.RpsMenungguReviewCount = rpsRecap.StatusDistribusi[string(model.RpsStatusDiajukan)]
		}
		if evalRecap, err := h.evalRepo.GetRecap(); err == nil {
			stats.EvaluasiTerkumpulPersen = evalRecap.PersentaseSubmitted
		}
	}

	if is(model.RoleKaprodi, model.RolePengelolaAduan, model.RolePetugasKekerasan) {
		if complaintRecap, err := h.complaintRepo.GetRecap(); err == nil {
			stats.TotalAduanCount = complaintRecap.TotalAduan
			stats.AduanTerbukaCount = complaintRecap.TotalAduan - complaintRecap.TotalSelesai
		}
	}

	// Gabungan seluruh instrumen pada program yang boleh dilihat peran ini.
	// Tanpa angka contoh: 0 responden berarti belum ada data kepuasan mitra.
	if is(model.RoleKaprodi, model.RoleKoordKP_PSI_PDLK, model.RoleKoordKP, model.RoleKoordPSI, model.RoleKoordPDLK) {
		if score, err := usecase.NewSurveyUsecase(h.surveyRepo).GetSatisfaction(role); err == nil {
			stats.KepuasanMitraAvg = score.Skor
			stats.TotalRespondenMitra = score.Responden
		}
	}

	response.Success(c, http.StatusOK, "Statistik agregat dashboard SIMPRO", stats)
}

func (h *DashboardHandler) GetNotifications(c *gin.Context) {
	role := middleware.ActiveRole(c)
	response.Success(c, http.StatusOK, "Daftar notifikasi pengguna", h.notifications.List(usecase.NotificationViewer{
		UserID: c.GetString(middleware.CtxUserID),
		Role:   role,
		// Sama dengan aturan daftar aduan: isi aduan sensitif hanya untuk petugas kekerasan.
		ViolenceHandler: role == model.RolePetugasKekerasan || role == model.RolePengelolaAduan && c.GetBool("is_violence_handler"),
	}))
}
