package model

import (
	"strings"
	"time"
)

type PerwalianStatus string

const (
	PerwalianStatusDraf          PerwalianStatus = "DRAF"
	PerwalianStatusDraft         PerwalianStatus = "DRAFT"
	PerwalianStatusTerkirim      PerwalianStatus = "TERKIRIM"
	PerwalianStatusTerverifikasi PerwalianStatus = "TERVERIFIKASI"
)

type AttentionStudent struct {
	NIM                 string `json:"nim"`
	Nama                string `json:"nama"`
	Isu                 string `json:"isu"`
	PersentaseKehadiran int    `json:"persentase_kehadiran,omitempty"`
	Catatan             string `json:"catatan,omitempty"`
}

type ClassPerwalianReport struct {
	ID                     string             `json:"id"`
	Kelas                  string             `json:"kelas"`
	Angkatan               int                `json:"angkatan"`
	Semester               string             `json:"semester"`
	TahunAkademik          string             `json:"tahun_akademik"`
	KetuaKelasNIM          string             `json:"ketua_kelas_nim"`
	KetuaKelasNama         string             `json:"ketua_kelas_nama"`
	DosenWaliID            string             `json:"dosen_wali_id,omitempty"`
	DosenWaliNama          string             `json:"dosen_wali_nama"`
	KondisiUmum            string             `json:"kondisi_umum"`
	KendalaAkademik        string             `json:"kendala_akademik"`
	KendalaNonAkademik     string             `json:"kendala_non_akademik"`
	AspirasiMahasiswa      string             `json:"aspirasi_mahasiswa"`
	MahasiswaPerhatian     []AttentionStudent `json:"mahasiswa_perhatian"`
	Status                 PerwalianStatus    `json:"status"`
	CatatanVerifikasiDosen string             `json:"catatan_verifikasi_dosen,omitempty"`
	DiverifikasiAt         *time.Time         `json:"diverifikasi_at,omitempty"`
	CreatedAt              time.Time          `json:"created_at"`
	UpdatedAt              time.Time          `json:"updated_at"`
}

func (r *ClassPerwalianReport) Editable() bool {
	if r == nil {
		return false
	}
	switch PerwalianStatus(strings.ToUpper(strings.TrimSpace(string(r.Status)))) {
	case PerwalianStatusDraf, PerwalianStatusDraft, PerwalianStatusTerkirim:
		return true
	default:
		return false
	}
}

func (r *ClassPerwalianReport) Deletable() bool {
	return r.Editable()
}
