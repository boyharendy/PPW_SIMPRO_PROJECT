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
	Skor      float64 // skor_rata_rata tersimpan; dihitung ulang oleh weighResponses bila ada jawaban per butir
	Answers   []recapAnswer
}

// weighResponses menghitung ulang skor tiap respons dari jawabannya menurut bobot aspek
// instrumen; respons tanpa jawaban per butir tetap memakai skor tersimpan.
func weighResponses(questions []*model.SurveyQuestion, responses []recapResponse) {
	for i, r := range responses {
		if len(r.Answers) == 0 {
			continue
		}
		answers := make([]*model.PartnerResponseAnswer, len(r.Answers))
		for j, a := range r.Answers {
			answers[j] = &model.PartnerResponseAnswer{QuestionID: a.QuestionID, Nilai: a.Nilai}
		}
		responses[i].Skor = model.WeightedScore(questions, answers)
	}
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

	weighResponses(questions, responses)
	for _, resp := range responses {
		s := resp.Skor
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
		b.sum += r.Skor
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

// satisfactionScores merangkum rata-rata dan jumlah responden per kode program.
func satisfactionScores(buckets map[string]*trendBucket) map[string]model.SatisfactionScore {
	out := make(map[string]model.SatisfactionScore, len(buckets))
	for k, b := range buckets {
		if b.count > 0 {
			out[k] = model.SatisfactionScore{Skor: b.sum / float64(b.count), Responden: b.count}
		}
	}
	return out
}

// responseRate membandingkan undangan yang diisi mitra dengan undangan terkirim. Input manual
// koordinator tidak berasal dari undangan, jadi tidak ikut agar nilainya tidak melebihi 100%.
func responseRate(totalInv, filledInv int) float64 {
	if totalInv <= 0 {
		return 0
	}
	return float64(min(filledInv, totalInv)) / float64(totalInv) * 100
}
