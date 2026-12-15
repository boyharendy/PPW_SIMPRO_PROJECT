package main

import (
	"simpro-backend/internal/model"
)

// seedPersonaRoles hanya memasang peran khusus akun persona (Pengelola Aduan & Dosen Verifikator)
// pada mode lokal agar alur layanan aduan & verifikasi publikasi bisa dicoba. Tidak ada data transaksi dummy: survei,
// publikasi, perjalanan, RKA, RPS, evaluasi, dan aduan dimulai kosong dan diisi lewat aplikasi.
func seedPersonaRoles(r repos) {
	// 5. Pengaturan Peran Khusus (Pengelola Aduan + PGL-K & Dosen Verifikator)
	if roles, _ := r.admin.GetUserRoles(); len(roles) == 0 {
		_ = r.admin.AssignUserRole(&model.UserRoleAssignment{
			ID:                  "ura-001",
			UserID:              "a0000000-0000-0000-0000-000000000002",
			NamaLengkap:         "Dr. Siti Nurhaliza, M.Kom.",
			Email:               "gkm@univ.ac.id",
			Role:                "PENGELOLA_ADUAN",
			PenangananKekerasan: true,
		})
		_ = r.admin.AssignUserRole(&model.UserRoleAssignment{
			ID:                  "ura-002",
			UserID:              "a0000000-0000-0000-0000-000000000003",
			NamaLengkap:         "Budi Santoso, S.Kom.",
			Email:               "admin@univ.ac.id",
			Role:                "PENGELOLA_ADUAN",
			PenangananKekerasan: false,
		})
		_ = r.admin.AssignUserRole(&model.UserRoleAssignment{
			ID:          "ura-003",
			UserID:      "a0000000-0000-0000-0000-000000000004",
			NamaLengkap: "Ir. Hendra Wijaya, M.Sc.",
			Email:       "dosen@univ.ac.id",
			Role:        "DOSEN_VERIFIKATOR",
		})
	}
}
