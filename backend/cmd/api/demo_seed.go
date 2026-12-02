package main

import (
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/pkg/permit"
)

func seedDemoData(r repos, ticketPepper string) {
	now := time.Now()
	exp := now.AddDate(0, 0, 30)

	// 1. Modul 7: Kepuasan Mitra (Templates, Invitations, Responses)
	if existing, _ := r.surveys.FindSurveys(); len(existing) == 0 {
		kpSurvey, err := r.surveys.CreateSurvey(&model.PartnerSurvey{
			ID:            "tmpl-kp-2025",
			Judul:         "Instrumen Evaluasi Kerja Praktik 2024/2025",
			Nama:          "Instrumen Evaluasi Kerja Praktik 2024/2025",
			Program:       model.ProgramKP,
			TahunAkademik: "2024/2025",
			SkalaMaks:     5,
			Status:        "AKTIF",
			IsActive:      true,
			Questions: []*model.SurveyQuestion{
				{ID: "q-kp-1", Aspek: "Kompetensi", Pertanyaan: "Penguasaan keilmuan dan penyelesaian masalah teknis", Bobot: 30, Urutan: 1, SkalaMin: 1, SkalaMax: 5, IsActive: true},
				{ID: "q-kp-2", Aspek: "Etika", Pertanyaan: "Kedisiplinan, kejujuran, dan kepatuhan standar kerja", Bobot: 25, Urutan: 2, SkalaMin: 1, SkalaMax: 5, IsActive: true},
				{ID: "q-kp-3", Aspek: "Komunikasi Mahasiswa", Pertanyaan: "Kemampuan komunikasi tim dan presentasi", Bobot: 25, Urutan: 3, SkalaMin: 1, SkalaMax: 5, IsActive: true},
				{ID: "q-kp-4", Aspek: "Koordinasi dengan Prodi", Pertanyaan: "Kemudahan administrasi dan pendampingan dosen", Bobot: 20, Urutan: 4, SkalaMin: 1, SkalaMax: 5, IsActive: true},
			},
		})
		if err == nil && kpSurvey != nil {
			_, _ = r.surveys.CreateInvitation(&model.PartnerInvitation{
				ID:               "inv-kp-001",
				SurveyID:         kpSurvey.ID,
				PartnerID:        "p0000000-0000-0000-0000-000000000001",
				NamaMitra:        "PT Telekomunikasi Indonesia",
				PlacementID:      "plc-001",
				NamaMahasiswa:    "Rian Pratama",
				Program:          "KP",
				AcademicPeriodID: "period-2024-ganjil",
				Periode:          "2024/2025 Ganjil",
				Token:            "tok-telkom-2025",
				NamaPembimbing:   "Ir. Joko Susanto",
				EmailTujuan:      "hrd@telkom.co.id",
				DikirimVia:       "WHATSAPP",
				Status:           "TERKIRIM",
				ExpiredAt:        &exp,
			})
			invFilled, _ := r.surveys.CreateInvitation(&model.PartnerInvitation{
				ID:               "inv-kp-002",
				SurveyID:         kpSurvey.ID,
				PartnerID:        "p0000000-0000-0000-0000-000000000002",
				NamaMitra:        "PT Bank Mandiri (Persero) Tbk",
				PlacementID:      "plc-002",
				NamaMahasiswa:    "Nadya Putri",
				Program:          "KP",
				AcademicPeriodID: "period-2024-ganjil",
				Periode:          "2024/2025 Ganjil",
				Token:            "tok-mandiri-2025",
				NamaPembimbing:   "Dewi Kartika, S.E.",
				EmailTujuan:      "campus.hiring@bankmandiri.co.id",
				DikirimVia:       "EMAIL",
				Status:           "TERKIRIM",
				ExpiredAt:        &exp,
			})
			if invFilled != nil {
				_ = r.surveys.SubmitResponse(&model.PartnerResponseSubmission{
					InvitationToken: invFilled.Token,
					SurveyID:        kpSurvey.ID,
					PartnerID:       invFilled.PartnerID,
					NamaMitra:       invFilled.NamaMitra,
					PlacementID:     invFilled.PlacementID,
					NamaMahasiswa:   invFilled.NamaMahasiswa,
					Program:         "KP",
					Periode:         "2024/2025 Ganjil",
					NamaPengisi:     "Dewi Kartika, S.E.",
					Jabatan:         "VP IT Talent Management",
					Sumber:          "TAUTAN_MITRA",
					SaranMasukan:    "Mahasiswa adaptif, disiplin, dan menguasai arsitektur backend modern.",
					Answers: []*model.PartnerResponseAnswer{
						{QuestionID: "q-kp-1", Aspek: "Kompetensi", Nilai: 5},
						{QuestionID: "q-kp-2", Aspek: "Etika", Nilai: 5},
						{QuestionID: "q-kp-3", Aspek: "Komunikasi Mahasiswa", Nilai: 4},
						{QuestionID: "q-kp-4", Aspek: "Koordinasi dengan Prodi", Nilai: 5},
					},
				})
			}
		}

		_, _ = r.surveys.CreateSurvey(&model.PartnerSurvey{
			ID:            "tmpl-psi-2025",
			Judul:         "Instrumen Kepuasan Mitra Proyek Sistem Informasi",
			Nama:          "Instrumen Kepuasan Mitra Proyek Sistem Informasi",
			Program:       model.ProgramPSI,
			TahunAkademik: "2024/2025",
			SkalaMaks:     5,
			Status:        "DRAF",
			IsActive:      false,
			Questions: []*model.SurveyQuestion{
				{ID: "q-psi-1", Aspek: "Kualitas Solusi", Pertanyaan: "Kesesuaian sistem dengan kebutuhan mitra", Bobot: 40, Urutan: 1, SkalaMin: 1, SkalaMax: 5, IsActive: true},
				{ID: "q-psi-2", Aspek: "Manajemen Proyek", Pertanyaan: "Ketepatan jadwal dan dokumentasi", Bobot: 30, Urutan: 2, SkalaMin: 1, SkalaMax: 5, IsActive: true},
				{ID: "q-psi-3", Aspek: "Kolaborasi Tim", Pertanyaan: "Komunikasi dengan stakeholder mitra", Bobot: 30, Urutan: 3, SkalaMin: 1, SkalaMax: 5, IsActive: true},
			},
		})
	}

	// 2. Modul 8: Publikasi Ilmiah (Verified Lecturer + Student Pending Verifikasi + Internal Review)
	if pubs, total, _ := r.pubs.FindAll("", "", 0, 10, 0); total == 0 && len(pubs) == 0 {
		_, _ = r.pubs.Create(&model.Publication{
			ID:                   "pub-001",
			Judul:                "Arsitektur Microservices Tangguh untuk Sistem Akademik Perguruan Tinggi",
			Tipe:                 model.PubJurnal,
			Jenis:                "JURNAL",
			Status:               model.PubStatusTerbit,
			TipePencatat:         "DOSEN",
			NamaJurnalKonferensi: "IEEE Access",
			NamaTarget:           "IEEE Access",
			Peringkat:            "SCOPUS_Q1",
			TahunTerbit:          2025,
			Tahun:                2025,
			DOI:                  "10.1109/ACCESS.2025.00123",
			URLPublikasi:         "https://doi.org/10.1109/ACCESS.2025.00123",
			CreatedBy:            "a0000000-0000-0000-0000-000000000004",
			StatusVerifikasi:     "TIDAK_PERLU",
			Authors: []*model.PublicationAuthor{
				{ID: "pa-1", UserID: "a0000000-0000-0000-0000-000000000004", NamaPenulis: "Ir. Hendra Wijaya, M.Sc.", TipePenulis: "DOSEN", Peran: "PENULIS_PERTAMA", Urutan: 1, PersentaseKontribusi: 60},
				{ID: "pa-2", UserID: "a0000000-0000-0000-0000-000000000005", NamaPenulis: "Rian Pratama", TipePenulis: "MAHASISWA", Peran: "ANGGOTA", Urutan: 2, PersentaseKontribusi: 40},
			},
		})

		_, _ = r.pubs.Create(&model.Publication{
			ID:                   "pub-002",
			Judul:                "Deteksi Anomali Jaringan Kampus Menggunakan Ensemble Machine Learning",
			Tipe:                 model.PubJurnal,
			Jenis:                "JURNAL",
			Status:               model.PubStatusMenungguVerifikasi,
			TipePencatat:         "MAHASISWA",
			NamaJurnalKonferensi: "Jurnal Nasional Teknik Elektro dan Teknologi Informasi (JNTETI)",
			NamaTarget:           "Jurnal Nasional Teknik Elektro dan Teknologi Informasi (JNTETI)",
			Peringkat:            "SINTA_2",
			TahunTerbit:          2025,
			Tahun:                2025,
			CreatedBy:            "a0000000-0000-0000-0000-000000000005",
			VerifikatorID:        "a0000000-0000-0000-0000-000000000004",
			StatusVerifikasi:     "MENUNGGU",
			Authors: []*model.PublicationAuthor{
				{ID: "pa-3", UserID: "a0000000-0000-0000-0000-000000000005", NamaPenulis: "Rian Pratama", TipePenulis: "MAHASISWA", Peran: "PENULIS_PERTAMA", Urutan: 1, PersentaseKontribusi: 60},
				{ID: "pa-4", UserID: "a0000000-0000-0000-0000-000000000004", NamaPenulis: "Ir. Hendra Wijaya, M.Sc.", TipePenulis: "DOSEN", Peran: "PEMBIMBING", Urutan: 2, PersentaseKontribusi: 40},
			},
		})

		pubRev, err := r.pubs.Create(&model.Publication{
			ID:                   "pub-003",
			Judul:                "Evaluasi Tata Kelola Data Pendidikan Tinggi Berbasis COBIT 2019",
			Tipe:                 model.PubProsiding,
			Jenis:                "PROSIDING",
			Status:               model.PubStatusReviewInternal,
			TipePencatat:         "DOSEN",
			NamaJurnalKonferensi: "International Conference on Data and Software Engineering (ICoDSE)",
			NamaTarget:           "International Conference on Data and Software Engineering (ICoDSE)",
			Peringkat:            "SCOPUS_Q3",
			TahunTerbit:          2025,
			Tahun:                2025,
			CreatedBy:            "a0000000-0000-0000-0000-000000000002",
			StatusVerifikasi:     "TIDAK_PERLU",
			Authors: []*model.PublicationAuthor{
				{ID: "pa-5", UserID: "a0000000-0000-0000-0000-000000000002", NamaPenulis: "Dr. Siti Nurhaliza, M.Kom.", TipePenulis: "DOSEN", Peran: "PENULIS_PERTAMA", Urutan: 1, PersentaseKontribusi: 100},
			},
		})
		if err == nil && pubRev != nil {
			_ = r.pubs.AddReview(&model.PublicationReview{
				ID:             "pubrev-001",
				PublicationID:  pubRev.ID,
				ReviewerID:     "a0000000-0000-0000-0000-000000000004",
				ReviewerNama:   "Ir. Hendra Wijaya, M.Sc.",
				DitetapkanOleh: "a0000000-0000-0000-0000-000000000001",
				Status:         "DITUGASKAN",
				TenggatReview:  now.AddDate(0, 0, 7).Format("2006-01-02"),
			})
		}
	}

	// 3. Modul 11: Tambah RPS yang ditugaskan ke Dosen (0004) & RPS siap disahkan Kaprodi
	if _, err := r.rps.FindByID("rps-002"); err != nil {
		sub2, createErr := r.rps.Create(&model.RpsSubmission{
			ID:                "rps-002",
			CourseID:          "course-si301",
			CourseName:        "Rekayasa Perangkat Lunak Berorientasi Objek (SI301)",
			AcademicPeriodID:  "period-2024-ganjil",
			TahunAkademik:     "2024/2025",
			Status:            model.RpsStatusDiajukan,
			DosenPenyusunID:   "a0000000-0000-0000-0000-000000000002",
			DosenPengampuNama: "Dr. Siti Nurhaliza, M.Kom.",
			NomorVersi:        1,
			DokumenURL:        "/uploads/rps/RPS_SI301_RPLBO_v1.pdf",
		})
		if createErr == nil && sub2 != nil {
			_ = r.rps.AssignReviewers(sub2.ID, []string{"a0000000-0000-0000-0000-000000000004"})
		}

		sub3, createErr3 := r.rps.Create(&model.RpsSubmission{
			ID:                "rps-003",
			CourseID:          "course-si302",
			CourseName:        "Arsitektur & Integrasi Sistem Enterprise (SI302)",
			AcademicPeriodID:  "period-2024-ganjil",
			TahunAkademik:     "2024/2025",
			Status:            model.RpsStatusDisetujui,
			DosenPenyusunID:   "a0000000-0000-0000-0000-000000000006",
			DosenPengampuNama: "Dr. Rina Fitriani, M.Kom.",
			NomorVersi:        1,
			DokumenURL:        "/uploads/rps/RPS_SI302_Enterprise_v1.pdf",
		})
		if createErr3 == nil && sub3 != nil {
			_ = r.rps.UpdateStatus(sub3.ID, model.RpsStatusDisetujui)
		}
	}

	// 4. Modul 13: Layanan Aduan Anonim (1 non-sensitif + 1 sensitif kekerasan)
	if list, total, _ := r.complaints.FindAll("", "", nil, 10, 0); total == 0 && len(list) == 0 {
		today := now.Format("2006-01-02")
		deadline := now.AddDate(0, 0, 5)
		c1, err := r.complaints.Create(&model.Complaint{
			ID:               "adu-001",
			NomorAduan:       "ADU-2025-0001",
			KodeTiketHash:    permit.TicketHash([]byte(ticketPepper), "ADU-DEMO-FASI-0001"),
			Kategori:         model.ComplaintCatFasilitas,
			Judul:            "Pendingin Ruangan Lab Pemrograman Lantai 3 Tidak Berfungsi",
			IsiAduan:         "Dua unit AC di Lab Pemrograman 2 mati sejak awal pekan sehingga ruang praktikum sangat panas.",
			Status:           model.ComplaintStatusDitindaklanjuti,
			IsSensitif:       false,
			TanggalPengaduan: today,
			TanggalDiterima:  today,
		})
		if err == nil && c1 != nil {
			_ = r.complaints.AddDisposition(&model.ComplaintDisposition{
				ID:                   "disp-001",
				ComplaintID:          c1.ID,
				DariPetugasID:        "a0000000-0000-0000-0000-000000000002",
				KepadaPetugasID:      "a0000000-0000-0000-0000-000000000004",
				UnitTujuan:           "Koordinator Laboratorium",
				CatatanDisposisi:     "Mohon koordinasi pengecekan teknisi sarana prasarana gedung.",
				DeadlineTindakLanjut: &deadline,
				Status:               "AKTIF",
			})
			_ = r.complaints.AddMessage(&model.ComplaintMessage{
				ID:                "msg-001",
				ComplaintID:       c1.ID,
				SenderType:        "PETUGAS",
				SenderID:          "a0000000-0000-0000-0000-000000000002",
				IsCatatanInternal: false,
				Pesan:             "Laporan telah diverifikasi dan diteruskan ke pengelola fasilitas laboratorium.",
			})
		}

		_, _ = r.complaints.Create(&model.Complaint{
			ID:               "adu-002",
			NomorAduan:       "ADU-2025-0002",
			KodeTiketHash:    permit.TicketHash([]byte(ticketPepper), "ADU-DEMO-PPKS-0002"),
			Kategori:         model.ComplaintCatPerundunganKekerasan,
			Judul:            "Laporan Intimidasi Verbal pada Kegiatan Kelompok",
			IsiAduan:         "Terjadi intimidasi berulang terhadap anggota kelompok selama pengerjaan tugas lapangan.",
			Status:           model.ComplaintStatusDiverifikasi,
			IsSensitif:       true,
			TanggalPengaduan: today,
			TanggalDiterima:  today,
		})
	}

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
