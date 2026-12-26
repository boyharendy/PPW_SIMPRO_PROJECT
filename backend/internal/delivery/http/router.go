package http

import (
	"github.com/gin-gonic/gin"
	"simpro-backend/internal/config"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type RouterParams struct {
	Config             *config.Config
	AuthHandler        *handler.AuthHandler
	UserHandler        *handler.UserHandler
	HealthHandler      *handler.HealthHandler
	ReferenceHandler   *handler.ReferenceHandler
	PerwalianHandler   *handler.PerwalianHandler
	BeasiswaHandler    *handler.BeasiswaHandler
	PelanggaranHandler *handler.PelanggaranHandler
	UkmHandler         *handler.UkmHandler
	HimpunanHandler    *handler.HimpunanHandler
	SertifikatHandler  *handler.SertifikatHandler
	SurveyHandler      *handler.SurveyHandler
	ComplaintHandler   *handler.ComplaintHandler
	PublicationHandler *handler.PublicationHandler
	TripHandler        *handler.TripHandler
	RkaHandler         *handler.RkaHandler
	RpsHandler         *handler.RpsHandler
	EvaluationHandler  *handler.EvaluationHandler
	DashboardHandler   *handler.DashboardHandler
	// StudentDirectory memetakan akun login ke NIM untuk membatasi peran
	// mahasiswa ke datanya sendiri (Modul 1–6). Bila nil, permintaan dari
	// peran mahasiswa ditolak (fail closed).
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

	r := gin.Default()

	// Apply CORS
	r.Use(middleware.CORSMiddleware(params.Config.FrontendURL))

	resolveStudent := middleware.ResolveStudentIdentity(studentLookup(params.StudentDirectory))
	// Nama verifikator/Kaprodi diambil dari akun, bukan isian form.
	resolveActor := middleware.ResolveActorName(nameLookup(params.StudentDirectory))

	// API Group
	api := r.Group(params.Config.APIPrefix)
	{
		// Public Endpoints
		api.GET("/health", params.HealthHandler.Health)

		// Public Routes (No Auth Required)
		if params.ComplaintHandler != nil {
			pubComplaints := api.Group("/public/complaints")
			{
				pubComplaints.POST("", params.ComplaintHandler.CreatePublicComplaint)
				pubComplaints.GET("/:ticket", params.ComplaintHandler.GetPublicComplaint)
				pubComplaints.POST("/:ticket/messages", params.ComplaintHandler.AddPublicMessage)
			}
		}

		if params.SurveyHandler != nil {
			pubSurveys := api.Group("/public/surveys")
			{
				pubSurveys.GET("/:token", params.SurveyHandler.GetPublicSurvey)
				pubSurveys.POST("/:token/submit", params.SurveyHandler.SubmitPublicResponse)
			}
		}

		// Auth Routes
		auth := api.Group("/auth")
		{
			auth.POST("/login", params.AuthHandler.Login)
			auth.POST("/register", params.AuthHandler.Register)
			auth.POST("/refresh", params.AuthHandler.RefreshToken)
			auth.POST("/logout", params.AuthHandler.Logout)

			// Protected Auth Routes
			authProtected := auth.Group("")
			authProtected.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				authProtected.GET("/me", params.AuthHandler.Me)
				authProtected.POST("/switch-role", params.AuthHandler.SwitchRole)
			}
		}

		// User Routes (Protected)
		users := api.Group("/users")
		users.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
		{
			// Pengelolaan akun hanya untuk Kaprodi & Admin Prodi (halaman Pengaturan Peran).
			userAdmins := middleware.RequireRole(model.RoleKaprodi, model.RoleAdminProdi)
			users.GET("", userAdmins, params.UserHandler.GetUsers)
			users.POST("", userAdmins, params.UserHandler.CreateUser)
			users.GET("/roles", params.UserHandler.GetRoles)
			users.GET("/:id", userAdmins, params.UserHandler.GetUserByID)
			users.PUT("/:id", userAdmins, params.UserHandler.UpdateUser)
			users.DELETE("/:id", userAdmins, params.UserHandler.DeleteUser)
		}

		// Reference Data Routes (Protected)
		if params.ReferenceHandler != nil {
			ref := api.Group("/ref")
			ref.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				ref.GET("/academic-periods", params.ReferenceHandler.GetAcademicPeriods)
				ref.GET("/courses", params.ReferenceHandler.GetCourses)
				ref.GET("/course-classes", params.ReferenceHandler.GetCourseClasses)
				ref.GET("/partners", params.ReferenceHandler.GetPartners)
			}
		}

		// Modul 1: Laporan Perwalian (Protected)
		if params.PerwalianHandler != nil {
			perwalian := api.Group("/perwalian")
			perwalian.Use(middleware.AuthMiddleware(params.Config.JWTSecret), resolveStudent)
			{
				perwalian.GET("/kelas", middleware.RequireRole(model.RoleKetuaKelas, model.RoleDosenWali, model.RoleKaprodi, model.RoleAdminProdi), params.PerwalianHandler.GetClassReports)
				perwalian.POST("/kelas", middleware.RequireRole(model.RoleKetuaKelas), params.PerwalianHandler.CreateClassReport)
				perwalian.PUT("/kelas/:id", middleware.RequireRole(model.RoleKetuaKelas), params.PerwalianHandler.UpdateClassReport)
				perwalian.PATCH("/kelas/:id/verify", middleware.RequireRole(model.RoleDosenWali), resolveActor, params.PerwalianHandler.VerifyClassReport)
				perwalian.GET("/sesi", middleware.RequireRole(model.RoleDosenWali, model.RoleKaprodi, model.RoleAdminProdi), params.PerwalianHandler.GetAdvisorSessions)
				perwalian.POST("/sesi", middleware.RequireRole(model.RoleDosenWali), resolveActor, params.PerwalianHandler.CreateAdvisorSession)
				perwalian.GET("/recap", middleware.RequireRole(model.RoleKaprodi, model.RoleDosenWali, model.RoleAdminProdi), params.PerwalianHandler.GetRecap)
			}
		}

		// Modul 2: Beasiswa & Jam Karya Mahasiswa (Protected)
		if params.BeasiswaHandler != nil {
			beasiswa := api.Group("/beasiswa")
			beasiswa.Use(middleware.AuthMiddleware(params.Config.JWTSecret), resolveStudent)
			{
				beasiswa.GET("/recipients", middleware.RequireRole(model.RoleMahasiswa, model.RoleAdminProdi, model.RoleKaprodi, model.RoleDosenVerifikator), params.BeasiswaHandler.GetRecipients)
				beasiswa.POST("/recipients", middleware.RequireRole(model.RoleAdminProdi, model.RoleKaprodi), params.BeasiswaHandler.CreateRecipient)
				beasiswa.PATCH("/recipients/:id/status", middleware.RequireRole(model.RoleAdminProdi, model.RoleKaprodi), params.BeasiswaHandler.UpdateRecipientStatus)
				beasiswa.GET("/logs", middleware.RequireRole(model.RoleMahasiswa, model.RoleAdminProdi, model.RoleKaprodi, model.RoleDosenVerifikator), params.BeasiswaHandler.GetWorkLogs)
				beasiswa.POST("/logs", middleware.RequireRole(model.RoleMahasiswa), params.BeasiswaHandler.CreateWorkLog)
				beasiswa.PUT("/logs/:id", middleware.RequireRole(model.RoleMahasiswa), params.BeasiswaHandler.UpdateWorkLog)
				beasiswa.POST("/logs/:id/verify", middleware.RequireRole(model.RoleDosenVerifikator, model.RoleKaprodi), resolveActor, params.BeasiswaHandler.VerifyWorkLog)
				beasiswa.GET("/recap", middleware.RequireRole(model.RoleAdminProdi, model.RoleKaprodi, model.RoleDosenVerifikator), params.BeasiswaHandler.GetRecap)
			}
		}

		// Modul 3: Pelanggaran & Jam Sanksi Sosial (Protected + Strict FR-12 Admin Prodi Block)
		if params.PelanggaranHandler != nil {
			pelanggaran := api.Group("/pelanggaran")
			pelanggaran.Use(
				middleware.AuthMiddleware(params.Config.JWTSecret),
				middleware.DenyRoleWithMessage(model.RoleAdminProdi, "Akses ditolak: Admin Prodi tidak diperbolehkan mengakses data pelanggaran mahasiswa"),
				resolveStudent,
			)
			{
				pelanggaran.GET("", middleware.RequireRole(model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator, model.RoleMahasiswa), params.PelanggaranHandler.GetViolations)
				pelanggaran.POST("", middleware.RequireRole(model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator), params.PelanggaranHandler.CreateViolation)
				pelanggaran.GET("/sanctions", middleware.RequireRole(model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator, model.RoleMahasiswa), params.PelanggaranHandler.GetSanctionLogs)
				pelanggaran.POST("/sanctions", middleware.RequireRole(model.RoleMahasiswa, model.RoleKaprodi, model.RoleDosen, model.RoleDosenWali, model.RoleDosenVerifikator), params.PelanggaranHandler.CreateSanctionLog)
				pelanggaran.POST("/sanctions/:id/verify", middleware.RequireRole(model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleKaprodi), resolveActor, params.PelanggaranHandler.VerifySanctionLog)
				pelanggaran.GET("/retention-logs", middleware.RequireRole(model.RoleKaprodi, model.RoleDosenVerifikator), params.PelanggaranHandler.GetRetentionLogs)
				pelanggaran.POST("/retention-purge", middleware.RequireRole(model.RoleKaprodi), resolveActor, params.PelanggaranHandler.PurgeInactiveStudent)
			}
		}

		// Modul 4: Unit Kegiatan Mahasiswa / UKM (Protected)
		if params.UkmHandler != nil {
			ukm := api.Group("/ukm")
			ukm.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				ukm.GET("/directories", params.UkmHandler.GetDirectories)
				ukm.POST("/directories", middleware.RequireRole(model.RoleAdminProdi, model.RoleKaprodi), params.UkmHandler.CreateDirectory)
				ukm.PUT("/directories/:id", middleware.RequireRole(model.RoleAdminProdi, model.RoleDosenPembina, model.RoleKaprodi), params.UkmHandler.UpdateDirectory)
				// Data keanggotaan bersifat pribadi: mahasiswa hanya melihat/mendaftarkan dirinya sendiri.
				ukm.GET("/memberships", middleware.RequireRole(model.RoleMahasiswa, model.RoleKetuaKelas, model.RoleDosenPembina, model.RoleDosen, model.RoleAdminProdi, model.RoleKaprodi), resolveStudent, params.UkmHandler.GetMemberships)
				ukm.POST("/memberships", middleware.RequireRole(model.RoleMahasiswa, model.RoleAdminProdi, model.RoleDosenPembina, model.RoleKaprodi), resolveStudent, params.UkmHandler.CreateMembership)
				ukm.POST("/memberships/:id/verify", middleware.RequireRole(model.RoleDosenPembina, model.RoleKaprodi), resolveActor, params.UkmHandler.VerifyMembership)
				ukm.GET("/recap", params.UkmHandler.GetRecap)
			}
		}

		// Modul 5: Program Kerja Himpunan (Protected — Verifikasi & Pengesahan Langsung Oleh Kaprodi)
		if params.HimpunanHandler != nil {
			himpunan := api.Group("/himpunan")
			himpunan.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				// Pemisahan tugas: Pengurus Himpunan menyusun & mengajukan, Kaprodi
				// hanya memverifikasi/mengesahkan (tidak mengajukan sendiri).
				himpunanSubmitters := middleware.RequireRole(model.RolePengurusHimpunan, model.RoleHimpunan)
				himpunan.GET("/prokers", params.HimpunanHandler.GetProkers)
				himpunan.POST("/prokers", himpunanSubmitters, params.HimpunanHandler.CreateProker)
				himpunan.GET("/proposals", params.HimpunanHandler.GetProposals)
				himpunan.POST("/proposals", himpunanSubmitters, params.HimpunanHandler.CreateProposal)
				himpunan.PUT("/proposals/:id/revise", himpunanSubmitters, params.HimpunanHandler.ReviseProposal)
				himpunan.POST("/proposals/:id/verify", middleware.RequireRole(model.RoleKaprodi), resolveActor, params.HimpunanHandler.VerifyProposal)
				himpunan.GET("/lpjs", params.HimpunanHandler.GetLpjs)
				himpunan.POST("/lpjs", himpunanSubmitters, params.HimpunanHandler.CreateLpj)
				himpunan.PUT("/lpjs/:id/revise", himpunanSubmitters, params.HimpunanHandler.ReviseLpj)
				himpunan.POST("/lpjs/:id/verify", middleware.RequireRole(model.RoleKaprodi), resolveActor, params.HimpunanHandler.VerifyLpj)
				himpunan.GET("/analysis", params.HimpunanHandler.GetAnalysis)
			}
		}

		// Modul 6: Sertifikat Bahasa & Profesi (Protected)
		if params.SertifikatHandler != nil {
			sertifikat := api.Group("/sertifikat")
			sertifikat.Use(middleware.AuthMiddleware(params.Config.JWTSecret), resolveStudent)
			{
				// Sertifikat diunggah & diperbaiki oleh mahasiswa pemiliknya sendiri;
				// verifikator tidak boleh mengubah isi lalu memverifikasinya.
				certificateWriters := middleware.RequireRole(model.RoleMahasiswa)
				// Verifikator selaras SKPL FR-23 s.d. FR-25 (lihat halaman Sertifikat).
				certificateVerifiers := middleware.RequireRole(model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleDosen, model.RoleKaprodi)
				// Sertifikat berisi data pribadi: hanya pemilik (dibatasi ke NIM-nya),
				// verifikator, dan pengelola prodi.
				sertifikat.GET("", middleware.RequireRole(model.RoleMahasiswa, model.RoleKetuaKelas, model.RoleDosen, model.RoleDosenVerifikator, model.RoleDosenWali, model.RoleKaprodi, model.RoleAdminProdi), params.SertifikatHandler.GetCertificates)
				sertifikat.POST("", certificateWriters, params.SertifikatHandler.CreateCertificate)
				sertifikat.GET("/recap", params.SertifikatHandler.GetRecap)
				sertifikat.PUT("/:id", certificateWriters, params.SertifikatHandler.UpdateCertificate)
				sertifikat.DELETE("/:id", certificateWriters, params.SertifikatHandler.DeleteCertificate)
				sertifikat.POST("/:id/verify", certificateVerifiers, resolveActor, params.SertifikatHandler.VerifyCertificate)
			}
		}

		// Modul 7: Kepuasan Mitra (Protected)
		if params.SurveyHandler != nil {
			surveys := api.Group("/surveys")
			surveys.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				surveys.GET("", params.SurveyHandler.GetSurveys)
				surveys.POST("", params.SurveyHandler.CreateSurvey)
				surveys.POST("/invitations", params.SurveyHandler.CreateInvitation)
				surveys.GET("/:id", params.SurveyHandler.GetSurveyByID)
				surveys.PUT("/:id", params.SurveyHandler.UpdateSurvey)
				surveys.DELETE("/:id", params.SurveyHandler.DeleteSurvey)
				surveys.GET("/:id/recap", params.SurveyHandler.GetRecap)
			}
		}

		// Modul 13: Layanan Aduan (Protected)
		if params.ComplaintHandler != nil {
			complaints := api.Group("/complaints")
			complaints.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				complaints.GET("", params.ComplaintHandler.GetComplaints)
				complaints.GET("/recap", params.ComplaintHandler.GetRecap)
				complaints.GET("/:id", params.ComplaintHandler.GetComplaintByID)
				complaints.PATCH("/:id/status", params.ComplaintHandler.UpdateStatus)
				complaints.POST("/:id/messages", params.ComplaintHandler.AddInternalMessage)
				complaints.POST("/:id/dispositions", params.ComplaintHandler.AddDisposition)
			}
		}

		// Modul 8: Publikasi Ilmiah (Protected)
		if params.PublicationHandler != nil {
			pubs := api.Group("/publications")
			pubs.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				pubs.GET("", params.PublicationHandler.GetPublications)
				pubs.POST("", params.PublicationHandler.CreatePublication)
				pubs.GET("/recap", params.PublicationHandler.GetRecap)
				pubs.GET("/:id", params.PublicationHandler.GetPublicationByID)
				pubs.PUT("/:id", params.PublicationHandler.UpdatePublication)
				pubs.DELETE("/:id", params.PublicationHandler.DeletePublication)
				pubs.POST("/:id/submit", params.PublicationHandler.SubmitPublication)
				pubs.POST("/:id/verify", params.PublicationHandler.VerifyPublication)
				pubs.POST("/:id/reviews", params.PublicationHandler.AddReview)
			}
		}

		// Modul 9: Perjalanan Dinas (Protected)
		if params.TripHandler != nil {
			trips := api.Group("/trips")
			trips.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				trips.GET("", params.TripHandler.GetTrips)
				trips.POST("", params.TripHandler.CreateTrip)
				trips.GET("/recap", params.TripHandler.GetRecap)
				trips.GET("/:id", params.TripHandler.GetTripByID)
				trips.PUT("/:id", params.TripHandler.UpdateTrip)
				trips.DELETE("/:id", params.TripHandler.DeleteTrip)
				trips.POST("/:id/submit", params.TripHandler.SubmitTrip)
				trips.POST("/:id/approve", params.TripHandler.ApproveTrip)
				trips.POST("/:id/report", params.TripHandler.SubmitReport)
			}
		}

		// Modul 10: RKA Prodi (Protected)
		if params.RkaHandler != nil {
			rka := api.Group("/rka")
			rka.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				rka.GET("", params.RkaHandler.GetRkaList)
				rka.POST("", params.RkaHandler.CreateRka)
				rka.GET("/:tahun", params.RkaHandler.GetRkaByYear)
				rka.PUT("/:tahun", params.RkaHandler.UpdateRka)
				rka.POST("/:tahun/realizations", params.RkaHandler.AddRealization)
				rka.GET("/:tahun/serapan", params.RkaHandler.GetSerapan)
			}
		}

		// Modul 11: Review RPS (Protected)
		if params.RpsHandler != nil {
			rps := api.Group("/rps")
			rps.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				rps.GET("", params.RpsHandler.GetSubmissions)
				rps.POST("", params.RpsHandler.CreateSubmission)
				rps.GET("/recap", params.RpsHandler.GetRecap)
				rps.GET("/:id", params.RpsHandler.GetSubmissionByID)
				rps.POST("/:id/submit", params.RpsHandler.SubmitForReview)
				rps.POST("/:id/review", params.RpsHandler.ReviewSubmission)
				rps.POST("/:id/ratify", params.RpsHandler.RatifySubmission)
			}
		}

		// Modul 12: Post Evaluasi Perkuliahan (Protected)
		if params.EvaluationHandler != nil {
			evals := api.Group("/evaluations")
			evals.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				evals.GET("", params.EvaluationHandler.GetEvaluations)
				evals.POST("", params.EvaluationHandler.SaveEvaluation)
				evals.GET("/recap", params.EvaluationHandler.GetRecap)
				evals.GET("/class/:classId", params.EvaluationHandler.GetEvaluationByClass)
				evals.POST("/class/:classId/submit", params.EvaluationHandler.SubmitEvaluation)
			}
		}

		// Cross-Module: Dashboard Stats & Notifications (Protected)
		if params.DashboardHandler != nil {
			dash := api.Group("/dashboard")
			dash.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				dash.GET("/stats", params.DashboardHandler.GetDashboardStats)
			}

			notifs := api.Group("/notifications")
			notifs.Use(middleware.AuthMiddleware(params.Config.JWTSecret))
			{
				notifs.GET("", params.DashboardHandler.GetNotifications)
				notifs.PATCH("/:id/read", params.DashboardHandler.MarkNotificationRead)
			}
		}
	}

	return r
}
