package repository

import (
	"testing"

	"simpro-backend/internal/model"
)

func TestResponseRateIgnoresManualEntries(t *testing.T) {
	for _, tc := range []struct {
		sent, filled int
		want         float64
	}{{1, 1, 100}, {4, 1, 25}, {0, 0, 0}, {1, 2, 100}} {
		if got := responseRate(tc.sent, tc.filled); got != tc.want {
			t.Errorf("responseRate(%d, %d) = %v, want %v", tc.sent, tc.filled, got, tc.want)
		}
	}
}

func TestTripRecapSkipsRejectedCosts(t *testing.T) {
	recap := computeTripRecap([]*model.TravelOrder{
		{Status: model.TripStatusSelesai, TotalEstimasiBiaya: 1700, TotalRealisasiBiaya: 1680, Costs: []*model.TravelCost{{Komponen: "TRANSPORTASI", NominalEstimasi: 1700, NominalRealisasi: 1680}}},
		{Status: model.TripStatusDitolak, TotalEstimasiBiaya: 2100, Costs: []*model.TravelCost{{Komponen: "TRANSPORTASI", NominalEstimasi: 2100}}},
		{Status: model.TripStatusDraf, TotalEstimasiBiaya: 900},
		{Status: model.TripStatusDisetujui, TotalEstimasiBiaya: 500},
	})
	if recap.TotalPerjalanan != 4 || recap.TotalEstimasiBiaya != 2200 || recap.EstimasiTerealisasi != 1700 {
		t.Errorf("total=%d estimasi=%v terealisasi=%v", recap.TotalPerjalanan, recap.TotalEstimasiBiaya, recap.EstimasiTerealisasi)
	}
	if got := recap.PerKomponen["TRANSPORTASI"].Estimasi; got != 1700 {
		t.Errorf("estimasi komponen = %v, want 1700", got)
	}
}

func TestEvaluationRecapCountsReachedOutcomes(t *testing.T) {
	recap := computeEvaluationRecap([]*model.CourseEvaluation{
		{IndeksKepuasanMhs: 4, CPMKList: []*model.CpmkEvaluation{{TargetKetercapaian: 75, RealisasiKetercapaian: 82}, {TargetKetercapaian: 75, RealisasiKetercapaian: 71}}},
		{},
	})
	if recap.PersentaseCpmkTercapai != 50 || recap.RataRataKepuasanMhs != 4 {
		t.Errorf("cpmk=%v kepuasan=%v", recap.PersentaseCpmkTercapai, recap.RataRataKepuasanMhs)
	}
}
