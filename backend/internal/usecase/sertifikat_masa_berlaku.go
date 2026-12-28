package usecase

import (
	"fmt"
	"strings"
	"time"

	"simpro-backend/internal/model"
)

// Masa berlaku sertifikat dihitung dari tanggal kedaluwarsa setiap kali data
// dibaca, sehingga status "segera kedaluwarsa" dan "kedaluwarsa" selalu mengikuti
// tanggal hari ini tanpa perlu disimpan di database.

// batasSegeraKedaluwarsa: sertifikat dianggap segera kedaluwarsa bila masa
// berlakunya tinggal 30 hari atau kurang (sesuai halaman Rekap & Masa Berlaku).
const batasSegeraKedaluwarsa = 30

// tanggalHariIni mengembalikan tanggal hari ini (WIB) tanpa jam, supaya hasilnya
// sama di mana pun server berjalan.
func tanggalHariIni(now time.Time) time.Time {
	n := now.In(model.WIB)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

// tanggalKedaluwarsa mengembalikan tanggal kedaluwarsa sertifikat. ok=false bila
// sertifikat berlaku seumur hidup atau tanggalnya kosong/tidak terbaca.
func tanggalKedaluwarsa(c *model.StudentCertificate) (time.Time, bool) {
	if c == nil || c.IsSeumurHidup || c.TanggalKedaluwarsa == nil {
		return time.Time{}, false
	}
	raw := strings.TrimSpace(*c.TanggalKedaluwarsa)
	if len(raw) > 10 {
		raw = raw[:10]
	}
	t, err := time.Parse("2006-01-02", raw)
	return t, err == nil
}

// masaBerlaku: kedaluwarsa bila tanggal kedaluwarsanya sudah lewat (hari terakhir
// masih berlaku); segera bila sisa masa berlakunya batasSegeraKedaluwarsa hari
// atau kurang.
func masaBerlaku(c *model.StudentCertificate, now time.Time) (kedaluwarsa, segera bool) {
	exp, ok := tanggalKedaluwarsa(c)
	if !ok {
		return false, false
	}
	today := tanggalHariIni(now)
	if exp.Before(today) {
		return true, false
	}
	return false, !exp.After(today.AddDate(0, 0, batasSegeraKedaluwarsa))
}

// denganMasaBerlaku menyalin sertifikat lalu mengisi status masa berlakunya.
// Salinan dipakai agar data di repositori tidak ikut berubah.
func denganMasaBerlaku(c *model.StudentCertificate, now time.Time) *model.StudentCertificate {
	if c == nil {
		return nil
	}
	cp := *c
	cp.IsKedaluwarsa, cp.IsSegeraKedaluwarsa = masaBerlaku(c, now)
	return &cp
}

// sudahDiganti: sertifikat dianggap sudah diganti bila pemiliknya mengajukan
// sertifikat lain dengan jenis yang sama dan tanggal terbit lebih baru, yang
// sedang diverifikasi atau sudah terverifikasi.
func sudahDiganti(c *model.StudentCertificate, milikMahasiswa []*model.StudentCertificate) bool {
	jenis := strings.TrimSpace(c.JenisSertifikasi)
	for _, o := range milikMahasiswa {
		if o.ID == c.ID || (o.Status != "MENUNGGU" && o.Status != "TERVERIFIKASI") {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(o.JenisSertifikasi), jenis) && o.TanggalTerbit > c.TanggalTerbit {
			return true
		}
	}
	return false
}

// pengingatMasaBerlaku menambahkan tugas di beranda mahasiswa untuk sertifikat
// terverifikasi yang segera atau sudah kedaluwarsa. Tugas muncul mulai 30 hari
// sebelum kedaluwarsa sampai 30 hari sesudahnya, atau selama dua minggu setelah
// prodi mengirim pengingat, dan hilang bila mahasiswa mengajukan sertifikat pengganti.
func pengingatMasaBerlaku(p *affairsPart, c *model.StudentCertificate, milikMahasiswa []*model.StudentCertificate, now time.Time, link string) {
	kedaluwarsa, segera := masaBerlaku(c, now)
	if c.Status != "TERVERIFIKASI" || (!kedaluwarsa && !segera) || sudahDiganti(c, milikMahasiswa) {
		return
	}
	exp, _ := tanggalKedaluwarsa(c)
	manual := c.TanggalNotifikasiKedaluwarsa != nil && recent(c.TanggalNotifikasiKedaluwarsa, now)
	if !manual && tanggalHariIni(now).After(exp.AddDate(0, 0, batasSegeraKedaluwarsa)) {
		return
	}
	sejak, tipe := exp, notifWarn
	judul := "Sertifikat sudah kedaluwarsa"
	pesan := fmt.Sprintf("%s berakhir pada %s. Unggah sertifikat baru setelah diperpanjang.", c.JenisSertifikasi, exp.Format("02-01-2006"))
	if segera {
		sejak, tipe = exp.AddDate(0, 0, -batasSegeraKedaluwarsa), notifAction
		judul = "Sertifikat segera kedaluwarsa"
		pesan = fmt.Sprintf("%s berlaku sampai %s. Siapkan perpanjangannya.", c.JenisSertifikasi, exp.Format("02-01-2006"))
	}
	if manual && c.TanggalNotifikasiKedaluwarsa.After(sejak) {
		// Pengingat dari prodi membuat notifikasinya muncul lagi sebagai pesan baru.
		sejak = *c.TanggalNotifikasiKedaluwarsa
		pesan = "Prodi mengingatkan: " + pesan
	}
	p.add("certificate-expiry", c.ID, sejak, tipe, judul, pesan, link)
}
