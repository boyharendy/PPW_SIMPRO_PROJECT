package repository

import (
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
	"simpro-backend/pkg/parallel"
)

type ReferenceRepository interface {
	Lecturers() ([]model.Lecturer, error)
	Staff() ([]model.StaffMember, error)
	GetAcademicPeriods() ([]*model.AcademicPeriod, error)
	GetCourses() ([]*model.Course, error)
	GetCourseClasses() ([]*model.CourseClass, error)
	GetCourseClassByID(id string) (*model.CourseClass, error)
	GetPartners() ([]*model.PartnerInstitution, error)

	CreateAcademicPeriod(p *model.AcademicPeriod) (*model.AcademicPeriod, error)
	CreateCourse(c *model.Course) (*model.Course, error)
	CreateCourseClass(cc *model.CourseClass) (*model.CourseClass, error)
	DeleteCourseClass(id string) error
	CreatePartner(p *model.PartnerInstitution) (*model.PartnerInstitution, error)
	CreateLecturer(l *model.Lecturer) (*model.Lecturer, error)
}

// ------------------------------------------------------------
// Supabase Implementation
// ------------------------------------------------------------

// errDuplicateCourse dan errDuplicateClass dipakai kedua implementasi agar pesannya sama.
var (
	errDuplicateCourse = errors.New("kode mata kuliah sudah terdaftar; pilih mata kuliah itu dari daftar")
	errDuplicateClass  = errors.New("kelas dengan kode ini sudah ada untuk mata kuliah dan periode yang sama")
)

func validateCourse(c *model.Course) error {
	if c == nil || strings.TrimSpace(c.KodeMK) == "" || strings.TrimSpace(c.NamaMK) == "" {
		return errors.New("kode mata kuliah dan nama mata kuliah wajib diisi")
	}
	if c.SKS < 0 || c.SKS > 20 {
		return errors.New("SKS mata kuliah harus antara 1 dan 20")
	}
	return nil
}

func validateCourseClass(cc *model.CourseClass) error {
	if cc == nil || strings.TrimSpace(cc.CourseID) == "" {
		return errors.New("mata kuliah wajib dipilih")
	}
	if cc.JumlahMahasiswa < 0 || cc.JumlahMahasiswa > 500 {
		return errors.New("jumlah mahasiswa kelas harus antara 1 dan 500")
	}
	return nil
}

type supabaseReferenceRepository struct {
	client database.Store
}

func NewSupabaseReferenceRepository(client database.Store) ReferenceRepository {
	return &supabaseReferenceRepository{client: client}
}

func (r *supabaseReferenceRepository) GetAcademicPeriods() ([]*model.AcademicPeriod, error) {
	var periods []*model.AcademicPeriod
	err := r.client.Select("academic_periods", map[string]string{
		"order": "tahun_akademik.desc,semester.asc",
	}, &periods)
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil data periode akademik: %w", err)
	}
	return periods, nil
}

func (r *supabaseReferenceRepository) GetCourses() ([]*model.Course, error) {
	var courses []*model.Course
	err := r.client.Select("courses", map[string]string{
		"order": "kode_mk.asc",
	}, &courses)
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil data mata kuliah: %w", err)
	}
	return courses, nil
}

func (r *supabaseReferenceRepository) GetCourseClasses() ([]*model.CourseClass, error) {
	var classes []*model.CourseClass
	err := r.client.Select("course_classes", map[string]string{
		"order": "kode_kelas.asc",
	}, &classes)
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil data kelas kuliah: %w", err)
	}
	return classes, nil
}

func (r *supabaseReferenceRepository) GetCourseClassByID(id string) (*model.CourseClass, error) {
	var classes []*model.CourseClass
	err := r.client.Select("course_classes", map[string]string{
		"id":    fmt.Sprintf("eq.%s", id),
		"limit": "1",
	}, &classes)
	if err != nil || len(classes) == 0 {
		return nil, errors.New("kelas perkuliahan tidak ditemukan")
	}
	return classes[0], nil
}

func (r *supabaseReferenceRepository) GetPartners() ([]*model.PartnerInstitution, error) {
	var partners []*model.PartnerInstitution
	err := r.client.Select("partner_institutions", map[string]string{
		"order": "nama_instansi.asc",
	}, &partners)
	if err != nil {
		return nil, fmt.Errorf("gagal mengambil data mitra institusi: %w", err)
	}
	return partners, nil
}

func (r *supabaseReferenceRepository) Lecturers() ([]model.Lecturer, error) {
	var rows []model.Lecturer
	err := r.client.Select("simpro_lecturers", map[string]string{"order": "nama_lengkap.asc"}, &rows)
	return rows, err
}

// officeRoles adalah peran selain dosen yang boleh menjadi penanggung jawab.
var officeRoles = []string{string(model.RoleAdminProdi), string(model.RoleKaprodi), string(model.RoleGKM)}

// mergeStaff menggabungkan dosen dan staf prodi; orang yang sama hanya muncul sekali.
func mergeStaff(lecturers []model.Lecturer, office []model.StaffMember) []model.StaffMember {
	byID := map[string]model.StaffMember{}
	for _, l := range lecturers {
		byID[l.ID] = model.StaffMember{ID: l.ID, Nama: l.Nama, Peran: string(model.RoleDosen)}
	}
	for _, s := range office {
		if _, ok := byID[s.ID]; !ok {
			byID[s.ID] = s
		}
	}
	out := make([]model.StaffMember, 0, len(byID))
	for _, s := range byID {
		out = append(out, s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Nama < out[j].Nama })
	return out
}

func (r *supabaseReferenceRepository) Staff() ([]model.StaffMember, error) {
	var (
		lecturers []model.Lecturer
		roles     []struct {
			UserID string  `json:"user_id"`
			Role   string  `json:"role"`
			From   string  `json:"berlaku_dari"`
			Until  *string `json:"berlaku_sampai"`
		}
		errL error
		errR error
	)
	parallel.Run(database.ConcurrentReads(r.client),
		func() { lecturers, errL = r.Lecturers() },
		func() {
			errR = r.client.Select("user_roles", map[string]string{
				"select": "user_id,role,berlaku_dari,berlaku_sampai",
				"role":   "in.(" + strings.Join(officeRoles, ",") + ")",
			}, &roles)
		},
	)
	if errL != nil {
		return nil, errL
	}
	if errR != nil {
		return nil, fmt.Errorf("gagal query user_roles: %w", errR)
	}
	today := time.Now().Format("2006-01-02")
	roleOf, ids := map[string]string{}, []string{}
	for _, a := range roles {
		if a.From > today || (a.Until != nil && *a.Until != "" && *a.Until < today) {
			continue
		}
		if roleOf[a.UserID] == "" {
			ids = append(ids, a.UserID)
			roleOf[a.UserID] = a.Role
		}
	}
	if len(ids) == 0 {
		return mergeStaff(lecturers, nil), nil
	}
	var profiles []accountProfileRow
	if err := r.client.Select("profiles", map[string]string{
		"select": "id,nama_lengkap,email,is_active",
		"id":     "in.(" + strings.Join(ids, ",") + ")",
	}, &profiles); err != nil {
		return nil, fmt.Errorf("gagal query profiles: %w", err)
	}
	office := make([]model.StaffMember, 0, len(profiles))
	for _, p := range profiles {
		if p.IsActive {
			office = append(office, model.StaffMember{ID: p.ID, Nama: p.NamaLengkap, Peran: roleOf[p.ID]})
		}
	}
	return mergeStaff(lecturers, office), nil
}

func (r *supabaseReferenceRepository) CreateAcademicPeriod(p *model.AcademicPeriod) (*model.AcademicPeriod, error) {
	if p == nil {
		return nil, errors.New("tahun akademik wajib diisi")
	}
	if err := p.Complete(); err != nil {
		return nil, err
	}
	// Tahun akademik dan semester yang sama cukup satu baris; pakai yang sudah ada.
	var existing []*model.AcademicPeriod
	if err := r.client.Select("academic_periods", map[string]string{
		"tahun_akademik": "eq." + p.TahunAkademik, "semester": "eq." + p.Semester, "limit": "1",
	}, &existing); err != nil {
		return nil, fmt.Errorf("gagal memeriksa periode akademik: %w", err)
	}
	if len(existing) > 0 {
		row := existing[0]
		if p.IsActive && !row.IsActive {
			if err := r.client.Update("academic_periods", map[string]string{"id": "eq." + row.ID},
				map[string]interface{}{"is_active": true}, nil); err != nil {
				return nil, fmt.Errorf("gagal mengaktifkan periode akademik: %w", err)
			}
			if err := r.deactivateOtherPeriods(row.ID); err != nil {
				return nil, err
			}
			row.IsActive = true
		}
		return row, nil
	}
	if p.ID == "" {
		p.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":              p.ID,
		"tahun_akademik":  p.TahunAkademik,
		"semester":        p.Semester,
		"tanggal_mulai":   p.TanggalMulai,
		"tanggal_selesai": p.TanggalSelesai,
		"is_active":       p.IsActive,
	}
	var inserted []*model.AcademicPeriod
	if err := r.client.Insert("academic_periods", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menambahkan periode akademik: %w", err)
	}
	if p.IsActive {
		if err := r.deactivateOtherPeriods(p.ID); err != nil {
			return nil, err
		}
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return p, nil
}

// deactivateOtherPeriods menjaga hanya satu periode akademik yang berjalan.
func (r *supabaseReferenceRepository) deactivateOtherPeriods(activeID string) error {
	periods, err := r.GetAcademicPeriods()
	if err != nil {
		return err
	}
	for _, p := range periods {
		if !p.IsActive || p.ID == activeID {
			continue
		}
		if err := r.client.Update("academic_periods", map[string]string{
			"id": fmt.Sprintf("eq.%s", p.ID),
		}, map[string]interface{}{"is_active": false}, nil); err != nil {
			return fmt.Errorf("gagal menonaktifkan periode %s %s: %w", p.TahunAkademik, p.Semester, err)
		}
	}
	return nil
}

func (r *supabaseReferenceRepository) CreateCourse(c *model.Course) (*model.Course, error) {
	if err := validateCourse(c); err != nil {
		return nil, err
	}
	kode := strings.ToUpper(strings.TrimSpace(c.KodeMK))
	var same []*model.Course
	if err := r.client.Select("courses", map[string]string{"kode_mk": "eq." + kode, "limit": "1"}, &same); err != nil {
		return nil, fmt.Errorf("gagal memeriksa kode mata kuliah: %w", err)
	}
	if len(same) > 0 {
		return nil, errDuplicateCourse
	}
	if c.ID == "" {
		c.ID = uuid.New().String()
	}
	if c.SKS <= 0 {
		c.SKS = 3
	}
	c.IsActive = true
	payload := map[string]interface{}{
		"id":        c.ID,
		"kode_mk":   kode,
		"nama_mk":   strings.TrimSpace(c.NamaMK),
		"sks":       c.SKS,
		"is_active": true,
	}
	var inserted []*model.Course
	if err := r.client.Insert("courses", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menambahkan mata kuliah: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return c, nil
}

func (r *supabaseReferenceRepository) CreateCourseClass(cc *model.CourseClass) (*model.CourseClass, error) {
	if err := validateCourseClass(cc); err != nil {
		return nil, err
	}
	if cc.ID == "" {
		cc.ID = uuid.New().String()
	}
	kodeKelas := strings.ToUpper(strings.TrimSpace(cc.KodeKelas))
	if kodeKelas == "" {
		kodeKelas = "A"
	}
	cc.KodeKelas = kodeKelas
	var same []*model.CourseClass
	if err := r.client.Select("course_classes", map[string]string{
		"course_id":          "eq." + cc.CourseID,
		"academic_period_id": "eq." + cc.AcademicPeriodID,
		"kode_kelas":         "eq." + kodeKelas,
		"limit":              "1",
	}, &same); err != nil {
		return nil, fmt.Errorf("gagal memeriksa kelas perkuliahan: %w", err)
	}
	if len(same) > 0 {
		return nil, errDuplicateClass
	}
	if cc.JumlahMahasiswa <= 0 {
		cc.JumlahMahasiswa = 30
	}
	payload := map[string]interface{}{
		"id":                 cc.ID,
		"course_id":          cc.CourseID,
		"academic_period_id": cc.AcademicPeriodID,
		"kode_kelas":         kodeKelas,
		"dosen_pengampu_id":  cc.DosenPengampuID,
		"jumlah_mahasiswa":   cc.JumlahMahasiswa,
	}
	var inserted []*model.CourseClass
	if err := r.client.Insert("course_classes", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menambahkan kelas perkuliahan: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return cc, nil
}

func (r *supabaseReferenceRepository) DeleteCourseClass(id string) error {
	return r.client.Delete("course_classes", map[string]string{
		"id": fmt.Sprintf("eq.%s", id),
	})
}

func (r *supabaseReferenceRepository) CreatePartner(p *model.PartnerInstitution) (*model.PartnerInstitution, error) {
	if strings.TrimSpace(p.NamaInstansi) == "" {
		return nil, errors.New("nama instansi mitra wajib diisi")
	}
	if p.ID == "" {
		p.ID = uuid.New().String()
	}
	payload := map[string]interface{}{
		"id":            p.ID,
		"nama_instansi": strings.TrimSpace(p.NamaInstansi),
		"nama_kontak":   strings.TrimSpace(p.NamaKontak),
		"email_kontak":  strings.TrimSpace(p.EmailKontak),
		"no_telepon":    strings.TrimSpace(p.NoTelepon),
		"alamat":        strings.TrimSpace(p.Alamat),
	}
	var inserted []*model.PartnerInstitution
	if err := r.client.Insert("partner_institutions", payload, &inserted); err != nil {
		return nil, fmt.Errorf("gagal menambahkan mitra institusi: %w", err)
	}
	if len(inserted) > 0 {
		return inserted[0], nil
	}
	return p, nil
}

func (r *supabaseReferenceRepository) CreateLecturer(l *model.Lecturer) (*model.Lecturer, error) {
	if l == nil || strings.TrimSpace(l.Nama) == "" {
		return nil, errors.New("nama lengkap dosen wajib diisi")
	}
	nama := strings.TrimSpace(l.Nama)
	lecturers, err := r.Lecturers()
	if err != nil {
		return nil, fmt.Errorf("gagal memeriksa daftar dosen: %w", err)
	}
	for _, existing := range lecturers {
		if strings.EqualFold(existing.Nama, nama) {
			return &existing, nil
		}
	}
	created := &model.Lecturer{ID: l.ID, Nama: nama}
	if created.ID == "" {
		created.ID = uuid.New().String()
	}
	if err := r.client.Insert("profiles", map[string]interface{}{
		"id":            created.ID,
		"nomor_induk":   "DSN-" + created.ID[:8],
		"nama_lengkap":  nama,
		"email":         fmt.Sprintf("dosen.%s@univ.ac.id", created.ID[:8]),
		"tipe_pengguna": "DOSEN",
		"tipe_akun":     "dosen",
		"is_active":     true,
	}, nil); err != nil {
		return nil, fmt.Errorf("gagal menambahkan dosen: %w", err)
	}
	// Daftar dosen hanya memuat profil yang punya peran DOSEN.
	if err := r.client.Insert("user_roles", map[string]interface{}{
		"user_id": created.ID,
		"role":    string(model.RoleDosen),
	}, nil); err != nil {
		if undo := r.client.Delete("profiles", map[string]string{"id": "eq." + created.ID}); undo != nil {
			err = errors.Join(err, undo)
		}
		return nil, fmt.Errorf("gagal memberi peran dosen: %w", err)
	}
	return created, nil
}

// ------------------------------------------------------------
// In-Memory Implementation (Fallback & Testing)
// ------------------------------------------------------------

type memoryReferenceRepository struct {
	mu        sync.RWMutex
	periods   []*model.AcademicPeriod
	courses   []*model.Course
	classes   []*model.CourseClass
	partners  []*model.PartnerInstitution
	lecturers []model.Lecturer
}

func memoryPeriodID(tahun, semester string) string {
	return fmt.Sprintf("period-%s-%s", strings.ReplaceAll(tahun, "/", "-"), strings.ToLower(semester))
}

// memoryPeriods menyiapkan tahun akademik berjalan dan tahun berikutnya.
func memoryPeriods(now time.Time) []*model.AcademicPeriod {
	tahun, semester := model.AcademicPeriodAt(now)
	start, _ := strconv.Atoi(tahun[:4])
	var out []*model.AcademicPeriod
	for _, y := range []int{start, start + 1} {
		for _, s := range []string{"GANJIL", "GENAP"} {
			p := &model.AcademicPeriod{TahunAkademik: model.AcademicYearFrom(y), Semester: s}
			_ = p.Complete()
			p.ID = memoryPeriodID(p.TahunAkademik, s)
			p.IsActive = y == start && s == semester
			out = append(out, p)
		}
	}
	return out
}

func NewMemoryReferenceRepository() ReferenceRepository {
	current := memoryPeriodID(model.AcademicPeriodAt(time.Now()))
	return &memoryReferenceRepository{
		periods: memoryPeriods(time.Now()),
		courses: []*model.Course{
			{
				ID:       "course-si201",
				KodeMK:   "SI201",
				NamaMK:   "Basis Data & SQL",
				SKS:      3,
				IsActive: true,
			},
			{
				ID:       "course-si301",
				KodeMK:   "SI301",
				NamaMK:   "Rekayasa Perangkat Lunak Berorientasi Objek",
				SKS:      3,
				IsActive: true,
			},
			{
				ID:       "course-si302",
				KodeMK:   "SI302",
				NamaMK:   "Arsitektur & Integrasi Sistem Enterprise",
				SKS:      3,
				IsActive: true,
			},
		},
		classes: []*model.CourseClass{
			{
				ID:               "class-si201-a",
				CourseID:         "course-si201",
				AcademicPeriodID: current,
				KodeKelas:        "A",
				DosenPengampuID:  "a0000000-0000-0000-0000-000000000004",
				JumlahMahasiswa:  32,
			},
			{
				ID:               "class-si301-a",
				CourseID:         "course-si301",
				AcademicPeriodID: current,
				KodeKelas:        "A",
				DosenPengampuID:  "a0000000-0000-0000-0000-000000000002",
				JumlahMahasiswa:  35,
			},
		},
		lecturers: []model.Lecturer{
			{ID: "a0000000-0000-0000-0000-000000000001", Nama: "Dr. Ahmad Fauzi, M.T."},
			{ID: "a0000000-0000-0000-0000-000000000002", Nama: "Dr. Siti Nurhaliza, M.Kom."},
			{ID: "a0000000-0000-0000-0000-000000000004", Nama: "Ir. Hendra Wijaya, M.Sc."},
			{ID: "a0000000-0000-0000-0000-000000000006", Nama: "Dr. Rina Fitriani, M.Kom."},
		},
	}
}

func (r *memoryReferenceRepository) GetAcademicPeriods() ([]*model.AcademicPeriod, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*model.AcademicPeriod, len(r.periods))
	copy(out, r.periods)
	return out, nil
}

func (r *memoryReferenceRepository) GetCourses() ([]*model.Course, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*model.Course, len(r.courses))
	copy(out, r.courses)
	return out, nil
}

func (r *memoryReferenceRepository) GetCourseClasses() ([]*model.CourseClass, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*model.CourseClass, len(r.classes))
	copy(out, r.classes)
	return out, nil
}

func (r *memoryReferenceRepository) GetCourseClassByID(id string) (*model.CourseClass, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, cls := range r.classes {
		if cls.ID == id {
			return cls, nil
		}
	}
	return nil, errors.New("kelas perkuliahan tidak ditemukan")
}

func (r *memoryReferenceRepository) GetPartners() ([]*model.PartnerInstitution, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*model.PartnerInstitution, len(r.partners))
	copy(out, r.partners)
	return out, nil
}

func (r *memoryReferenceRepository) Lecturers() ([]model.Lecturer, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]model.Lecturer, len(r.lecturers))
	copy(out, r.lecturers)
	return out, nil
}

func (r *memoryReferenceRepository) Staff() ([]model.StaffMember, error) {
	lecturers, err := r.Lecturers()
	if err != nil {
		return nil, err
	}
	return mergeStaff(lecturers, []model.StaffMember{
		{ID: "a0000000-0000-0000-0000-000000000003", Nama: "Budi Santoso, S.Kom.", Peran: string(model.RoleAdminProdi)},
	}), nil
}

func (r *memoryReferenceRepository) CreateAcademicPeriod(p *model.AcademicPeriod) (*model.AcademicPeriod, error) {
	if p == nil {
		return nil, errors.New("tahun akademik wajib diisi")
	}
	if err := p.Complete(); err != nil {
		return nil, err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	sem := p.Semester
	id := p.ID
	if id == "" {
		id = memoryPeriodID(p.TahunAkademik, sem)
	}
	if p.IsActive {
		// Hanya satu periode akademik yang berjalan. Ganti salinannya: pembaca lain bisa memegang yang lama.
		for i, other := range r.periods {
			if other.IsActive != (other.ID == id) {
				changed := *other
				changed.IsActive = other.ID == id
				r.periods[i] = &changed
			}
		}
	}
	for _, existing := range r.periods {
		if existing.ID == id {
			return existing, nil
		}
	}
	created := &model.AcademicPeriod{
		ID:             id,
		TahunAkademik:  strings.TrimSpace(p.TahunAkademik),
		Semester:       sem,
		TanggalMulai:   p.TanggalMulai,
		TanggalSelesai: p.TanggalSelesai,
		IsActive:       p.IsActive,
	}
	r.periods = append([]*model.AcademicPeriod{created}, r.periods...)
	return created, nil
}

func (r *memoryReferenceRepository) CreateCourse(c *model.Course) (*model.Course, error) {
	if err := validateCourse(c); err != nil {
		return nil, err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	kode := strings.ToUpper(strings.TrimSpace(c.KodeMK))
	id := c.ID
	if id == "" {
		id = fmt.Sprintf("course-%s", strings.ToLower(kode))
	}
	for _, existing := range r.courses {
		if strings.EqualFold(existing.KodeMK, kode) || existing.ID == id {
			return nil, errDuplicateCourse
		}
	}
	sks := c.SKS
	if sks <= 0 {
		sks = 3
	}
	created := &model.Course{
		ID:       id,
		KodeMK:   kode,
		NamaMK:   strings.TrimSpace(c.NamaMK),
		SKS:      sks,
		IsActive: true,
	}
	r.courses = append(r.courses, created)
	return created, nil
}

func (r *memoryReferenceRepository) CreateCourseClass(cc *model.CourseClass) (*model.CourseClass, error) {
	if err := validateCourseClass(cc); err != nil {
		return nil, err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	kodeKelas := strings.ToUpper(strings.TrimSpace(cc.KodeKelas))
	if kodeKelas == "" {
		kodeKelas = "A"
	}
	for _, c := range r.classes {
		if c.CourseID == cc.CourseID && c.AcademicPeriodID == cc.AcademicPeriodID && strings.EqualFold(c.KodeKelas, kodeKelas) {
			return nil, errDuplicateClass
		}
	}
	id := cc.ID
	if id == "" {
		id = fmt.Sprintf("class-%s-%s-%s", cc.CourseID, strings.ToLower(kodeKelas), uuid.New().String()[:6])
	}
	peserta := cc.JumlahMahasiswa
	if peserta <= 0 {
		peserta = 30
	}
	created := &model.CourseClass{
		ID:               id,
		CourseID:         cc.CourseID,
		AcademicPeriodID: cc.AcademicPeriodID,
		KodeKelas:        kodeKelas,
		DosenPengampuID:  cc.DosenPengampuID,
		JumlahMahasiswa:  peserta,
	}
	r.classes = append(r.classes, created)
	return created, nil
}

func (r *memoryReferenceRepository) DeleteCourseClass(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, cls := range r.classes {
		if cls.ID == id {
			r.classes = append(r.classes[:i], r.classes[i+1:]...)
			return nil
		}
	}
	return errors.New("kelas perkuliahan tidak ditemukan")
}

func (r *memoryReferenceRepository) CreatePartner(p *model.PartnerInstitution) (*model.PartnerInstitution, error) {
	if p == nil || strings.TrimSpace(p.NamaInstansi) == "" {
		return nil, errors.New("nama instansi mitra wajib diisi")
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, existing := range r.partners {
		if strings.EqualFold(existing.NamaInstansi, strings.TrimSpace(p.NamaInstansi)) {
			return existing, nil
		}
	}
	id := p.ID
	if id == "" {
		id = uuid.New().String()
	}
	created := &model.PartnerInstitution{
		ID:           id,
		NamaInstansi: strings.TrimSpace(p.NamaInstansi),
		NamaKontak:   strings.TrimSpace(p.NamaKontak),
		EmailKontak:  strings.TrimSpace(p.EmailKontak),
		NoTelepon:    strings.TrimSpace(p.NoTelepon),
		Alamat:       strings.TrimSpace(p.Alamat),
	}
	r.partners = append(r.partners, created)
	return created, nil
}

func (r *memoryReferenceRepository) CreateLecturer(l *model.Lecturer) (*model.Lecturer, error) {
	if l == nil || strings.TrimSpace(l.Nama) == "" {
		return nil, errors.New("nama lengkap dosen wajib diisi")
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	nama := strings.TrimSpace(l.Nama)
	for _, existing := range r.lecturers {
		if strings.EqualFold(existing.Nama, nama) {
			return &existing, nil
		}
	}
	id := l.ID
	if id == "" {
		id = uuid.New().String()
	}
	created := model.Lecturer{
		ID:   id,
		Nama: nama,
	}
	r.lecturers = append(r.lecturers, created)
	return &created, nil
}
