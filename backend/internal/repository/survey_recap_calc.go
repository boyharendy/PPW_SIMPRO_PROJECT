package repository

import (
	"sort"

	"simpro-backend/internal/model"
)

// Perhitungan rekap kepuasan mitra yang dipakai bersama oleh
// implementasi Supabase dan in-memory, supaya keduanya memberi angka yang sama.

type recapAnswer struct {
	QuestionID string
	Aspek      string
	Nilai      int
}

type recapResponse struct {
	PartnerID string
	Skor      float64 // skor_rata_rata tersimpan; dipakai bila jawaban per butir tidak ada
	Answers   []recapAnswer
}

// score mengembalikan rata-rata nilai jawaban, atau skor tersimpan bila tidak ada jawaban.
func (r recapResponse) score() float64 {
	if len(r.Answers) == 0 {
		return r.Skor
	}
	sum := 0
	for _, a := range r.Answers {
		sum += a.Nilai
	}
	return float64(sum) / float64(len(r.Answers))
}

type recapNumbers struct {
	Responden    int
	SkorRataRata float64
	SkorPerAspek map[string]float64
	SkorPerMitra map[string]float64
}

// computeRecap menghitung indeks keseluruhan, per aspek, dan per mitra dari respons yang sah.
func computeRecap(questions []*model.SurveyQuestion, responses []recapResponse) recapNumbers {
	questionAspect := make(map[string]string, len(questions))
	for _, q := range questions {
		questionAspect[q.ID] = q.Aspek
	}

	aspectSum := map[string]float64{}
	aspectCount := map[string]int{}
	partnerSum := map[string]float64{}
	partnerCount := map[string]int{}
	total := 0.0

	for _, resp := range responses {
		s := resp.score()
		total += s
		if resp.PartnerID != "" {
			partnerSum[resp.PartnerID] += s
			partnerCount[resp.PartnerID]++
		}
		for _, a := range resp.Answers {
			aspek := a.Aspek
			if aspek == "" {
				aspek = questionAspect[a.QuestionID]
			}
			if aspek == "" {
				continue
			}
			aspectSum[aspek] += float64(a.Nilai)
			aspectCount[aspek]++
		}
	}

	out := recapNumbers{
		Responden:    len(responses),
		SkorPerAspek: map[string]float64{},
		SkorPerMitra: map[string]float64{},
	}
	if len(responses) > 0 {
		out.SkorRataRata = total / float64(len(responses))
	}
	for k, sum := range aspectSum {
		out.SkorPerAspek[k] = sum / float64(aspectCount[k])
	}
	for k, sum := range partnerSum {
		out.SkorPerMitra[k] = sum / float64(partnerCount[k])
	}
	return out
}

// trendBucket menampung respons satu periode (tahun akademik) untuk tren antar periode.
type trendBucket struct {
	sum   float64
	count int
}

func addTrend(buckets map[string]*trendBucket, periode string, responses []recapResponse) {
	if periode == "" || len(responses) == 0 {
		return
	}
	b, ok := buckets[periode]
	if !ok {
		b = &trendBucket{}
		buckets[periode] = b
	}
	for _, r := range responses {
		b.sum += r.score()
		b.count++
	}
}

// trendPoints mengurutkan tren dari periode terlama ke terbaru.
func trendPoints(buckets map[string]*trendBucket) []*model.SurveyTrendPoint {
	periods := make([]string, 0, len(buckets))
	for p := range buckets {
		periods = append(periods, p)
	}
	sort.Strings(periods)
	points := make([]*model.SurveyTrendPoint, 0, len(periods))
	for _, p := range periods {
		b := buckets[p]
		if b.count == 0 {
			continue
		}
		points = append(points, &model.SurveyTrendPoint{
			Periode:      p,
			SkorRataRata: b.sum / float64(b.count),
			Responden:    b.count,
		})
	}
	return points
}

// recapProgram menyamakan nama panjang program dengan kode KP/PSI/PDLK agar
// instrumen dengan penulisan berbeda dihitung sebagai satu program.
func recapProgram(p model.PartnerProgramType) string {
	switch p {
	case model.ProgramKerjaPraktik:
		return string(model.ProgramKP)
	case model.ProgramProyekSistemInformasi:
		return string(model.ProgramPSI)
	case model.ProgramPembelajaranLuarKampus:
		return string(model.ProgramPDLK)
	}
	return string(p)
}

// bucketScores mengembalikan rata-rata per kunci; kunci tanpa respons tidak dimuat.
func bucketScores(buckets map[string]*trendBucket) map[string]float64 {
	out := make(map[string]float64, len(buckets))
	for k, b := range buckets {
		if b.count > 0 {
			out[k] = b.sum / float64(b.count)
		}
	}
	return out
}

func responseRate(totalInv, totalResponden int) float64 {
	if totalInv > 0 {
		return float64(totalResponden) / float64(totalInv) * 100
	}
	if totalResponden > 0 {
		return 100
	}
	return 0
}
