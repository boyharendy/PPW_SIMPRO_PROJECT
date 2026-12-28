package main

import (
	"context"
	"errors"
	"fmt"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"log"
	"net"
	"net/http"
	"simpro-backend/internal/config"
	"simpro-backend/internal/database"
	delivery "simpro-backend/internal/delivery/http"
	"simpro-backend/internal/delivery/http/handler"
	"simpro-backend/internal/identity"
	"simpro-backend/internal/mailer"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/internal/scheduler"
	"simpro-backend/internal/storage"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/permit"
	"time"
)

type repos struct {
	users      repository.UserRepository
	ref        repository.ReferenceRepository
	surveys    repository.SurveyRepository
	complaints repository.ComplaintRepository
	pubs       repository.PublicationRepository
	trips      repository.TripRepository
	rka        repository.RkaRepository
	rps        repository.RpsRepository
	eval       repository.EvaluationRepository
	files      repository.AttachmentRepository
	admin      repository.AdminRepository
	concurrent bool // beberapa pembacaan boleh berjalan bersamaan
}

func fromStore(store database.Store) repos {
	return repos{
		users:      repository.NewSupabaseUserRepository(store),
		ref:        repository.NewSupabaseReferenceRepository(store),
		surveys:    repository.NewSupabaseSurveyRepository(store),
		complaints: repository.NewSupabaseComplaintRepository(store),
		pubs:       repository.NewSupabasePublicationRepository(store),
		trips:      repository.NewSupabaseTripRepository(store),
		rka:        repository.NewSupabaseRkaRepository(store),
		rps:        repository.NewSupabaseRpsRepository(store),
		eval:       repository.NewSupabaseEvaluationRepository(store),
		files:      repository.NewSupabaseAttachmentRepository(store),
		admin:      repository.NewSupabaseAdminRepository(store),
		concurrent: database.ConcurrentReads(store),
	}
}
func memory() repos {
	users := repository.NewMemoryUserRepository()
	admin := repository.NewLinkedMemoryAdminRepository(users)
	return repos{
		users:      users,
		ref:        repository.NewMemoryReferenceRepository(),
		surveys:    repository.NewMemorySurveyRepository(),
		complaints: repository.NewMemoryComplaintRepository(admin),
		pubs:       repository.NewMemoryPublicationRepository(),
		trips:      repository.NewMemoryTripRepository(),
		rka:        repository.NewMemoryRkaRepository(),
		rps:        repository.NewMemoryRpsRepository(),
		eval:       repository.NewMemoryEvaluationRepository(),
		files:      repository.NewMemoryAttachmentRepository(),
		admin:      admin,
	}
}

type application struct {
	cfg     *config.Config
	permits *permit.PermitManager
	objects storage.Objects
	auth    *handler.AuthHandler
	jobs    scheduler.Scheduler
}

func (a application) handlers(ctx context.Context, r repos, rollback func(func())) delivery.RouterParams {
	complaints := usecase.NewSecureComplaints(r.complaints, a.permits, []byte(a.cfg.TicketPepper), r.ref)
	files := usecase.NewPrivateAttachments(ctx, r.files, r.admin, a.objects, rollback)
	surveys := handler.NewSurveyHandler(usecase.NewSurveyUsecase(r.surveys, r.admin))
	surveys.Partners = r.ref
	return delivery.RouterParams{Config: a.cfg, AuthHandler: a.auth, HealthHandler: handler.NewHealthHandler(a.cfg),
		UserHandler: handler.NewUserHandler(usecase.NewUserUsecase(r.users)), ReferenceHandler: handler.NewReferenceHandler(r.ref, r.eval),
		ComplaintHandler: handler.NewComplaintHandler(complaints, files), AttachmentHandler: handler.NewAttachmentHandler(files, r.attachmentAccess),
		PublicationHandler: handler.NewPublicationHandler(usecase.NewPublicationUsecase(r.pubs, r.ref)), TripHandler: handler.NewTripHandler(usecase.NewConfiguredTripUsecase(r.trips, r.rka, r.admin), files),
		RpsHandler: handler.NewRpsHandler(usecase.NewCheckedRpsUsecase(r.rps, r.eval, r.ref)), EvaluationHandler: handler.NewEvaluationHandler(usecase.NewEvaluationUsecase(r.eval, r.ref)),
		RkaHandler: handler.NewRkaHandler(usecase.NewRkaUsecase(r.rka)), SurveyHandler: surveys,
		DashboardHandler: handler.NewDashboardHandler(r.surveys, r.pubs, r.trips, r.rka, r.rps, r.eval, r.complaints).WithReferences(r.ref, r.admin, r.concurrent), AdminHandler: handler.NewAdminHandler(usecase.NewAdminUsecase(r.admin, a.jobs))}
}
func (r repos) attachmentAccess(user *model.User, kind model.AttachmentEntityType, id string, write bool) bool {
	uid, role := user.ID, user.ActiveRole
	switch kind {
	case model.AttachmentEntityPublication:
		p, err := r.pubs.FindByID(id)
		return err == nil && ((!write && p.Visible(uid, role)) || (p.Author(uid) && p.StatusVerifikasi != "TERVERIFIKASI"))
	case model.AttachmentEntityBusinessTrip:
		t, err := r.trips.FindByID(id)
		return err == nil && (t.Participant(uid) || !write && (role == model.RoleAdminProdi || role == model.RoleKaprodi))
	case model.AttachmentEntityRps:
		s, err := r.rps.FindByID(id)
		return err == nil && (s.DosenPenyusunID == uid || s.Reviewer(uid) || !write && (role == model.RoleKaprodi || role == model.RoleGKM))
	case model.AttachmentEntityCourseEval:
		e, err := r.eval.FindByID(id)
		return err == nil && (e.DiisiOleh == uid || !write && (role == model.RoleKaprodi || role == model.RoleGKM))
	case model.AttachmentEntityRka:
		doc, err := r.rka.FindByID(id)
		return err == nil && doc != nil && (role == model.RoleKaprodi || role == model.RoleAdminProdi)
	case model.AttachmentEntityComplaint, model.AttachmentEntityComplaintMessage:
		if kind == model.AttachmentEntityComplaintMessage {
			m, err := r.complaints.MessageByID(id)
			if err != nil {
				return false
			}
			id = m.ComplaintID
		}
		c, err := r.complaints.FindByID(id)
		return err == nil && ((!c.IsSensitif && c.Assigned(uid)) || role == model.RolePetugasKekerasan || role == model.RolePengelolaAduan && (user.PenangananKekerasan || !c.IsSensitif) || role == model.RoleKaprodi && !c.IsSensitif)
	}
	return false
}

// connectDirect opens the PostgreSQL pools as simpro_runtime. An error means the
// caller may fall back to the Supabase REST API (unless SIMPRO_DB_MODE=direct).
func connectDirect(ctx context.Context, cfg *config.Config) (*pgxpool.Pool, *pgxpool.Pool, error) {
	if cfg.DBMode == "https" {
		return nil, nil, errors.New("SIMPRO_DB_MODE=https")
	}
	if cfg.DatabaseURL == "" {
		return nil, nil, errors.New("DATABASE_URL kosong")
	}
	pool, err := database.NewPostgresPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, nil, errors.New("koneksi PostgreSQL langsung gagal (port database tidak terjangkau atau kredensial salah)")
	}
	var safe bool
	err = pool.QueryRow(ctx, "SELECT current_user='simpro_runtime' AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolinherit) AND app.private_ready() FROM pg_roles WHERE rolname=current_user").Scan(&safe)
	if err != nil || !safe {
		pool.Close()
		return nil, nil, errors.New("login simpro_runtime atau migrasi keamanan belum siap")
	}
	jobs, err := database.NewJobPool(ctx, cfg.DatabaseURL)
	if err != nil {
		pool.Close()
		return nil, nil, errors.New("koneksi penjadwal gagal")
	}
	return pool, jobs, nil
}

// checkRest mencoba beberapa kali, karena sambungan pertama ke Supabase kadang lambat.
func checkRest(store *database.RestStore) (err error) {
	for attempt := 1; attempt <= 3; attempt++ {
		if _, err = store.Count("app_settings", nil); err == nil {
			return nil
		}
		log.Printf("Supabase belum menjawab (percobaan %d dari 3)", attempt)
		time.Sleep(time.Second)
	}
	return err
}

// withGmail mengaktifkan kode lewat email. Tanpa SMTP_USER dan SMTP_PASSWORD, login tetap berjalan.
func withGmail(cfg *config.Config, p *identity.Provider) *identity.Provider {
	if m := mailer.New(cfg.SMTPAddress, cfg.SMTPUser, cfg.SMTPPassword); m != nil {
		return p.WithGmail(cfg.SupabaseServiceKey, m)
	}
	log.Println("SMTP_USER atau SMTP_PASSWORD kosong: Gmail belum bisa dikaitkan ke akun")
	return p.WithGmail(cfg.SupabaseServiceKey, nil)
}

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
func run() error {
	cfg := config.LoadConfig()
	if err := cfg.Validate(); err != nil {
		return err
	}
	ctx := context.Background()
	app := application{cfg: cfg}
	var r repos
	var pool *pgxpool.Pool
	var local *storage.Memory
	var rest *database.RestStore
	if cfg.Local() && !cfg.LocalSupabase() {
		r = memory()
		if cfg.ServerEnv == "development" {
			seedPersonaRoles(r)
		}
		app.auth = handler.NewAuthHandler(usecase.NewAuthUsecase(r.users, cfg))
		app.permits = permit.NewPermitManager(cfg.PermitSecret)
		local = storage.NewMemory(cfg.APIPrefix)
		app.objects = local
	} else {
		direct, jobs, err := connectDirect(ctx, cfg)
		switch {
		case err == nil:
			pool = direct
			defer pool.Close()
			defer jobs.Close()
			r = fromStore(&database.TxStore{Ctx: ctx, Tx: jobs})
			app.auth = handler.NewCloudAuthHandler(withGmail(cfg, identity.New(cfg.SupabaseURL, cfg.SupabaseAnonKey, pool)))
			log.Println("Jalur database: PostgreSQL langsung")
		case cfg.DBMode == "direct":
			return err
		default:
			// Port database sering diblokir jaringan kampus/kos; REST API Supabase memakai HTTPS (443).
			log.Printf("Jalur database: REST API Supabase lewat HTTPS (%v)", err)
			rest = database.NewRestStore(database.NewSupabaseClient(cfg.SupabaseURL, cfg.SupabaseServiceKey))
			if err := checkRest(rest); err != nil {
				return fmt.Errorf("REST API Supabase belum bisa dipakai; periksa jaringan, kunci rahasia, dan migrasi enable_https_backend_access: %w", err)
			}
			r = fromStore(rest)
			app.auth = handler.NewCloudAuthHandler(withGmail(cfg, identity.NewREST(cfg.SupabaseURL, cfg.SupabaseAnonKey, rest)))
		}
		if cfg.RedisURL != "" {
			opts, err := redis.ParseURL(cfg.RedisURL)
			if err != nil {
				return errors.New("REDIS_URL tidak valid")
			}
			cache := redis.NewClient(opts)
			defer cache.Close()
			if err = cache.Ping(ctx).Err(); err != nil {
				return errors.New("layanan kuota anonim tidak tersedia")
			}
			app.permits = permit.NewShared(cfg.PermitSecret, cache)
		} else {
			log.Println("REDIS_URL kosong: kuota aduan anonim disimpan di memori proses ini (cukup untuk satu server)")
			app.permits = permit.NewPermitManager(cfg.PermitSecret)
		}
		app.objects = storage.NewSupabase(cfg.SupabaseURL, cfg.SupabaseServiceKey)
	}
	app.jobs = scheduler.NewScheduler(r.surveys, r.pubs, r.trips, r.rka, r.rps, r.eval, r.complaints, r.admin)
	app.jobs.Start()
	defer app.jobs.Stop()
	params := app.handlers(ctx, r, nil)
	params.Pool = pool
	params.Rest = rest
	newStudentAffairs(cfg, r.users).register(&params)
	// Modul 1 & 2 mencatat audit langsung dari backend Go (membawa actor_id & peran).
	params.StudentAffairsAuditSink = r.admin.LogAudit
	if pool == nil && rest == nil {
		// Mode lokal (in-memory) tidak punya trigger database → catat log audit di level aplikasi.
		params.AuditSink = r.admin.LogAudit
	}
	if pool != nil || rest != nil {
		params.Bind = func(store database.Scoped) delivery.RouterParams {
			return app.handlers(store.Context(), fromStore(store), store.OnRollback)
		}
	}
	router := delivery.SetupRouter(params)
	if local != nil {
		router.GET(cfg.APIPrefix+"/attachments/local/:key", func(c *gin.Context) {
			b, mime, ok := local.Open(c.Param("key"), c.Query("exp"), c.Query("sig"))
			if !ok {
				c.Status(404)
				return
			}
			c.Header("Cache-Control", "no-store")
			c.Header("X-Content-Type-Options", "nosniff")
			c.Header("Content-Disposition", "attachment")
			c.Data(200, mime, b)
		})
	}
	server := http.Server{Addr: net.JoinHostPort(cfg.ServerHost, cfg.ServerPort), Handler: router, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 90 * time.Second, IdleTimeout: 60 * time.Second}
	log.Printf("SIMPRO API berjalan dalam mode %s", cfg.ServerEnv)
	return server.ListenAndServe()
}
