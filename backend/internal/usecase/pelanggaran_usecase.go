package usecase

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

type PelanggaranUsecase interface {
	GetViolations(nim, status string, actor ViolationActor) ([]*model.StudentViolation, error)
	CreateViolation(v *model.StudentViolation) (*model.StudentViolation, error)
	// UpdateAssignment mengganti Dosen Verifikator dan Dosen Wali kasus (khusus Kaprodi).
	UpdateAssignment(id string, req *model.UpdateViolationAssignmentRequest) (*model.StudentViolation, error)
	// GetDosenOptions mengembalikan akun aktif berperan Dosen Verifikator atau Dosen Wali.
	GetDosenOptions(peran string) ([]DosenOption, error)
	GetSanctionLogs(violationID, nim, status string, actor ViolationActor) ([]*model.SanctionActivityLog, error)
	// CreateSanctionLog menerima ownerNIM (NIM mahasiswa yang login) agar mahasiswa
	// hanya bisa melapor untuk pelanggarannya sendiri. ownerNIM kosong ditolak:
	// dosen tidak boleh mengisi log yang lalu ia verifikasi sendiri.
	CreateSanctionLog(log *model.SanctionActivityLog, ownerNIM string, actor ViolationActor) (*model.SanctionActivityLog, error)
	VerifySanctionLog(id string, req *model.VerifySanctionRequest, actor ViolationActor) (*model.SanctionActivityLog, error)
	GetRetentionLogs() ([]*model.ViolationRetentionLog, error)
	PurgeInactiveStudent(req *model.RetentionPurgeRequest) (*model.ViolationRetentionLog, error)
}

type pelanggaranUsecase struct {
	repo      repository.PelanggaranRepository
	dosen     repository.DosenRoleDirectory
	mahasiswa repository.MahasiswaDirectory
}

// NewPelanggaranUsecase: akun (opsional) memastikan Dosen Verifikator dan Dosen
// Wali kasus memang memegang perannya, kasus dicatat untuk mahasiswa yang benar,
// dan hapus permanen hanya untuk mahasiswa yang sudah tidak aktif.
func NewPelanggaranUsecase(repo repository.PelanggaranRepository, akun ...AccountSources) PelanggaranUsecase {
	a := firstAccountSources(akun)
	return &pelanggaranUsecase{repo: repo, dosen: a.Dosen, mahasiswa: a.Mahasiswa}
}

func (u *pelanggaranUsecase) GetDosenOptions(peran string) ([]DosenOption, error) {
	role := model.Role(strings.ToUpper(strings.TrimSpace(peran)))
	if role != model.RoleDosenVerifikator && role != model.RoleDosenWali {
		return nil, errors.New("peran harus DOSEN_VERIFIKATOR atau DOSEN_WALI")
	}
	return listDosenOptions(u.dosen, role)
}

// assignLecturers memeriksa peran dosen yang ditunjuk pada kasus dan mengisi
// namanya dari profil akun. Dosen Wali boleh kosong.
func (u *pelanggaranUsecase) assignLecturers(v *model.StudentViolation) error {
	if id := optionalID(v.DosenVerifikatorID); id != "" {
		nama, err := requireDosenRole(u.dosen, id, model.RoleDosenVerifikator)
		if err != nil {
			return err
		}
		v.DosenVerifikatorID = &id
		if nama != "" {
			v.DosenVerifikatorNama = nama
		}
	} else {
		v.DosenVerifikatorID, v.DosenVerifikatorNama = nil, ""
	}
	if id := optionalID(v.DosenWaliID); id != "" {
		nama, err := requireDosenRole(u.dosen, id, model.RoleDosenWali)
		if err != nil {
			return err
		}
		v.DosenWaliID = &id
		if nama != "" {
			v.DosenWaliNama = nama
		}
	} else {
		v.DosenWaliID, v.DosenWaliNama = nil, ""
	}
	return nil
}

func (u *pelanggaranUsecase) UpdateAssignment(id string, req *model.UpdateViolationAssignmentRequest) (*model.StudentViolation, error) {
	verifikatorID := strings.TrimSpace(req.DosenVerifikatorID)
	if verifikatorID == "" {
		return nil, errors.New("dosen verifikator wajib dipilih")
	}
	existing, err := u.findViolation(id)
	if err != nil {
		return nil, err
	}
	if existing.StatusSanksi == "SELESAI" {
		return nil, invalidState("sanksi kasus ini sudah selesai, penugasan dosen tidak dapat diubah")
	}
	next := &model.StudentViolation{
		DosenVerifikatorID:   &verifikatorID,
		DosenVerifikatorNama: strings.TrimSpace(req.DosenVerifikatorNama),
		DosenWaliID:          req.DosenWaliID,
		DosenWaliNama:        strings.TrimSpace(req.DosenWaliNama),
	}
	if err := u.assignLecturers(next); err != nil {
		return nil, err
	}
	return u.repo.UpdateViolationAssignment(id, next.DosenVerifikatorID, next.DosenVerifikatorNama, next.DosenWaliID, next.DosenWaliNama)
}

// ViolationActor adalah pengguna yang sedang mengakses data pelanggaran.
type ViolationActor struct {
	Role   model.Role
	UserID string
}

func sameLecturer(id *string, userID string) bool {
	return userID != "" && id != nil && strings.TrimSpace(*id) == userID
}

// CanSeeViolation: fail-closed — Dosen Pencatat, Dosen Wali, dan Dosen Verifikator
// hanya melihat kasus yang mencantumkan akunnya. Kaprodi melihat semua; mahasiswa
// sudah dibatasi ke NIM-nya sendiri oleh handler.
func CanSeeViolation(v *model.StudentViolation, a ViolationActor) bool {
	switch a.Role {
	case model.RoleKaprodi, model.RoleMahasiswa:
		return true
	case model.RoleDosen:
		return sameLecturer(v.DosenPencatatID, a.UserID)
	case model.RoleDosenWali:
		return sameLecturer(v.DosenWaliID, a.UserID)
	case model.RoleDosenVerifikator:
		return sameLecturer(v.DosenVerifikatorID, a.UserID)
	}
	return false
}

// canVerifySanction: hanya Kaprodi, atau Dosen Verifikator / Dosen Wali yang
// ditetapkan pada kasus tersebut.
func canVerifySanction(v *model.StudentViolation, a ViolationActor) bool {
	switch a.Role {
	case model.RoleKaprodi:
		return true
	case model.RoleDosenVerifikator, model.RoleDosenWali:
		return CanSeeViolation(v, a)
	}
	return false
}

// visibleViolations mengembalikan id kasus yang boleh dilihat dosen (nil = tidak dibatasi).
func (u *pelanggaranUsecase) visibleViolations(a ViolationActor) (map[string]bool, error) {
	if a.Role == model.RoleKaprodi || a.Role == model.RoleMahasiswa {
		return nil, nil
	}
	list, err := u.repo.FindAllViolations("", "")
	if err != nil {
		return nil, err
	}
	visible := make(map[string]bool, len(list))
	for _, v := range list {
		if CanSeeViolation(v, a) {
			visible[v.ID] = true
		}
	}
	return visible, nil
}

func (u *pelanggaranUsecase) findViolation(id string) (*model.StudentViolation, error) {
	violations, err := u.repo.FindAllViolations("", "")
	if err != nil {
		return nil, err
	}
	for _, v := range violations {
		if v.ID == id {
			return v, nil
		}
	}
	return nil, notFound("data pelanggaran tidak ditemukan")
}

func (u *pelanggaranUsecase) GetViolations(nim, status string, actor ViolationActor) ([]*model.StudentViolation, error) {
	list, err := u.repo.FindAllViolations(nim, status)
	if err != nil {
		return nil, err
	}
	out := make([]*model.StudentViolation, 0, len(list))
	for _, v := range list {
		if CanSeeViolation(v, actor) {
			out = append(out, v)
		}
	}
	return out, nil
}

func (u *pelanggaranUsecase) CreateViolation(v *model.StudentViolation) (*model.StudentViolation, error) {
	if strings.TrimSpace(v.MahasiswaNIM) == "" || strings.TrimSpace(v.JudulKasus) == "" || strings.TrimSpace(v.DasarKeputusan) == "" {
		return nil, errors.New("NIM mahasiswa, judul kasus, dan dasar keputusan wajib diisi")
	}
	if v.TotalJamSanksi < 0 {
		return nil, errors.New("total jam sanksi tidak boleh negatif")
	}
	v.MahasiswaNIM = strings.TrimSpace(v.MahasiswaNIM)
	profile, err := requireMahasiswa(u.mahasiswa, v.MahasiswaNIM, v.MahasiswaNama, "sehingga kasus pelanggaran tidak dapat dicatat")
	if err != nil {
		return nil, err
	}
	if profile != nil {
		// Nama, angkatan, dan status mengikuti akun mahasiswa, bukan isian form.
		v.MahasiswaNama = profile.Nama
		if profile.Angkatan != nil && *profile.Angkatan > 0 {
			v.Angkatan = *profile.Angkatan
		}
		v.StatusMahasiswa = profile.StatusLabel()
	}
	if err := u.assignLecturers(v); err != nil {
		return nil, err
	}
	return u.repo.CreateViolation(v)
}

func (u *pelanggaranUsecase) GetSanctionLogs(violationID, nim, status string, actor ViolationActor) ([]*model.SanctionActivityLog, error) {
	logs, err := u.repo.FindAllSanctionLogs(violationID, nim, status)
	if err != nil {
		return nil, err
	}
	visible, err := u.visibleViolations(actor)
	if err != nil || visible == nil {
		return logs, err
	}
	out := make([]*model.SanctionActivityLog, 0, len(logs))
	for _, l := range logs {
		if visible[l.ViolationID] {
			out = append(out, l)
		}
	}
	return out, nil
}

func (u *pelanggaranUsecase) CreateSanctionLog(log *model.SanctionActivityLog, ownerNIM string, actor ViolationActor) (*model.SanctionActivityLog, error) {
	ownerNIM = strings.TrimSpace(ownerNIM)
	if ownerNIM == "" {
		return nil, accessDenied("log pelaksanaan sanksi hanya dapat dikirim oleh mahasiswa pemilik kasus")
	}
	if strings.TrimSpace(log.ViolationID) == "" || log.DurasiJam <= 0 || strings.TrimSpace(log.Lokasi) == "" {
		return nil, errors.New("violation_id, durasi jam (> 0), dan lokasi pelaksanaan wajib diisi")
	}
	if err := cekJamKegiatan(log.DurasiJam, "durasi kerja sosial"); err != nil {
		return nil, err
	}
	if err := cekTanggalKegiatan(log.Tanggal, "tanggal pelaksanaan sanksi", time.Now()); err != nil {
		return nil, err
	}
	if log.BuktiURL == nil || strings.TrimSpace(*log.BuktiURL) == "" {
		return nil, errors.New("bukti pelaksanaan sanksi wajib dilampirkan")
	}
	if err := checkEvidence(log.BuktiURL, "bukti pelaksanaan sanksi"); err != nil {
		return nil, err
	}
	violation, err := u.findViolation(log.ViolationID)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(violation.MahasiswaNIM) != ownerNIM {
		return nil, accessDenied("data pelanggaran ini bukan milik Anda")
	}
	if !CanSeeViolation(violation, actor) {
		return nil, accessDenied("kasus pelanggaran ini tidak ditugaskan kepada Anda")
	}
	if violation.StatusSanksi == "SELESAI" {
		return nil, invalidState("jam sanksi untuk pelanggaran ini sudah terpenuhi")
	}
	// Identitas mahasiswa selalu diambil dari data pelanggaran, bukan dari isian form.
	log.MahasiswaNIM = violation.MahasiswaNIM
	log.MahasiswaNama = violation.MahasiswaNama
	log.Status = "MENUNGGU"
	return u.repo.CreateSanctionLog(log)
}

func (u *pelanggaranUsecase) VerifySanctionLog(id string, req *model.VerifySanctionRequest, actor ViolationActor) (*model.SanctionActivityLog, error) {
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "TERVERIFIKASI" && status != "DITOLAK" {
		return nil, errors.New("status verifikasi sanksi harus TERVERIFIKASI atau DITOLAK")
	}
	if status == "DITOLAK" && strings.TrimSpace(req.CatatanVerifikator) == "" {
		return nil, errors.New("catatan penolakan wajib diisi")
	}
	logs, err := u.repo.FindAllSanctionLogs("", "", "")
	if err != nil {
		return nil, err
	}
	var existing *model.SanctionActivityLog
	for _, l := range logs {
		if l.ID == id {
			existing = l
			break
		}
	}
	if existing == nil {
		return nil, notFound("log pelaksanaan sanksi tidak ditemukan")
	}
	violation, err := u.findViolation(existing.ViolationID)
	if err != nil {
		return nil, err
	}
	if !canVerifySanction(violation, actor) {
		return nil, accessDenied("Anda bukan dosen yang ditugaskan memverifikasi kasus ini")
	}
	if existing.Status != "MENUNGGU" {
		return nil, invalidState("hanya log berstatus MENUNGGU yang dapat diverifikasi")
	}
	return u.repo.VerifySanctionLog(id, status, req.CatatanVerifikator, req.VerifikatorNama)
}

func (u *pelanggaranUsecase) GetRetentionLogs() ([]*model.ViolationRetentionLog, error) {
	return u.repo.FindAllRetentionLogs()
}

func (u *pelanggaranUsecase) PurgeInactiveStudent(req *model.RetentionPurgeRequest) (*model.ViolationRetentionLog, error) {
	reason := strings.ToUpper(strings.TrimSpace(req.AlasanStatus))
	switch reason {
	case "LULUS", "KELUAR", "MENGUNDURKAN_DIRI", "DIKELUARKAN", "NON_AKTIF":
	default:
		return nil, errors.New("alasan_status harus LULUS, KELUAR, MENGUNDURKAN_DIRI, DIKELUARKAN, atau NON_AKTIF")
	}
	nim := strings.TrimSpace(req.MahasiswaNIM)
	if nim == "" {
		return nil, errors.New("mahasiswa_nim wajib diisi")
	}
	// Hapus permanen tidak bisa dibatalkan: tolak bila NIM milik mahasiswa yang masih
	// aktif atau cuti (misalnya salah ketik NIM). NIM yang tidak terdaftar di profil
	// (data lama) tetap boleh dihapus. Gagal membaca profil = tolak (fail-closed).
	if u.mahasiswa != nil {
		profile, err := u.mahasiswa.FindByNIM(nim)
		if err != nil {
			return nil, fmt.Errorf("gagal memeriksa status mahasiswa: %w", err)
		}
		if profile != nil && !profile.NonAktif() {
			return nil, invalidState(fmt.Sprintf("mahasiswa NIM %s masih berstatus %s. Hapus permanen hanya untuk mahasiswa yang sudah lulus atau tidak aktif; perbarui dulu status akademiknya", nim, profile.StatusLabel()))
		}
	}
	existing, err := u.repo.FindAllViolations(nim, "")
	if err != nil {
		return nil, err
	}
	if len(existing) == 0 {
		return nil, notFound(fmt.Sprintf("tidak ada data pelanggaran untuk NIM %s, jadi tidak ada yang perlu dihapus. Periksa kembali NIM-nya", nim))
	}
	return u.repo.PurgeInactiveStudentViolations(nim, reason, req.Operator)
}
