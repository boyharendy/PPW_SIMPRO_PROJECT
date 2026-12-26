package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/delivery/http/middleware"
	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
	"simpro-backend/pkg/response"
)

type ReferenceHandler struct {
	repo     repository.ReferenceRepository
	evalRepo repository.EvaluationRepository
}

func NewReferenceHandler(repo repository.ReferenceRepository, evals ...repository.EvaluationRepository) *ReferenceHandler {
	var evalRepo repository.EvaluationRepository
	if len(evals) > 0 {
		evalRepo = evals[0]
	}
	return &ReferenceHandler{repo: repo, evalRepo: evalRepo}
}

func (h *ReferenceHandler) GetAcademicPeriods(c *gin.Context) {
	periods, err := h.repo.GetAcademicPeriods()
	if err != nil {
		response.InternalServerError(c, err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Data periode akademik berhasil diambil", periods)
}

func (h *ReferenceHandler) CreateAcademicPeriod(c *gin.Context) {
	var req struct {
		TahunAkademik  string `json:"tahun_akademik"`
		TahunAjaran    string `json:"tahun_ajaran"`
		Semester       string `json:"semester"`
		TanggalMulai   string `json:"tanggal_mulai"`
		TanggalSelesai string `json:"tanggal_selesai"`
		IsActive       bool   `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data periode akademik tidak valid", err.Error())
		return
	}
	tahun := req.TahunAkademik
	if tahun == "" {
		tahun = req.TahunAjaran
	}
	created, err := h.repo.CreateAcademicPeriod(&model.AcademicPeriod{
		TahunAkademik:  tahun,
		Semester:       req.Semester,
		TanggalMulai:   req.TanggalMulai,
		TanggalSelesai: req.TanggalSelesai,
		IsActive:       req.IsActive,
	})
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Periode akademik berhasil ditambahkan", created)
}

func (h *ReferenceHandler) GetCourses(c *gin.Context) {
	courses, err := h.repo.GetCourses()
	if err != nil {
		response.InternalServerError(c, err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Data mata kuliah berhasil diambil", courses)
}

func (h *ReferenceHandler) CreateCourse(c *gin.Context) {
	var req model.Course
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data mata kuliah tidak valid", err.Error())
		return
	}
	created, err := h.repo.CreateCourse(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Mata kuliah baru berhasil ditambahkan", created)
}

func (h *ReferenceHandler) GetCourseClasses(c *gin.Context) {
	classes, err := h.repo.GetCourseClasses()
	if err != nil {
		response.InternalServerError(c, err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Data kelas mata kuliah berhasil diambil", classes)
}

func (h *ReferenceHandler) CreateCourseClass(c *gin.Context) {
	var req model.CourseClass
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data kelas perkuliahan tidak valid", err.Error())
		return
	}
	created, err := h.repo.CreateCourseClass(&req)
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Kelas perkuliahan baru berhasil ditambahkan", created)
}

func (h *ReferenceHandler) DeleteCourseClass(c *gin.Context) {
	id := c.Param("id")
	cls, err := h.repo.GetCourseClassByID(id)
	if err != nil {
		response.NotFound(c, "Kelas perkuliahan tidak ditemukan")
		return
	}

	role := middleware.NormalizeRole(middleware.ActiveRole(c))
	userID := strings.TrimSpace(c.GetString(middleware.CtxUserID))
	isOwner := cls.DosenPengampuID == "" || strings.EqualFold(strings.TrimSpace(cls.DosenPengampuID), userID)
	canDeleteRole := role == model.RoleAdminProdi || role == model.RoleKaprodi || role == model.RoleGKM ||
		((role == model.RoleDosen || role == model.RoleDosenVerifikator) && isOwner)
	if !canDeleteRole {
		response.Forbidden(c, "Tidak berwenang menghapus kelas perkuliahan ini")
		return
	}

	if h.evalRepo != nil {
		if ev, err := h.evalRepo.FindByClassID(id); err == nil && ev != nil {
			response.BadRequest(c, "Kelas perkuliahan tidak dapat dihapus karena sudah memiliki data evaluasi tersimpan", nil)
			return
		}
		if fb, err := h.evalRepo.GetStudentFeedback(id); err == nil && fb != nil && (fb.Tersedia || fb.JumlahResponden > 0) {
			response.BadRequest(c, "Kelas perkuliahan tidak dapat dihapus karena sudah memiliki data umpan balik mahasiswa (EDOM)", nil)
			return
		}
	}

	if err := h.repo.DeleteCourseClass(id); err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusOK, "Kelas perkuliahan berhasil dihapus", nil)
}

func (h *ReferenceHandler) GetPartners(c *gin.Context) {
	partners, err := h.repo.GetPartners()
	if err != nil {
		response.InternalServerError(c, err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Data mitra institusi berhasil diambil", partners)
}

func (h *ReferenceHandler) CreatePartner(c *gin.Context) {
	var req struct {
		NamaInstansi string `json:"nama_instansi"`
		NamaMitra    string `json:"nama_mitra"`
		NamaKontak   string `json:"nama_kontak"`
		EmailKontak  string `json:"email_kontak"`
		NoTelepon    string `json:"no_telepon"`
		Telepon      string `json:"telepon_kontak"`
		Alamat       string `json:"alamat"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data mitra tidak valid", err.Error())
		return
	}
	nama := req.NamaInstansi
	if nama == "" {
		nama = req.NamaMitra
	}
	telp := req.NoTelepon
	if telp == "" {
		telp = req.Telepon
	}
	created, err := h.repo.CreatePartner(&model.PartnerInstitution{
		NamaInstansi: nama,
		NamaKontak:   req.NamaKontak,
		EmailKontak:  req.EmailKontak,
		NoTelepon:    telp,
		Alamat:       req.Alamat,
	})
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Mitra institusi baru berhasil ditambahkan", created)
}

func (h *ReferenceHandler) Lecturers(c *gin.Context) {
	rows, err := h.repo.Lecturers()
	if err != nil {
		response.InternalServerError(c, "Direktori dosen tidak tersedia")
		return
	}
	response.Success(c, http.StatusOK, "Direktori dosen", rows)
}

// Staff memberi daftar orang yang bisa dijadikan penanggung jawab (dosen dan staf prodi).
func (h *ReferenceHandler) Staff(c *gin.Context) {
	rows, err := h.repo.Staff()
	if err != nil {
		response.InternalServerError(c, "Direktori penanggung jawab tidak tersedia")
		return
	}
	response.Success(c, http.StatusOK, "Direktori penanggung jawab", rows)
}

func (h *ReferenceHandler) CreateLecturer(c *gin.Context) {
	// ID selalu dibuat server agar klien tidak bisa menimpa atau meniru akun yang sudah ada.
	var req struct {
		NamaLengkap string `json:"nama_lengkap"`
		Nama        string `json:"nama"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format data dosen tidak valid", err.Error())
		return
	}
	nama := req.NamaLengkap
	if nama == "" {
		nama = req.Nama
	}
	created, err := h.repo.CreateLecturer(&model.Lecturer{
		Nama: nama,
	})
	if err != nil {
		response.BadRequest(c, err.Error(), nil)
		return
	}
	response.Success(c, http.StatusCreated, "Dosen / personel baru berhasil ditambahkan", created)
}
