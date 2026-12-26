package export_test

import (
	"strings"
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/pkg/export"
)

func TestExportServices(t *testing.T) {
	// 1. Test Survey Recap CSV
	surveyRecap := &model.SurveyRecap{
		Judul:          "Survei Kepuasan Mitra 2024",
		TotalUndangan:  20,
		TotalResponden: 18,
		ResponseRate:   90.0,
		SkorRataRata:   4.75,
		SkorPerAspek: map[string]float64{
			"Kompetensi Teknis":  4.8,
			"Integritas & Etika": 4.7,
		},
		SkorPerProgram: map[string]float64{
			"KP": 4.75,
		},
	}
	surveyCSV := export.ExportSurveyRecapCSV(surveyRecap)
	if len(surveyCSV) == 0 || !strings.Contains(string(surveyCSV), "Survei Kepuasan Mitra 2024") {
		t.Fatalf("ExportSurveyRecapCSV failed or missing content")
	}

	// 2. Test Publication Recap CSV
	pubs := []*model.Publication{
		{
			Judul:            "Studi Analisis Sentimen Indonesia",
			Tipe:             model.PubJurnalInternasional,
			Status:           model.PubStatusTerbit,
			TahunTerbit:      2024,
			Peringkat:        "SCOPUS_Q2",
			StatusVerifikasi: "TERVERIFIKASI",
		},
	}
	pubCSV := export.ExportPublicationRecapCSV(pubs)
	if len(pubCSV) == 0 || !strings.Contains(string(pubCSV), "Studi Analisis Sentimen Indonesia") {
		t.Fatalf("ExportPublicationRecapCSV failed or missing content")
	}

	// 3. Test Trip Recap CSV
	tripRecap := &model.TripRecap{
		TotalPerjalanan:     5,
		TotalEstimasiBiaya:  25000000,
		TotalRealisasiBiaya: 23500000,
		StatusDistribusi: map[string]int{
			"SELESAI": 5,
		},
	}
	tripCSV := export.ExportTripRecapCSV(tripRecap)
	if len(tripCSV) == 0 || !strings.Contains(string(tripCSV), "LAPORAN REKAPITULASI PERJALANAN DINAS") {
		t.Fatalf("ExportTripRecapCSV failed or missing content")
	}

	// 4. Test RKA Serapan CSV
	rkaSerapan := &model.RkaSerapan{
		TahunAnggaran:     "2025",
		PaguTotal:         250000000,
		TotalTerpakai:     187500000,
		PersentaseSerapan: 75.0,
		SerapanPerTriwulan: map[string]float64{
			"TW 1": 50000000,
		},
		SerapanPerPos: map[string]float64{
			"Belanja ATK": 8000000,
		},
	}
	rkaCSV := export.ExportRkaSerapanCSV(rkaSerapan)
	if len(rkaCSV) == 0 || !strings.Contains(string(rkaCSV), "250000000") {
		t.Fatalf("ExportRkaSerapanCSV failed or missing content")
	}

	// 5. Test Evaluation Recap CSV
	evalRecap := &model.EvaluationRecap{
		TotalEvaluasi:          12,
		PersentaseSubmitted:    100.0,
		RataRataKepuasanMhs:    4.6,
		RataRataKelulusan:      92.5,
		PersentaseCpmkTercapai: 88.0,
	}
	evalCSV := export.ExportEvaluationRecapCSV(evalRecap)
	if len(evalCSV) == 0 || !strings.Contains(string(evalCSV), "LAPORAN REKAPITULASI POST-EVALUASI") {
		t.Fatalf("ExportEvaluationRecapCSV failed or missing content")
	}
}

func TestExportRkaSerapanWritesPercentages(t *testing.T) {
	out := string(export.ExportRkaSerapanCSV(&model.RkaSerapan{
		SerapanPerTriwulan: map[string]float64{"TW2": 5, "TW1": 17.5},
		SerapanPerPos:      map[string]float64{"521111": 17.5},
	}))
	for _, want := range []string{"TRIWULAN RENCANA,SERAPAN (%)", "TW1,17.50%\nTW2,5.00%", "521111,17.50%"} {
		if !strings.Contains(strings.ReplaceAll(out, "\r\n", "\n"), want) {
			t.Errorf("ekspor serapan tidak memuat %q:\n%s", want, out)
		}
	}
}

func TestExportsUseReadableLabels(t *testing.T) {
	rps := string(export.ExportRpsRecapCSV(&model.RpsRecap{StatusDistribusi: map[string]int{"DISAHKAN_KAPRODI": 1, "PERLU_REVISI": 2}}))
	trip := string(export.ExportTripRecapCSV(&model.TripRecap{
		TotalEstimasiBiaya: 3000000, EstimasiTerealisasi: 1700000, TotalRealisasiBiaya: 1680000, StatusDistribusi: map[string]int{"SELESAI": 1},
	}))
	survey := string(export.ExportSurveyRecapCSV(&model.SurveyRecap{TotalResponden: 2}))
	for out, wants := range map[string][]string{
		rps:    {"Disahkan Kaprodi,1", "Perlu Revisi,2"},
		trip:   {"Selisih Estimasi dan Realisasi (Rp),20000", "Selesai,1"},
		survey: {"Tingkat Respons Undangan,Belum ada data"},
	} {
		for _, want := range wants {
			if !strings.Contains(out, want) {
				t.Errorf("ekspor tidak memuat %q:\n%s", want, out)
			}
		}
	}
}

func TestPublicationExportOnlyCountsVerifiedWork(t *testing.T) {
	out := string(export.ExportPublicationRecapCSV([]*model.Publication{
		{Judul: "Dosen", Status: model.PubStatusTerbit, StatusVerifikasi: "TIDAK_PERLU", Peringkat: "SINTA_3"},
		{Judul: "Mahasiswa sah", TipePencatat: "MAHASISWA", StatusVerifikasi: "TERVERIFIKASI"},
		{Judul: "Mahasiswa menunggu", TipePencatat: "MAHASISWA", StatusVerifikasi: "MENUNGGU"},
		{Judul: "Mahasiswa draf", TipePencatat: "MAHASISWA"},
		{Judul: "Ditolak", Status: model.PubStatusDitolak, StatusVerifikasi: "TIDAK_PERLU"},
	}))
	if !strings.Contains(out, "Total Naskah,2") || !strings.Contains(out, "Sinta 3") {
		t.Errorf("rekap harus memuat dua karya yang sah:\n%s", out)
	}
}
