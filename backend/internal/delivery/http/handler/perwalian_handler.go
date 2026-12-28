package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"simpro-backend/internal/model"
	"simpro-backend/internal/usecase"
	"simpro-backend/pkg/response"
)

type PerwalianHandler struct {
	usecase    usecase.PerwalianUsecase
	lookupName func(userID string) (string, error)
}

func NewPerwalianHandler(uc usecase.PerwalianUsecase) *PerwalianHandler {
	return &PerwalianHandler{usecase: uc}
}

func (h *PerwalianHandler) WithNameLookup(fn func(userID string) (string, error)) *PerwalianHandler {
	h.lookupName = fn
	return h
}

func (h *PerwalianHandler) GetClassReports(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	list, err := h.usecase.GetClassReports(c.Query("kelas"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil laporan perwalian kelas: "+err.Error())
		return
	}
	if scoped {
		// Ketua Kelas hanya melihat laporan yang ia buat sendiri.
		own := make([]*model.ClassPerwalianReport, 0, len(list))
		for _, r := range list {
			if r.KetuaKelasNIM == nim {
				own = append(own, r)
			}
		}
		list = own
	}
	if dosenWaliID, waliScoped, ok := scopedUserID(c, model.RoleDosenWali); !ok {
		return
	} else if waliScoped {
		// Dosen Wali hanya melihat laporan yang sudah dikirim dan ditugaskan
		// kepadanya. Draf tetap milik Ketua Kelas sampai dikirim.
		visible := make([]*model.ClassPerwalianReport, 0, len(list))
		for _, r := range list {
			if r.Status == "BELUM" || r.Status == "DRAF" {
				continue
			}
			if usecase.CanDosenWaliHandle(r, dosenWaliID) {
				visible = append(visible, r)
			}
		}
		list = visible
	}
	response.Success(c, http.StatusOK, "Daftar laporan perwalian kelas berhasil diambil", list)
}

func (h *PerwalianHandler) CreateClassReport(c *gin.Context) {
	nim, scoped, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.ClassPerwalianReport
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format laporan perwalian kelas tidak valid", err.Error())
		return
	}
	req.ID = ""
	// Dosen wali diwariskan server dari laporan terakhir kelas yang sama; abaikan input client.
	req.DosenWaliID = nil
	req.DosenWaliNama = ""
	if scoped {
		req.KetuaKelasNIM = nim
	}
	created, err := h.usecase.CreateClassReport(&req)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Laporan perwalian kelas berhasil disimpan", created)
}

func (h *PerwalianHandler) UpdateClassReport(c *gin.Context) {
	nim, _, ok := studentScope(c)
	if !ok {
		return
	}
	var req model.ClassPerwalianReport
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format laporan perwalian kelas tidak valid", err.Error())
		return
	}
	updated, err := h.usecase.UpdateClassReport(c.Param("id"), &req, nim)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Laporan perwalian kelas berhasil diperbarui", updated)
}

func (h *PerwalianHandler) VerifyClassReport(c *gin.Context) {
	id := c.Param("id")
	var req model.VerifyPerwalianRequest
	_ = c.ShouldBindJSON(&req)
	dosenWaliID, _, ok := scopedUserID(c, model.RoleDosenWali)
	if !ok {
		return
	}

	updated, err := h.usecase.VerifyClassReport(id, req.Keputusan, req.Catatan, dosenWaliID, actorName(c, ""))
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	msg := "Laporan perwalian kelas berhasil diverifikasi"
	if updated.Status == "REVISI" {
		msg = "Laporan perwalian kelas dikembalikan ke Ketua Kelas untuk revisi"
	}
	response.Success(c, http.StatusOK, msg, updated)
}

// SendReminder: Kaprodi atau Dosen Wali penanggung jawab mengingatkan kelas yang
// laporannya belum terverifikasi. Pengingat muncul di beranda/notifikasi penerima.
func (h *PerwalianHandler) SendReminder(c *gin.Context) {
	dosenWaliID, _, ok := scopedUserID(c, model.RoleDosenWali)
	if !ok {
		return
	}
	updated, err := h.usecase.SendReminder(c.Param("id"), dosenWaliID, actorName(c, ""))
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Pengingat laporan perwalian berhasil dikirim", updated)
}

func (h *PerwalianHandler) AssignDosenWali(c *gin.Context) {
	var req model.AssignDosenWaliRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format penetapan dosen wali tidak valid", err.Error())
		return
	}
	nama := req.DosenWaliNama
	if h.lookupName != nil {
		if found, err := h.lookupName(req.DosenWaliID); err == nil && found != "" {
			nama = found
		}
	}
	updated, err := h.usecase.AssignDosenWali(c.Param("id"), req.DosenWaliID, nama)
	if err != nil {
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusOK, "Dosen wali laporan perwalian berhasil ditetapkan", updated)
}

func (h *PerwalianHandler) GetAdvisorSessions(c *gin.Context) {
	dosenWaliID, waliScoped, ok := scopedUserID(c, model.RoleDosenWali)
	if !ok {
		return
	}
	list, err := h.usecase.GetAdvisorSessions(c.Query("kelas"), c.Query("status"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil sesi bimbingan perwalian: "+err.Error())
		return
	}
	if waliScoped {
		own := make([]*model.AdvisorSessionNote, 0, len(list))
		for _, s := range list {
			if usecase.CanDosenWaliSeeSession(s, dosenWaliID) {
				own = append(own, s)
			}
		}
		list = own
	}
	response.Success(c, http.StatusOK, "Daftar sesi bimbingan perwalian berhasil diambil", list)
}

func (h *PerwalianHandler) CreateAdvisorSession(c *gin.Context) {
	var req model.AdvisorSessionNote
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Format sesi bimbingan perwalian tidak valid", err.Error())
		return
	}
	req.ID = ""
	// Sesi bimbingan selalu terikat ke ID akun yang login (abaikan input client).
	req.DosenWaliID = currentUserUUID(c)
	req.DosenWaliNama = actorName(c, req.DosenWaliNama)
	created, err := h.usecase.CreateAdvisorSession(&req)
	if err != nil {
		// 403 bila kelas bukan kelas perwalian dosen ini, 400 bila isian tidak valid.
		writeUsecaseError(c, err)
		return
	}
	response.Success(c, http.StatusCreated, "Notulen sesi bimbingan perwalian berhasil disimpan", created)
}

// GetKelasBinaan: kelas yang boleh dicatat sesinya oleh Dosen Wali yang login,
// memakai identitas yang sama dengan saat sesi disimpan.
func (h *PerwalianHandler) GetKelasBinaan(c *gin.Context) {
	dosenWaliID := ""
	if id := currentUserUUID(c); id != nil {
		dosenWaliID = *id
	}
	list, err := h.usecase.KelasBinaan(dosenWaliID)
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil kelas binaan: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Daftar kelas binaan berhasil diambil", list)
}

func (h *PerwalianHandler) GetRecap(c *gin.Context) {
	recap, err := h.usecase.GetRecap(c.Query("semester"), c.Query("tahun_akademik"))
	if err != nil {
		response.InternalServerError(c, "Gagal mengambil rekap perwalian: "+err.Error())
		return
	}
	response.Success(c, http.StatusOK, "Rekap laporan perwalian berhasil diambil", recap)
}
