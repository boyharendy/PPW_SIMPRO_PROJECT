package http

import (
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"simpro-backend/internal/config"
	"simpro-backend/internal/database"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type RouterParams struct {
	Pool *pgxpool.Pool
	// Rest is set in HTTPS mode (no direct PostgreSQL); each request gets its own scoped copy.
	Rest               *database.RestStore
	Bind               func(database.Scoped) RouterParams
	Config             *config.Config
	AuthHandler        *handler.AuthHandler
	UserHandler        *handler.UserHandler
	HealthHandler      *handler.HealthHandler
	ReferenceHandler   *handler.ReferenceHandler
	SurveyHandler      *handler.SurveyHandler
	ComplaintHandler   *handler.ComplaintHandler
	PublicationHandler *handler.PublicationHandler
	TripHandler        *handler.TripHandler
	RkaHandler         *handler.RkaHandler
	RpsHandler         *handler.RpsHandler
	EvaluationHandler  *handler.EvaluationHandler
	DashboardHandler   *handler.DashboardHandler
	AttachmentHandler  *handler.AttachmentHandler
	AdminHandler       *handler.AdminHandler
	// AuditSink: pencatat log audit level aplikasi untuk mode lokal. Nil pada PostgreSQL,
	// karena di sana trigger database yang mencatat perubahan status.
	AuditSink middleware.AuditSink
	// StudentAffairsAuditSink: pencatat audit Modul 1 & 2 langsung dari backend Go
	// (membawa actor_id & peran dari akun login, termasuk pada mode Supabase).
	StudentAffairsAuditSink middleware.AuditSink

	// Fitur kemahasiswaan. Handler-nya dibuat sekali (tidak lewat Bind) karena tabelnya
	// hanya terbuka untuk service_role; hak akses diperiksa di router dan handler.
	PerwalianHandler   *handler.PerwalianHandler
	BeasiswaHandler    *handler.BeasiswaHandler
	PelanggaranHandler *handler.PelanggaranHandler
	UkmHandler         *handler.UkmHandler
	HimpunanHandler    *handler.HimpunanHandler
	SertifikatHandler  *handler.SertifikatHandler
	// StudentAffairsDashboard hanya membaca data kemahasiswaan untuk beranda.
	StudentAffairsDashboard *handler.StudentAffairsDashboardHandler
	// StudentDirectory memetakan akun login ke NIM untuk membatasi peran mahasiswa ke datanya
	// sendiri. Bila nil, permintaan dari peran mahasiswa ditolak (fail closed).
	StudentDirectory repository.StudentDirectory
}

func studentLookup(dir repository.StudentDirectory) func(string) (string, error) {
	if dir == nil {
		return nil
	}
	return dir.FindNomorIndukByUserID
}

// nameLookup membaca nama akun untuk jejak audit verifikasi (lihat handler.actorName).
func nameLookup(dir repository.StudentDirectory) func(string) (string, error) {
	if names, ok := dir.(repository.UserNameDirectory); ok {
		return names.FindNamaByUserID
	}
	return nil
}

func SetupRouter(params RouterParams) *gin.Engine {
	if params.Config.ServerEnv == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	r := gin.New()
	// Bawaan gin mempercayai X-Forwarded-For dari siapa pun, sehingga pembatas permintaan
	// form publik bisa diakali dengan header palsu. Hanya proxy yang terdaftar yang dipercaya.
	if err := r.SetTrustedProxies(params.Config.TrustedProxies); err != nil {
		panic(err)
	}
	r.Use(middleware.PrivateRecovery())
	if params.Config.LocalSupabase() {
		r.Use(middleware.LocalOnly())
	}

	// Apply CORS (supports LAN/smartphone private IPs automatically in local dev/test mode)
	allowLocalLAN := params.Config.Local() && !params.Config.LocalSupabase()
	r.Use(middleware.CORSMiddlewareWithLocal(params.Config.FrontendURL, allowLocalLAN))

	allow := middleware.RequireRole
	resolveStudent := middleware.ResolveStudentIdentity(studentLookup(params.StudentDirectory))
	// Nama verifikator/Kaprodi diambil dari akun, bukan isian form.
	resolveActor := middleware.ResolveActorName(nameLookup(params.StudentDirectory))

	// API Group
	api := r.Group(params.Config.APIPrefix)
	{
		// Public Endpoints
		api.GET("/health", params.HealthHandler.Health)

		// Public Routes (No Auth Required)
		// Satu pembatas dipakai bersama kedua prefiks agar alias tidak menggandakan kuota.
		publicLimit := middleware.RateLimit(30, 10*time.Minute)
		if params.ComplaintHandler != nil {
			for _, prefix := range []string{"/public/aduan", "/public/complaints"} {
				g := api.Group(prefix, publicLimit, middleware.Anonymous())
				g.POST("", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.CreatePublicComplaint }))
				g.POST("/track", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.GetPublicComplaint }))
				g.POST("/track/messages", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.AddPublicMessage }))
				g.POST("/track/rating", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.SubmitPublicRating }))
				g.POST("/track/attachment", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.PublicAttachment }))
			}
		}

		// Protected Attachments / Sanitized Upload
		if params.AttachmentHandler != nil {
			attachments := api.Group("/attachments", middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			{
				attachments.POST("", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AttachmentHandler.Upload }))
				attachments.GET("/:id/url", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AttachmentHandler.GetURL }))
			}
		}

		if params.SurveyHandler != nil {
			pubSurveys := api.Group("/public/surveys", middleware.RateLimit(30, 10*time.Minute))
			{
				pubSurveys.GET("/:token", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.GetPublicSurvey }))
				pubSurveys.POST("/:token/submit", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.SubmitPublicResponse }))
			}
		}

		// Auth Routes
		auth := api.Group("/auth")
		{
			auth.POST("/login", params.AuthHandler.Login)
			if !params.Config.LocalSupabase() {
				// Tabel profil dipakai bersama; akun baru dibuat lewat npm run akun:login.
				auth.POST("/register", params.AuthHandler.Register)
			}
			auth.POST("/refresh", params.AuthHandler.RefreshToken)
			if params.Config.ServerEnv == "test" {
				auth.POST("/role-session", params.AuthHandler.RoleSession)
			}
			auth.POST("/logout", middleware.AuthMiddleware(params.AuthHandler.Authenticate), params.AuthHandler.Logout)

			// Protected Auth Routes
			authProtected := auth.Group("")
			authProtected.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			{
				authProtected.GET("/me", params.AuthHandler.Me)
				authProtected.POST("/switch-role", params.AuthHandler.SwitchRole)
				// Dibatasi supaya kata sandi lama tidak bisa ditebak berulang kali dari sesi yang tertinggal.
				authProtected.POST("/change-password", middleware.RateLimit(10, 10*time.Minute), params.AuthHandler.ChangePassword)
				authProtected.POST("/gmail", middleware.RateLimit(10, 10*time.Minute), params.AuthHandler.LinkGmail)
			}
		}

		// User Routes (Protected)
		users := api.Group("/users")
		users.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
		{
			users.GET("", allow(model.RoleKaprodi, model.RoleGKM, model.RoleAdminProdi, model.RolePengelolaAduan, model.RoleKoordKP_PSI_PDLK), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.UserHandler.GetUsers }))
			users.POST("", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.UserHandler.CreateUser }))
			users.GET("/me", params.AuthHandler.LoadLoginAccount, params.serve(func(p *RouterParams) gin.HandlerFunc { return p.UserHandler.GetMyProfile }))
			users.GET("/roles", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.UserHandler.GetRoles }))
			users.GET("/:id", allow(model.RoleKaprodi, model.RoleGKM, model.RoleAdminProdi, model.RolePengelolaAduan, model.RoleKoordKP_PSI_PDLK), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.UserHandler.GetUserByID }))
			users.PUT("/:id", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.UserHandler.UpdateUser }))
			users.DELETE("/:id", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.UserHandler.DeleteUser }))
		}

		// Reference Data Routes (Protected)
		if params.ReferenceHandler != nil {
			ref := api.Group("/ref")
			ref.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			// Data induk hanya boleh ditambah staf prodi; mahasiswa, himpunan, dan mitra cukup membaca.
			refStaffRoles := []model.Role{
				model.RoleKaprodi, model.RoleGKM, model.RoleAdminProdi,
				model.RoleDosen, model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleDosenPembina,
			}
			refLecturerRoles := append(append([]model.Role{}, refStaffRoles...),
				model.RolePengelolaAduan, model.RoleKoordKP_PSI_PDLK, model.RoleKoordKP, model.RoleKoordPSI, model.RoleKoordPDLK)
			refPartnerRoles := []model.Role{
				model.RoleKaprodi, model.RoleAdminProdi,
				model.RoleKoordKP_PSI_PDLK, model.RoleKoordKP, model.RoleKoordPSI, model.RoleKoordPDLK,
			}
			{
				ref.GET("/academic-periods", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.GetAcademicPeriods }))
				ref.POST("/academic-periods", allow(refStaffRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.CreateAcademicPeriod }))
				ref.GET("/lecturers", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.Lecturers }))
				ref.GET("/staff", allow(model.RoleKaprodi, model.RoleGKM, model.RoleAdminProdi, model.RolePengelolaAduan), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.Staff }))
				ref.POST("/lecturers", allow(refLecturerRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.CreateLecturer }))
				ref.GET("/courses", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.GetCourses }))
				ref.POST("/courses", allow(refStaffRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.CreateCourse }))
				ref.GET("/course-classes", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.GetCourseClasses }))
				ref.POST("/course-classes", allow(refStaffRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.CreateCourseClass }))
				ref.DELETE("/course-classes/:id", allow(model.RoleDosen, model.RoleDosenVerifikator, model.RoleAdminProdi, model.RoleKaprodi, model.RoleGKM), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.DeleteCourseClass }))
				ref.GET("/partners", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.GetPartners }))
				ref.POST("/partners", allow(refPartnerRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ReferenceHandler.CreatePartner }))
			}
		}

		// Kepuasan Mitra (Protected)
		if params.SurveyHandler != nil {
			koordRoles := []model.Role{model.RoleKoordKP_PSI_PDLK, model.RoleKoordKP, model.RoleKoordPSI, model.RoleKoordPDLK}
			koordAndKaprodi := append([]model.Role{model.RoleKaprodi}, koordRoles...)
			registerSurveyRoutes := func(grp *gin.RouterGroup) {
				grp.GET("", allow(koordAndKaprodi...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.GetSurveys }))
				grp.POST("", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.CreateSurvey }))
				grp.POST("/templates/:id/activate", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.ActivateTemplate }))
				grp.POST("/templates/:id/duplicate", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.DuplicateTemplate }))
				grp.POST("/templates/:id/archive", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.ArchiveTemplate }))
				grp.GET("/invitations", allow(koordAndKaprodi...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.GetInvitations }))
				grp.POST("/invitations", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.CreateInvitation }))
				grp.POST("/invitations/:id/send", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.SendInvitation }))
				grp.POST("/invitations/:id/remind", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.RemindInvitation }))
				grp.POST("/invitations/:id/resend", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.ResendInvitation }))
				grp.POST("/invitations/:id/cancel", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.CancelInvitation }))
				grp.GET("/placements", allow(koordAndKaprodi...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.GetPlacements }))
				grp.GET("/responses", allow(koordAndKaprodi...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.GetResponses }))
				grp.POST("/responses/:id/void", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.VoidResponse }))
				grp.POST("/manual-responses", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.SubmitManualResponse }))
				grp.GET("/:id", allow(koordAndKaprodi...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.GetSurveyByID }))
				grp.PUT("/:id", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.UpdateSurvey }))
				grp.DELETE("/:id", allow(koordRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.DeleteSurvey }))
				grp.GET("/:id/recap", allow(koordAndKaprodi...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.SurveyHandler.GetRecap }))
			}

			surveys := api.Group("/surveys")
			surveys.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			surveys.Use(middleware.AuditTrail("kepuasan_mitra", params.AuditSink))
			registerSurveyRoutes(surveys)

			partnerSurveys := api.Group("/partner-surveys")
			partnerSurveys.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			partnerSurveys.Use(middleware.AuditTrail("kepuasan_mitra", params.AuditSink))
			registerSurveyRoutes(partnerSurveys)
		}

		// Layanan Aduan (Protected)
		if params.ComplaintHandler != nil {
			aduanManagers := []model.Role{model.RolePengelolaAduan, model.RolePetugasKekerasan, model.RoleKaprodi}
			aduanAssignees := []model.Role{model.RoleKaprodi, model.RoleGKM, model.RoleAdminProdi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenPembina, model.RolePengelolaAduan, model.RolePetugasKekerasan}
			registerComplaintRoutes := func(grp *gin.RouterGroup) {
				grp.POST("/permit", allow(model.RoleMahasiswa, model.RoleKetuaKelas, model.RolePengurusHimpunan, model.RoleHimpunan), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.IssuePermit }))
				grp.GET("", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.GetComplaints }))
				grp.GET("/recap", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.GetRecap }))
				grp.GET("/escalations", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.GetEscalations }))
				grp.GET("/my-dispositions", allow(aduanAssignees...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.GetMyDispositions }))
				grp.GET("/:id", allow(aduanAssignees...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.GetComplaintByID }))
				grp.PATCH("/:id/status", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.UpdateStatus }))
				grp.POST("/:id/verify", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.Verify }))
				grp.POST("/:id/resolve", allow(aduanAssignees...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.Resolve }))
				grp.POST("/:id/close", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.Close }))
				grp.POST("/:id/messages", allow(aduanAssignees...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.AddInternalMessage }))
				grp.POST("/:id/dispositions", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.AddDisposition }))
				grp.POST("/:id/forward-satgas", allow(aduanManagers...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.ComplaintHandler.ForwardToSatgas }))
			}

			complaints := api.Group("/complaints")
			complaints.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			complaints.Use(middleware.AuditTrail("aduan", params.AuditSink))
			registerComplaintRoutes(complaints)

			aduan := api.Group("/aduan")
			aduan.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			aduan.Use(middleware.AuditTrail("aduan", params.AuditSink))
			registerComplaintRoutes(aduan)
		}

		// Publikasi Ilmiah (Protected)
		if params.PublicationHandler != nil {
			pubViewRoles := []model.Role{model.RoleDosen, model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleDosenPembina, model.RoleMahasiswa, model.RoleKetuaKelas, model.RolePengurusHimpunan, model.RoleHimpunan, model.RoleKaprodi}
			pubWriteRoles := []model.Role{model.RoleDosen, model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleDosenPembina, model.RoleMahasiswa, model.RoleKetuaKelas, model.RolePengurusHimpunan, model.RoleHimpunan}
			pubEditRoles := append([]model.Role{model.RoleKaprodi}, pubWriteRoles...)
			// Rekap tingkat prodi (/recap, termasuk ekspor) hanya untuk pemantau prodi;
			// rekap milik Dosen dihitung di frontend dari daftar yang sudah dibatasi per pengguna.
			pubs := api.Group("/publications")
			pubs.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			pubs.Use(middleware.AuditTrail("publikasi", params.AuditSink))
			{
				pubs.GET("", allow(pubViewRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.GetPublications }))
				pubs.POST("", allow(pubWriteRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.CreatePublication }))
				pubs.GET("/recap", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.GetRecap }))
				pubs.GET("/reviews", allow(model.RoleDosen, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.GetReviews }))
				pubs.GET("/verification-queue", allow(model.RoleDosenVerifikator, model.RoleDosen, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.GetVerificationQueue }))
				pubs.GET("/:id", allow(pubViewRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.GetPublicationByID }))
				pubs.PUT("/:id", allow(pubEditRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.UpdatePublication }))
				pubs.PATCH("/:id", allow(pubEditRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.UpdatePublication }))
				pubs.PATCH("/:id/status", allow(pubWriteRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.UpdatePublicationStatus }))
				pubs.DELETE("/:id", allow(pubEditRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.DeletePublication }))
				pubs.PUT("/:id/authors", allow(pubEditRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.UpdateAuthors }))
				pubs.PUT("/:id/verifier", allow(append([]model.Role{model.RoleKaprodi}, pubWriteRoles...)...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.AssignVerifier }))
				pubs.POST("/:id/submit", allow(pubWriteRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.SubmitPublication }))
				pubs.POST("/:id/forward-kinerja", allow(model.RoleDosen, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.ForwardToKinerja }))
				pubs.POST("/:id/stages", allow(pubWriteRoles...), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.AddStageLog }))
				pubs.POST("/stages/:stageId/verify", allow(model.RoleDosenVerifikator, model.RoleDosen), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.VerifyStage }))
				pubs.POST("/:id/verify", allow(model.RoleDosenVerifikator, model.RoleDosen), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.VerifyPublication }))
				pubs.POST("/:id/reviews", allow(model.RoleDosen, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.AddReview }))
				pubs.POST("/reviews/:reviewId/complete", allow(model.RoleDosen), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.PublicationHandler.CompleteReview }))
			}
		}

		// Perjalanan Dinas (Protected)
		if params.TripHandler != nil {
			trips := api.Group("/trips")
			trips.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			trips.Use(middleware.AuditTrail("perjalanan_dinas", params.AuditSink))
			{
				trips.GET("", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.GetTrips }))
				trips.GET("/budget-options", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.BudgetOptions }))
				trips.POST("", allow(model.RoleDosen, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.CreateTrip }))
				trips.GET("/recap", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.GetRecap }))
				trips.GET("/flags", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.GetFlags }))
				trips.GET("/:id", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.GetTripByID }))
				trips.PUT("/:id", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.UpdateTrip }))
				trips.PATCH("/:id", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.UpdateTrip }))
				trips.DELETE("/:id", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.DeleteTrip }))
				trips.POST("/:id/submit", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.SubmitTrip }))
				trips.POST("/:id/approve", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.ApproveTrip }))
				trips.POST("/:id/report", allow(model.RoleDosen, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.SubmitReport }))
				trips.POST("/:id/proofs", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.AddProof }))
				trips.PUT("/:id/costs", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.UpdateCosts }))
				trips.PUT("/:id/costs/realization", allow(model.RoleDosen, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.UpdateRealizationCosts }))
				trips.POST("/:id/confirm", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.ConfirmTrip }))
				trips.GET("/:id/completeness", allow(model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.TripHandler.GetCompleteness }))
			}
		}

		// RKA Prodi (Protected)
		if params.RkaHandler != nil {
			rka := api.Group("/rka")
			rka.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			rka.Use(middleware.AuditTrail("rka", params.AuditSink))
			{
				rka.GET("", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.GetRkaList }))
				rka.POST("", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.CreateRka }))
				rka.GET("/:id", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.GetRkaByYear }))
				rka.PUT("/:id", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.UpdateRka }))
				rka.GET("/:id/realizations", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.GetRealizations }))
				rka.POST("/:id/realizations", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.AddRealization }))
				rka.GET("/:id/serapan", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.GetSerapan }))
				rka.GET("/:id/working-version", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.GetWorkingVersion }))
				rka.PUT("/:id/working-version", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.UpdateWorkingVersion }))
				rka.POST("/:id/working-version/submit", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.SubmitWorkingVersion }))
				rka.GET("/:id/versions/:nomor/diff", allow(model.RoleAdminProdi, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.GetVersionDiff }))
				rka.POST("/:id/versions/:nomor/decision", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.DecideVersion }))
				rka.POST("/:id/close", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RkaHandler.CloseRka }))
			}
		}

		// Review RPS (Protected)
		if params.RpsHandler != nil {
			rps := api.Group("/rps")
			rps.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			rps.Use(middleware.AuditTrail("review_rps", params.AuditSink))
			{
				rps.GET("", allow(model.RoleDosen, model.RoleGKM, model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.GetSubmissions }))
				rps.POST("", allow(model.RoleDosen), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.CreateSubmission }))
				rps.GET("/recap", allow(model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.GetRecap }))
				rps.GET("/:id", allow(model.RoleDosen, model.RoleGKM, model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.GetSubmissionByID }))
				rps.PUT("/:id", allow(model.RoleDosen, model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.UpdateSubmission }))
				rps.PATCH("/:id", allow(model.RoleDosen, model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.UpdateSubmission }))
				rps.POST("/:id/submit", allow(model.RoleDosen), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.SubmitForReview }))
				rps.POST("/:id/assign-reviewer", allow(model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.AssignReviewer }))
				rps.POST("/submissions/:id/assign-reviewers", allow(model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.AssignReviewer }))
				rps.POST("/:id/review", allow(model.RoleDosen, model.RoleGKM), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.ReviewSubmission }))
				rps.PUT("/reviews/:reviewId/items", allow(model.RoleDosen, model.RoleGKM), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.UpdateReviewItems }))
				rps.POST("/reviews/:reviewId/complete", allow(model.RoleDosen, model.RoleGKM), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.CompleteReview }))
				rps.POST("/reviews/:reviewId/cancel", allow(model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.CancelReviewer }))
				rps.PUT("/submissions/:id/improvement-plans", allow(model.RoleDosen, model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.UpdateImprovementPlans }))
				rps.POST("/:id/ratify", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.RpsHandler.RatifySubmission }))
			}
		}

		// Post Evaluasi Perkuliahan (Protected)
		if params.EvaluationHandler != nil {
			evals := api.Group("/evaluations")
			evals.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			evals.Use(middleware.AuditTrail("evaluasi_perkuliahan", params.AuditSink))
			{
				evals.GET("", allow(model.RoleDosen, model.RoleDosenVerifikator, model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.GetEvaluations }))
				evals.POST("", allow(model.RoleDosen, model.RoleDosenVerifikator), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.SaveEvaluation }))
				evals.PUT("", allow(model.RoleDosen, model.RoleDosenVerifikator), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.SaveEvaluation }))
				evals.PATCH("", allow(model.RoleDosen, model.RoleDosenVerifikator), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.SaveEvaluation }))
				evals.GET("/recap", allow(model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.GetRecap }))
				evals.GET("/:id", allow(model.RoleDosen, model.RoleDosenVerifikator, model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.GetEvaluationByID }))
				evals.PUT("/:id", allow(model.RoleDosen, model.RoleDosenVerifikator), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.SaveEvaluation }))
				evals.PATCH("/:id", allow(model.RoleDosen, model.RoleDosenVerifikator), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.SaveEvaluation }))
				evals.DELETE("/:id", allow(model.RoleDosen, model.RoleDosenVerifikator, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.DeleteEvaluation }))
				evals.GET("/:id/student-feedback", allow(model.RoleDosen, model.RoleDosenVerifikator, model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.GetStudentFeedback }))
				evals.POST("/:id/review", allow(model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.ReviewEvaluation }))
				evals.GET("/class/:classId", allow(model.RoleDosen, model.RoleDosenVerifikator, model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.GetEvaluationByClass }))
				evals.POST("/class/:classId/submit", allow(model.RoleDosen, model.RoleDosenVerifikator), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.SubmitEvaluation }))
				evals.GET("/course/:courseId/improvement-plans", allow(model.RoleDosen, model.RoleDosenVerifikator, model.RoleGKM, model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.GetImprovementPlansByCourse }))
				evals.PATCH("/improvement-plans/:planId", allow(model.RoleDosen, model.RoleDosenVerifikator), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.EvaluationHandler.UpdateImprovementPlan }))
			}
		}

		affairsAudit := params.StudentAffairsAuditSink
		if affairsAudit == nil {
			affairsAudit = params.AuditSink
		}
		// Modul 1-6 mengirim lampiran sebagai data URL di JSON: satu berkas 2 MB
		// menjadi sekitar 2,7 MB, ditambah isian form.
		affairsBody := middleware.LimitBody(4 << 20)

		// Laporan Perwalian (Protected)
		if params.PerwalianHandler != nil {
			perwalian := api.Group("/perwalian")
			perwalian.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate), resolveStudent)
			perwalian.Use(affairsBody, middleware.AuditTrail("perwalian", affairsAudit))
			{
				perwalian.GET("/kelas", allow(model.RoleKetuaKelas, model.RoleDosenWali, model.RoleKaprodi), params.PerwalianHandler.GetClassReports)
				perwalian.POST("/kelas", allow(model.RoleKetuaKelas), params.PerwalianHandler.CreateClassReport)
				perwalian.PUT("/kelas/:id", allow(model.RoleKetuaKelas), params.PerwalianHandler.UpdateClassReport)
				perwalian.PATCH("/kelas/:id/verify", allow(model.RoleDosenWali), resolveActor, params.PerwalianHandler.VerifyClassReport)
				perwalian.PATCH("/kelas/:id/dosen-wali", allow(model.RoleKaprodi), params.PerwalianHandler.AssignDosenWali)
				// Pilihan dosen hanya akun yang sudah berperan Dosen Wali.
				perwalian.GET("/dosen-wali", allow(model.RoleKaprodi), params.PerwalianHandler.GetDosenWaliOptions)
				perwalian.POST("/kelas/:id/pengingat", allow(model.RoleKaprodi, model.RoleDosenWali), resolveActor, params.PerwalianHandler.SendReminder)
				perwalian.GET("/sesi", allow(model.RoleDosenWali, model.RoleKaprodi), params.PerwalianHandler.GetAdvisorSessions)
				perwalian.POST("/sesi", allow(model.RoleDosenWali), resolveActor, params.PerwalianHandler.CreateAdvisorSession)
				// Pilihan kelas di form sesi: aturan sama dengan saat sesi disimpan.
				perwalian.GET("/kelas-binaan", allow(model.RoleDosenWali), params.PerwalianHandler.GetKelasBinaan)
				perwalian.GET("/recap", allow(model.RoleKaprodi), params.PerwalianHandler.GetRecap)
			}
		}

		// Beasiswa & Jam Karya Mahasiswa (Protected)
		if params.BeasiswaHandler != nil {
			beasiswa := api.Group("/beasiswa")
			beasiswa.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate), resolveStudent)
			beasiswa.Use(affairsBody, middleware.AuditTrail("beasiswa", affairsAudit))
			{
				beasiswa.GET("/recipients", allow(model.RoleMahasiswa, model.RoleAdminProdi, model.RoleKaprodi, model.RoleDosenVerifikator), params.BeasiswaHandler.GetRecipients)
				beasiswa.POST("/recipients", allow(model.RoleAdminProdi), params.BeasiswaHandler.CreateRecipient)
				beasiswa.PATCH("/recipients/:id/status", allow(model.RoleAdminProdi), params.BeasiswaHandler.UpdateRecipientStatus)
				beasiswa.PATCH("/recipients/:id/verifikator", allow(model.RoleKaprodi), params.BeasiswaHandler.AssignVerifier)
				// Pilihan dosen hanya akun yang sudah berperan Dosen Verifikator.
				beasiswa.GET("/verifikator", allow(model.RoleAdminProdi, model.RoleKaprodi), params.BeasiswaHandler.GetVerifierOptions)
				beasiswa.GET("/logs", allow(model.RoleMahasiswa, model.RoleAdminProdi, model.RoleKaprodi, model.RoleDosenVerifikator), params.BeasiswaHandler.GetWorkLogs)
				beasiswa.POST("/logs", allow(model.RoleMahasiswa), params.BeasiswaHandler.CreateWorkLog)
				beasiswa.PUT("/logs/:id", allow(model.RoleMahasiswa), params.BeasiswaHandler.UpdateWorkLog)
				beasiswa.POST("/logs/:id/verify", allow(model.RoleDosenVerifikator), resolveActor, params.BeasiswaHandler.VerifyWorkLog)
				beasiswa.GET("/recap", allow(model.RoleAdminProdi, model.RoleKaprodi, model.RoleDosenVerifikator), params.BeasiswaHandler.GetRecap)
			}
		}

		// Pelanggaran & Jam Sanksi Sosial (Protected + Strict FR-12 Admin Prodi Block)
		if params.PelanggaranHandler != nil {
			pelanggaran := api.Group("/pelanggaran")
			pelanggaran.Use(
				middleware.AuthMiddleware(params.AuthHandler.Authenticate),
				middleware.DenyRoleWithMessage(model.RoleAdminProdi, "Akses ditolak: Admin Prodi tidak diperbolehkan mengakses data pelanggaran mahasiswa"),
				resolveStudent,
			)
			pelanggaran.Use(affairsBody, middleware.AuditTrail("pelanggaran", params.AuditSink))
			{
				pelanggaran.GET("", allow(model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator, model.RoleMahasiswa), params.PelanggaranHandler.GetViolations)
				pelanggaran.POST("", allow(model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator), resolveActor, params.PelanggaranHandler.CreateViolation)
				// Pilihan dosen hanya akun yang sudah berperan Dosen Verifikator / Dosen Wali.
				pelanggaran.GET("/dosen", allow(model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator), params.PelanggaranHandler.GetDosenOptions)
				pelanggaran.PATCH("/:id/penugasan", allow(model.RoleKaprodi), params.PelanggaranHandler.UpdateAssignment)
				pelanggaran.GET("/sanctions", allow(model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator, model.RoleMahasiswa), params.PelanggaranHandler.GetSanctionLogs)
				// Log pelaksanaan sanksi hanya dikirim mahasiswa pemilik kasus; dosen yang
				// memverifikasi tidak boleh mengisi log lalu menyetujuinya sendiri.
				pelanggaran.POST("/sanctions", allow(model.RoleMahasiswa), params.PelanggaranHandler.CreateSanctionLog)
				pelanggaran.POST("/sanctions/:id/verify", allow(model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleKaprodi), resolveActor, params.PelanggaranHandler.VerifySanctionLog)
				pelanggaran.GET("/retention-logs", allow(model.RoleKaprodi, model.RoleDosenVerifikator), params.PelanggaranHandler.GetRetentionLogs)
				pelanggaran.POST("/retention-purge", allow(model.RoleKaprodi), resolveActor, params.PelanggaranHandler.PurgeInactiveStudent)
			}
		}

		// Unit Kegiatan Mahasiswa / UKM (Protected)
		if params.UkmHandler != nil {
			ukmReaders := []model.Role{model.RoleMahasiswa, model.RoleKetuaKelas, model.RoleAdminProdi, model.RoleDosenPembina, model.RoleDosen, model.RoleKaprodi}
			ukm := api.Group("/ukm")
			ukm.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			ukm.Use(affairsBody, middleware.AuditTrail("ukm", params.AuditSink))
			{
				ukm.GET("/directories", params.UkmHandler.GetDirectories)
				ukm.POST("/directories", allow(model.RoleAdminProdi, model.RoleKaprodi), params.UkmHandler.CreateDirectory)
				// Pilihan dosen hanya akun yang sudah berperan Dosen Pembina.
				ukm.GET("/pembina", allow(model.RoleAdminProdi, model.RoleKaprodi), params.UkmHandler.GetPembinaOptions)
				ukm.PUT("/directories/:id", allow(model.RoleAdminProdi, model.RoleDosenPembina, model.RoleKaprodi), params.UkmHandler.UpdateDirectory)
				// Data keanggotaan bersifat pribadi: mahasiswa hanya melihat/mendaftarkan dirinya sendiri.
				ukm.GET("/memberships", allow(ukmReaders...), resolveStudent, params.UkmHandler.GetMemberships)
				ukm.POST("/memberships", allow(model.RoleMahasiswa, model.RoleAdminProdi, model.RoleDosenPembina, model.RoleKaprodi), resolveStudent, params.UkmHandler.CreateMembership)
				ukm.POST("/memberships/:id/verify", allow(model.RoleDosenPembina, model.RoleKaprodi), resolveActor, params.UkmHandler.VerifyMembership)
				ukm.GET("/recap", allow(ukmReaders...), params.UkmHandler.GetRecap)
			}
		}

		// Program Kerja Himpunan (Protected — Verifikasi & Pengesahan Langsung Oleh Kaprodi)
		if params.HimpunanHandler != nil {
			himpunanReaders := allow(model.RolePengurusHimpunan, model.RoleHimpunan, model.RoleKaprodi)
			himpunan := api.Group("/himpunan")
			himpunan.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			himpunan.Use(affairsBody, middleware.AuditTrail("himpunan", params.AuditSink))
			{
				// Pemisahan tugas: Pengurus Himpunan menyusun & mengajukan, Kaprodi
				// hanya memverifikasi/mengesahkan (tidak mengajukan sendiri).
				himpunanSubmitters := allow(model.RolePengurusHimpunan, model.RoleHimpunan)
				himpunan.GET("/prokers", himpunanReaders, params.HimpunanHandler.GetProkers)
				himpunan.POST("/prokers", himpunanSubmitters, params.HimpunanHandler.CreateProker)
				himpunan.GET("/proposals", himpunanReaders, params.HimpunanHandler.GetProposals)
				himpunan.POST("/proposals", himpunanSubmitters, params.HimpunanHandler.CreateProposal)
				himpunan.PUT("/proposals/:id/revise", himpunanSubmitters, params.HimpunanHandler.ReviseProposal)
				himpunan.POST("/proposals/:id/verify", allow(model.RoleKaprodi), resolveActor, params.HimpunanHandler.VerifyProposal)
				himpunan.GET("/lpjs", himpunanReaders, params.HimpunanHandler.GetLpjs)
				himpunan.POST("/lpjs", himpunanSubmitters, params.HimpunanHandler.CreateLpj)
				himpunan.PUT("/lpjs/:id/revise", himpunanSubmitters, params.HimpunanHandler.ReviseLpj)
				himpunan.POST("/lpjs/:id/verify", allow(model.RoleKaprodi), resolveActor, params.HimpunanHandler.VerifyLpj)
				himpunan.GET("/analysis", himpunanReaders, params.HimpunanHandler.GetAnalysis)
			}
		}

		// Sertifikat Bahasa & Profesi (Protected)
		if params.SertifikatHandler != nil {
			sertifikat := api.Group("/sertifikat")
			sertifikat.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate), resolveStudent)
			sertifikat.Use(affairsBody, middleware.AuditTrail("sertifikat", params.AuditSink))
			{
				// Sertifikat berisi data pribadi: hanya pemilik (dibatasi ke NIM-nya),
				// verifikator, dan pengelola prodi.
				certificateReaders := allow(model.RoleMahasiswa, model.RoleKetuaKelas, model.RoleDosen, model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleAdminProdi, model.RoleKaprodi)
				// Sertifikat diunggah & diperbaiki oleh mahasiswa pemiliknya sendiri;
				// verifikator tidak boleh mengubah isi lalu memverifikasinya.
				certificateWriters := allow(model.RoleMahasiswa)
				// Verifikator selaras SKPL FR-23 s.d. FR-25 (lihat halaman Sertifikat).
				certificateVerifiers := allow(model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleDosen, model.RoleKaprodi)
				// Pengingat masa berlaku dikirim dari halaman Rekap & Masa Berlaku.
				certificateReminders := allow(model.RoleKaprodi, model.RoleDosenVerifikator, model.RoleDosen, model.RoleAdminProdi)
				sertifikat.GET("", certificateReaders, params.SertifikatHandler.GetCertificates)
				sertifikat.POST("", certificateWriters, params.SertifikatHandler.CreateCertificate)
				sertifikat.GET("/recap", certificateReaders, params.SertifikatHandler.GetRecap)
				sertifikat.PUT("/:id", certificateWriters, params.SertifikatHandler.UpdateCertificate)
				sertifikat.DELETE("/:id", certificateWriters, params.SertifikatHandler.DeleteCertificate)
				sertifikat.POST("/:id/verify", certificateVerifiers, resolveActor, params.SertifikatHandler.VerifyCertificate)
				sertifikat.POST("/:id/pengingat", certificateReminders, params.SertifikatHandler.SendExpiryReminder)
			}
		}

		// Cross-Module: Dashboard Stats & Notifications (Protected)
		if params.DashboardHandler != nil {
			dash := api.Group("/dashboard")
			dash.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			{
				dash.GET("/stats", allow(
					model.RoleKaprodi,
					model.RoleGKM,
					model.RoleAdminProdi,
					model.RoleDosen,
					model.RoleDosenVerifikator,
					model.RoleDosenWali,
					model.RoleDosenPembina,
					model.RoleKoordKP_PSI_PDLK,
					model.RoleKoordKP,
					model.RoleKoordPSI,
					model.RoleKoordPDLK,
					model.RolePengelolaAduan,
					model.RolePetugasKekerasan,
				), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.DashboardHandler.GetDashboardStats }))
			}

			// Beranda membaca satu peran per permintaan supaya aturan akses database tetap berlaku
			// untuk peran itu. Peran harus benar-benar dipegang akun yang login.
			overview := api.Group("/dashboard/overview", middleware.AuthMiddleware(params.AuthHandler.Authenticate), middleware.AsHeldRole())
			{
				overview.GET("", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.DashboardHandler.GetOverview }))
				if params.StudentAffairsDashboard != nil {
					overview.GET("/student-affairs", resolveStudent, params.StudentAffairsDashboard.GetOverview)
				}
			}

			// ubah tabel rekap yang sedang dilihat (lingkup milik sendiri) menjadi .xlsx/.pdf.
			exports := api.Group("/exports")
			exports.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			{
				exports.POST("/render", handler.RenderExport)
			}

			// Sama seperti beranda: satu peran per permintaan.
			notifs := api.Group("/notifications", middleware.AuthMiddleware(params.AuthHandler.Authenticate), middleware.AsHeldRole())
			{
				notifs.GET("", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.DashboardHandler.GetNotifications }))
				if params.StudentAffairsDashboard != nil {
					notifs.GET("/student-affairs", resolveStudent, params.StudentAffairsDashboard.GetNotifications)
				}
			}
		}

		// Admin & System Settings (Protected)
		if params.AdminHandler != nil {
			admin := api.Group("/admin")
			admin.Use(middleware.AuthMiddleware(params.AuthHandler.Authenticate))
			{
				admin.GET("/settings", params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.GetSettings }))
				admin.PUT("/settings/:key", allow(model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.UpdateSetting }))
				admin.GET("/user-roles", allow(model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.GetUserRoles }))
				admin.POST("/user-roles", allow(model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.AssignUserRole }))
				admin.DELETE("/user-roles/:id", allow(model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.RevokeUserRole }))
				admin.GET("/accounts", allow(model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.ListAccounts }))
				admin.PUT("/accounts/:id/roles", allow(model.RoleKaprodi, model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.SetAccountRoles }))
				admin.PUT("/kaprodi", allow(model.RoleAdminProdi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.ReplaceKaprodi }))
				// lihat audit log hanya Kaprodi (KP).
				admin.GET("/audit-logs", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.GetAuditLogs }))
				admin.POST("/scheduler/run", allow(model.RoleKaprodi), params.serve(func(p *RouterParams) gin.HandlerFunc { return p.AdminHandler.RunScheduler }))
			}
		}
	}

	return r
}
