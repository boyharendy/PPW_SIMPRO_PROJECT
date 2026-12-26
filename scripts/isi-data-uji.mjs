// Mengisi data contoh lewat API, mengikuti alur kerja tiap peran.
// Hanya untuk server lokal mode development (data di memori, hilang saat backend dimulai ulang).
// Pakai: node scripts/isi-data-uji.mjs [port]
const port = Number(process.argv[2] || 8080);
const API = `http://127.0.0.1:${port}/api/v1`;

const hasil = { ok: 0, gagal: [] };
const uuid = () => globalThis.crypto.randomUUID();
const hari = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
};
const tahunIni = new Date().getFullYear();

async function panggil(metode, jalur, sesi, isi) {
  const form = isi instanceof FormData;
  const res = await fetch(API + jalur, {
    method: metode,
    headers: {
      ...(form || isi === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(sesi ? { Authorization: `Bearer ${sesi.token}` } : {}),
    },
    body: form ? isi : isi === undefined ? undefined : JSON.stringify(isi),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(`${res.status} ${json.message || ''} ${JSON.stringify(json.error || json.errors || '')}`.trim());
  }
  return json.data;
}

async function langkah(nama, fn) {
  try {
    const data = await fn();
    hasil.ok += 1;
    console.log(`  ok     ${nama}`);
    return data;
  } catch (err) {
    hasil.gagal.push(`${nama}: ${err.message}`);
    console.log(`  GAGAL  ${nama}: ${err.message}`);
    return undefined;
  }
}

// Akun lokal dalam memori; peran lainnya dipegang akun `dosen`.
const pemegang = {
  KAPRODI: 'kaprodi', GKM: 'gkm', PENGELOLA_ADUAN: 'gkm', PETUGAS_KEKERASAN: 'gkm', ADMIN_PRODI: 'admin', MAHASISWA: 'mahasiswa',
};

async function masuk(role) {
  const username = pemegang[role] ?? 'dosen';
  const awal = await panggil('POST', '/auth/login', null, { username, password: 'password123' });
  const data = await panggil('POST', '/auth/switch-role', { token: awal.tokens.access_token }, { role });
  return { token: data.tokens.access_token, user: data.user, role };
}

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const berkas = (isi, nama, tipe, lain = {}) => {
  const form = new FormData();
  form.set('file', new Blob([isi], { type: tipe }), nama);
  for (const [k, v] of Object.entries(lain)) form.set(k, v);
  return form;
};

const peranDipakai = [
  'KAPRODI', 'GKM', 'ADMIN_PRODI', 'DOSEN', 'DOSEN_VERIFIKATOR', 'MAHASISWA', 'PENGELOLA_ADUAN',
  'PETUGAS_KEKERASAN', 'KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK',
];

// Data contoh hanya untuk penyimpanan memori; database Supabase dipakai bersama.
if ((await panggil('GET', '/health'))?.storage === 'supabase') {
  console.log('Backend ini menyimpan ke Supabase. Data contoh tidak diisikan ke sana.');
  process.exit(0);
}

const p = {};
for (const role of peranDipakai) p[role] = await masuk(role);
// Persona GKM juga dosen; sesi ini dipakai saat ia bertindak sebagai dosen (penulis, reviewer, pengampu).
const sesiGkm = await masuk('GKM');
const alih = await panggil('POST', '/auth/switch-role', sesiGkm, { role: 'DOSEN' });
const dosenLain = { token: alih.tokens.access_token, user: alih.user, role: 'DOSEN' };
const { KAPRODI: kaprodi, GKM: gkm, ADMIN_PRODI: admin, DOSEN: dosen, DOSEN_VERIFIKATOR: verifikator, MAHASISWA: mhs } = p;

if ((await panggil('GET', '/publications', kaprodi))?.length && !process.argv.includes('--tambah')) {
  console.log('Server ini sudah berisi data. Jalankan dengan --tambah bila tetap ingin mengisi lagi.');
  process.exit(0);
}

// ---------------------------------------------------------------- Data referensi
console.log('\nData referensi');
const tahunAkademik = `${tahunIni}/${tahunIni + 1}`;
const periode = await langkah(`Periode ${tahunAkademik} Ganjil`, () =>
  panggil('POST', '/ref/academic-periods', admin, {
    tahun_akademik: tahunAkademik, semester: 'GANJIL', tanggal_mulai: `${tahunIni}-09-01`, tanggal_selesai: `${tahunIni + 1}-01-31`, is_active: true,
  }));
const mk = {};
const mkAda = (await panggil('GET', '/ref/courses', admin)) || [];
for (const [kode, nama, sks] of [['SI401', 'Tata Kelola Teknologi Informasi', 3], ['SI402', 'Analitika Data Bisnis', 3], ['SI403', 'Interaksi Manusia dan Komputer', 2]]) {
  mk[kode] = mkAda.find((c) => c.kode_mk === kode) || await langkah(`Mata kuliah ${kode}`, () => panggil('POST', '/ref/courses', admin, { kode_mk: kode, nama_mk: nama, sks, is_active: true }));
}
const kelas = {};
const kelasAda = (await panggil('GET', '/ref/course-classes', admin)) || [];
for (const [kode, huruf, pengampu, jumlah] of [['SI401', 'A', dosen.user.id, 34], ['SI402', 'A', dosen.user.id, 30], ['SI403', 'B', gkm.user.id, 28]]) {
  kelas[kode] = kelasAda.find((c) => c.course_id === mk[kode]?.id && c.academic_period_id === periode?.id && c.kode_kelas === huruf) || await langkah(`Kelas ${kode}-${huruf}`, () =>
    panggil('POST', '/ref/course-classes', admin, {
      course_id: mk[kode]?.id, academic_period_id: periode?.id, kode_kelas: huruf, dosen_pengampu_id: pengampu, jumlah_mahasiswa: jumlah,
    }));
}
const mitra = {};
for (const [kunci, nama, kontak, email, telp, sesi] of [
  ['nusa', 'PT Nusantara Data Solusi', 'Maya Lestari', 'maya.lestari@example.com', '081200000011', p.KOORDINATOR_KP],
  ['kreasi', 'CV Kreasi Digital Mandiri', 'Dimas Prakoso', 'dimas.prakoso@example.com', '081200000012', p.KOORDINATOR_PSI],
  ['dinas', 'Dinas Kominfo Kota', 'Ratna Dewi', 'ratna.dewi@example.com', '081200000013', p.KOORDINATOR_PDLK],
]) {
  mitra[kunci] = await langkah(`Mitra ${nama}`, () =>
    panggil('POST', '/ref/partners', sesi, { nama_instansi: nama, nama_kontak: kontak, email_kontak: email, no_telepon: telp, alamat: 'Jl. Contoh No. 1' }));
}

// ---------------------------------------------------------------- Kepuasan mitra
console.log('\nKepuasan mitra');
const butir = [
  ['Kompetensi Teknis', 'Kemampuan mahasiswa menerapkan ilmu pada pekerjaan', 30],
  ['Etika dan Disiplin', 'Kehadiran, sikap, dan kepatuhan pada aturan', 25],
  ['Komunikasi Mahasiswa', 'Kejelasan komunikasi dengan tim dan pembimbing', 25],
  ['Koordinasi dengan Prodi', 'Kemudahan koordinasi dengan koordinator program', 20],
].map(([aspek, pertanyaan, bobot], i) => ({ aspek, pertanyaan, bobot, urutan: i + 1, skala_min: 1, skala_max: 5, is_active: true }));

async function instrumen(sesi, program, nama, tahun, aktifkan) {
  const s = await langkah(`Instrumen ${nama}`, () =>
    panggil('POST', '/surveys', sesi, { judul: nama, nama, program, tahun_akademik: tahun, skala_maks: 5, status: 'DRAF', is_active: false, questions: butir }));
  if (s && aktifkan) await langkah(`Aktifkan ${nama}`, () => panggil('POST', `/surveys/templates/${s.id}/activate`, sesi));
  return s;
}
let urutanNim = 0;
async function undang(sesi, s, m, program, mahasiswa, via = 'EMAIL') {
  const nim = `12012300${String(++urutanNim).padStart(2, '0')}`;
  return langkah(`Undangan ${m?.nama_instansi} / ${mahasiswa}`, () =>
    panggil('POST', '/surveys/invitations', sesi, {
      survey_id: s?.id, partner_id: m?.id, nama_mitra: m?.nama_instansi, nama_mahasiswa: mahasiswa, nim, program,
      nama_pembimbing: m?.nama_kontak, email_tujuan: m?.email_kontak, dikirim_via: via, periode: tahunAkademik,
    }));
}
const jawaban = (s, nilai) => (s?.questions || []).map((q, i) => ({ question_id: q.id, aspek: q.aspek, nilai: nilai[i] }));
async function isiManual(sesi, s, m, program, mahasiswa, nama, jabatan, nilai, saran) {
  return langkah(`Input manual ${m?.nama_instansi}`, () =>
    panggil('POST', '/surveys/manual-responses', sesi, {
      survey_id: s?.id, partner_id: m?.id, nama_mitra: m?.nama_instansi, nama_mahasiswa: mahasiswa, program, nama_pengisi: nama, jabatan,
      alasan_input_manual: 'Penilaian diterima lewat formulir kertas', saran_masukan: saran, sumber: 'INPUT_KOORDINATOR', answers: jawaban(s, nilai),
    }));
}

const kpLama = await instrumen(p.KOORDINATOR_KP, 'KP', `Kepuasan Mitra Kerja Praktik ${tahunIni - 1}`, `${tahunIni - 1}/${tahunIni}`, true);
await isiManual(p.KOORDINATOR_KP, kpLama, mitra.nusa, 'KP', 'Fajar Pratama', 'Maya Lestari', 'Manajer SDM', [4, 4, 3, 4], 'Pembekalan awal perlu diperpanjang.');
await isiManual(p.KOORDINATOR_KP, kpLama, mitra.kreasi, 'KP', 'Laras Ayu', 'Dimas Prakoso', 'Kepala Tim', [3, 4, 4, 3], 'Laporan mingguan sebaiknya rutin.');
if (kpLama) await langkah('Arsipkan instrumen KP tahun lalu', () => panggil('POST', `/surveys/templates/${kpLama.id}/archive`, p.KOORDINATOR_KP));

const kp = await instrumen(p.KOORDINATOR_KP, 'KP', `Kepuasan Mitra Kerja Praktik ${tahunIni}`, tahunAkademik, true);
const u1 = await undang(p.KOORDINATOR_KP, kp, mitra.nusa, 'KP', 'Rian Pratama');
if (u1) {
  await langkah('Kirim tautan undangan', () => panggil('POST', `/surveys/invitations/${u1.id}/send`, p.KOORDINATOR_KP));
  await langkah('Mitra membuka tautan', () => panggil('GET', `/public/surveys/${u1.token}`));
  await langkah('Mitra mengisi kuesioner', () =>
    panggil('POST', `/public/surveys/${u1.token}/submit`, null, {
      nama_pengisi: 'Maya Lestari', jabatan: 'Manajer SDM', saran_masukan: 'Mahasiswa cepat belajar dan rapi dalam dokumentasi.', answers: jawaban(kp, [5, 5, 4, 4]),
    }));
}
const u2 = await undang(p.KOORDINATOR_KP, kp, mitra.kreasi, 'KP', 'Nadia Putri', 'WHATSAPP');
if (u2) {
  await langkah('Kirim tautan undangan', () => panggil('POST', `/surveys/invitations/${u2.id}/send`, p.KOORDINATOR_KP));
  await langkah('Pengingat undangan', () => panggil('POST', `/surveys/invitations/${u2.id}/remind`, p.KOORDINATOR_KP));
}
const u3 = await undang(p.KOORDINATOR_KP, kp, mitra.dinas, 'KP', 'Bagas Saputra');
if (u3) await langkah('Batalkan undangan', () => panggil('POST', `/surveys/invitations/${u3.id}/cancel`, p.KOORDINATOR_KP));

const psi = await instrumen(p.KOORDINATOR_PSI, 'PSI', `Kepuasan Mitra Proyek SI ${tahunIni}`, tahunAkademik, true);
await isiManual(p.KOORDINATOR_PSI, psi, mitra.kreasi, 'PSI', 'Sinta Maharani', 'Dimas Prakoso', 'Kepala Tim', [4, 5, 4, 5], 'Produk proyek sudah dipakai tim internal.');
await undang(p.KOORDINATOR_PSI, psi, mitra.nusa, 'PSI', 'Yoga Aditya');
const pdlk = await instrumen(p.KOORDINATOR_PDLK, 'PDLK', `Kepuasan Mitra Belajar di Luar Kampus ${tahunIni}`, tahunAkademik, false);

// ---------------------------------------------------------------- Publikasi
console.log('\nPublikasi');
const penulis = (sesi, tipe, peran, urutan, persen) => ({
  user_id: sesi.user.id, nama_penulis: sesi.user.nama_lengkap, tipe_penulis: tipe, peran, urutan, persentase_kontribusi: persen,
});
const luar = (nama, tipe, urutan, persen) => ({ nama_penulis: nama, tipe_penulis: tipe, peran: 'ANGGOTA', urutan, persentase_kontribusi: persen });
async function publikasi(sesi, judul, jenis, target, peringkat, tahun, authors, lain = {}) {
  return langkah(`Publikasi "${judul}"`, () =>
    panggil('POST', '/publications', sesi, {
      judul, jenis, tipe: jenis, nama_target: target, nama_jurnal_konferensi: target, peringkat, tahun, tahun_terbit: tahun,
      status: 'DRAF', tipe_pencatat: sesi.role === 'MAHASISWA' ? 'MAHASISWA' : 'DOSEN', authors, ...lain,
    }));
}
const tahap = (sesi, pub, status, bukti, catatan) =>
  pub && langkah(`Tahap ${status}`, () => panggil('PATCH', `/publications/${pub.id}/status`, sesi, { status, bukti, catatan, tanggal_tahap: hari(0) }));

await publikasi(dosen, 'Model Prediksi Kelulusan Mahasiswa Berbasis Pembelajaran Mesin', 'JURNAL', 'Jurnal Sistem Informasi Indonesia', 'SINTA_3', tahunIni, [penulis(dosen, 'DOSEN', 'PENULIS_UTAMA', 1, 100)]);
const terbit = await publikasi(dosen, 'Arsitektur Layanan Mikro untuk Sistem Akademik', 'JURNAL', 'Journal of Information Systems Engineering', 'SCOPUS_Q3', tahunIni, [
  penulis(dosen, 'DOSEN', 'PENULIS_UTAMA', 1, 60), penulis(gkm, 'DOSEN', 'ANGGOTA', 2, 40),
]);
await tahap(dosen, terbit, 'DIAJUKAN', 'https://example.com/bukti-submit', 'Naskah dikirim lewat sistem jurnal');
await tahap(dosen, terbit, 'DALAM_REVIEW', undefined, 'Masuk telaah mitra bestari');
await tahap(dosen, terbit, 'REVISI', undefined, 'Perbaikan bagian metodologi');
await tahap(dosen, terbit, 'DITERIMA', 'https://example.com/loa', 'LoA diterima');
await tahap(dosen, terbit, 'TERBIT', '10.1234/contoh.2026.001', 'Terbit pada volume 8');
if (terbit) await langkah('Teruskan ke data kinerja', () => panggil('POST', `/publications/${terbit.id}/forward-kinerja`, dosen));

const ditelaah = await publikasi(dosen, 'Evaluasi Kebergunaan Portal Layanan Mahasiswa', 'PROSIDING', 'Seminar Nasional Teknologi Informasi', 'NON_PERINGKAT', tahunIni, [penulis(dosen, 'DOSEN', 'PENULIS_UTAMA', 1, 100)]);
if (ditelaah) await langkah('Tetapkan reviewer internal', () => panggil('POST', `/publications/${ditelaah.id}/reviews`, dosen, { reviewer_id: kaprodi.user.id, reviewer_nama: kaprodi.user.nama_lengkap, tenggat_review: hari(10) }));
const direview = await publikasi(dosen, 'Buku Ajar Pengantar Analitika Data', 'BUKU', 'Penerbit Kampus', 'NON_PERINGKAT', tahunIni, [penulis(dosen, 'DOSEN', 'PENULIS_UTAMA', 1, 100)]);
if (direview) {
  await langkah('Tetapkan reviewer internal', () => panggil('POST', `/publications/${direview.id}/reviews`, dosen, { reviewer_id: gkm.user.id, reviewer_nama: gkm.user.nama_lengkap, tenggat_review: hari(7) }));
  const tugas = await panggil('GET', '/publications/reviews', dosenLain).catch(() => []);
  const milik = (tugas || []).find((r) => r.publication_id === direview.id);
  await langkah('Reviewer menyelesaikan telaah', () => panggil('POST', `/publications/reviews/${milik?.id}/complete`, dosenLain, { rekomendasi: 'LAYAK_DIAJUKAN', catatan: 'Struktur bab sudah runtut, lengkapi indeks.' }));
}

const naskahLain = await publikasi(dosenLain, 'Audit Tata Kelola TI pada Perguruan Tinggi', 'JURNAL', 'Jurnal Tata Kelola Informasi', 'SINTA_2', tahunIni, [penulis(dosenLain, 'DOSEN', 'PENULIS_UTAMA', 1, 100)]);
if (naskahLain) await langkah('Tetapkan dosen sebagai reviewer internal', () => panggil('POST', `/publications/${naskahLain.id}/reviews`, dosenLain, { reviewer_id: dosen.user.id, reviewer_nama: dosen.user.nama_lengkap, tenggat_review: hari(9) }));

const penulisMhs = () => [penulis(mhs, 'MAHASISWA', 'PENULIS_UTAMA', 1, 60), penulis(verifikator, 'DOSEN', 'PEMBIMBING', 2, 40)];
const antre = await publikasi(mhs, 'Rancang Bangun Aplikasi Presensi Berbasis Lokasi', 'JURNAL', 'Jurnal Informatika Mahasiswa', 'SINTA_5', tahunIni, penulisMhs(), { verifikator_id: verifikator.user.id });
if (antre) await langkah('Mahasiswa mengajukan publikasi', () => panggil('POST', `/publications/${antre.id}/submit`, mhs, { bukti: 'https://example.com/submit-presensi' }));
const sah = await publikasi(mhs, 'Analisis Sentimen Ulasan Layanan Kampus', 'PROSIDING', 'Konferensi Nasional Sistem Informasi', 'NON_PERINGKAT', tahunIni, penulisMhs(), { verifikator_id: verifikator.user.id });
if (sah) {
  await langkah('Mahasiswa mengajukan publikasi', () => panggil('POST', `/publications/${sah.id}/submit`, mhs, { bukti: 'https://example.com/submit-sentimen' }));
  await langkah('Verifikator menyetujui', () => panggil('POST', `/publications/${sah.id}/verify`, verifikator, { status: 'TERVERIFIKASI', catatan: 'Data dan bukti sesuai.' }));
}
const tolak = await publikasi(mhs, 'Sistem Inventaris Laboratorium', 'HKI', 'DJKI', 'NON_PERINGKAT', tahunIni, penulisMhs(), { verifikator_id: verifikator.user.id });
if (tolak) {
  await langkah('Mahasiswa mengajukan publikasi', () => panggil('POST', `/publications/${tolak.id}/submit`, mhs, { bukti: 'https://example.com/submit-hki' }));
  await langkah('Verifikator menolak', () => panggil('POST', `/publications/${tolak.id}/verify`, verifikator, { status: 'DITOLAK', catatan: 'Nomor permohonan belum dicantumkan.' }));
}

// ---------------------------------------------------------------- RKA
console.log('\nRKA');
const buatKegiatan = (rkaId, tahun, daftar) =>
  daftar.map(([nama, indikator, target, triwulan, pic, pos], i) => {
    const id = uuid();
    const awal = String((triwulan[0] - 1) * 3 + 1).padStart(2, '0');
    const akhirBulan = triwulan.at(-1) * 3;
    const items = pos.map(([namaPos, kategori, volume, satuan, harga, sumber], j) => ({
      id: uuid(), activity_id: id, kode_pos: `POS-0${i + 1}-0${j + 1}`, nama_pos: namaPos, kategori_pos: kategori, volume, satuan,
      harga_satuan: harga, nominal_anggaran: volume * harga, sumber_dana: sumber, is_active: true,
    }));
    return {
      id, rka_id: rkaId, kode_kegiatan: `KG-0${i + 1}`, nama_kegiatan: nama, indikator_kinerja: indikator, target_indikator: target,
      jadwal_mulai: `${tahun}-${awal}-01`, jadwal_selesai: `${tahun}-${String(akhirBulan).padStart(2, '0')}-${new Date(tahun, akhirBulan, 0).getDate()}`,
      jadwal_triwulan: triwulan.map((t) => `TW${t}`), penanggung_jawab_id: pic.user.id, penanggung_jawab_nama: pic.user.nama_lengkap,
      status_pelaksanaan: 'BELUM_DILAKSANAKAN', is_active: true, budget_items: items,
      total_anggaran: items.reduce((s, b) => s + b.nominal_anggaran, 0),
    };
  });
const total = (acts) => acts.reduce((s, a) => s + a.total_anggaran, 0);
const muatanRka = (doc) => ({
  id: doc.id, tahun_anggaran: String(doc.tahun_anggaran), judul: doc.judul, status: doc.status === 'DRAF' ? 'DRAFT' : doc.status, pagu_total: total(doc.activities),
  activities: doc.activities.map((a) => ({
    id: a.id, rka_id: doc.id, nama_kegiatan: a.nama_kegiatan, indikator_kinerja: a.indikator_kinerja, target_kinerja: a.target_indikator, jadwal_mulai: a.jadwal_mulai,
    jadwal_selesai: a.jadwal_selesai, triwulan: Number(a.jadwal_triwulan[0].slice(2)), penanggung_jawab_id: a.penanggung_jawab_id, status_pelaksanaan: a.status_pelaksanaan, is_active: true,
  })),
  budget_items: doc.activities.flatMap((a) => a.budget_items.map((b) => ({
    id: b.id, rka_id: doc.id, activity_id: a.id, kode_mata_anggaran: b.kode_pos, nama_kegiatan: b.nama_pos, kategori: b.kategori_pos, sumber_dana: b.sumber_dana,
    triwulan: Number(a.jadwal_triwulan[0].slice(2)), anggaran_alokasi: b.nominal_anggaran, anggaran_terpakai: 0, sisa_anggaran: b.nominal_anggaran, is_active: true,
  }))),
  workflow_state: doc,
});
async function rka(tahun, judul, daftar) {
  const id = uuid();
  const versi = uuid();
  const kini = new Date().toISOString();
  const doc = {
    id, tahun_anggaran: tahun, judul, status: 'DRAF', versi_kerja_id: versi, total_anggaran: 0, dibuat_oleh: admin.user.id, created_at: kini, updated_at: kini, activities: [],
    versions: [{ id: versi, rka_id: id, nomor_versi: 1, status: 'DRAF', total_anggaran: 0, draft_payload: { activities: [] }, alasan_revisi: 'Penyusunan awal', row_version: 1, dibuat_oleh: admin.user.id, created_at: kini }],
    audit_logs: [{ id: uuid(), waktu: kini, aktor: admin.user.nama_lengkap, peran: 'ADMIN_PRODI', aksi: 'BUAT_RKA_DRAF', versi: 1, ringkasan: `Membuat dokumen RKA Tahun ${tahun} berstatus Draf (v1).` }],
  };
  const dibuat = await langkah(`Dokumen RKA ${tahun}`, () => panggil('POST', '/rka', admin, muatanRka(doc)));
  if (!dibuat) return undefined;
  doc.id = dibuat.id || id;
  doc.activities = buatKegiatan(doc.id, tahun, daftar);
  doc.total_anggaran = total(doc.activities);
  doc.versions[0] = { ...doc.versions[0], total_anggaran: doc.total_anggaran, draft_payload: { activities: doc.activities }, row_version: 2 };
  await langkah(`Isi kegiatan RKA ${tahun}`, () => panggil('PUT', `/rka/${tahun}`, admin, muatanRka(doc)));
  return doc;
}
async function sahkan(doc) {
  const kini = new Date().toISOString();
  const v = doc.versions[0];
  const versi = { ...v, status: 'DISETUJUI', ditinjau_oleh: kaprodi.user.id, ditinjau_at: kini, diterapkan_at: kini, catatan_peninjauan: 'Disetujui & disahkan oleh Kaprodi.', snapshot: { judul: doc.judul, total_anggaran: doc.total_anggaran, activities: doc.activities } };
  Object.assign(doc, {
    status: 'AKTIF', versi_aktif_id: v.id, versi_kerja_id: undefined, versions: [versi], disetujui_oleh: kaprodi.user.id, disetujui_at: kini,
    audit_logs: [{ id: uuid(), waktu: kini, aktor: kaprodi.user.nama_lengkap, peran: 'KAPRODI', aksi: 'PENGESAHAN_RKA', versi: 1, ringkasan: `Mengesahkan RKA TA ${doc.tahun_anggaran} (v1).` }, ...doc.audit_logs],
  });
  await langkah(`Kaprodi mengesahkan RKA ${doc.tahun_anggaran}`, () => panggil('PUT', `/rka/${doc.tahun_anggaran}`, kaprodi, muatanRka(doc)));
}

const rkaAktif = await rka(tahunIni, `RKA Program Studi Sistem Informasi ${tahunIni}`, [
  ['Seminar dan Diseminasi Riset Dosen', 'Jumlah dosen mengikuti seminar', '6 dosen', [1, 2, 3, 4], dosen, [
    ['Perjalanan dinas seminar', 'PERJALANAN_DINAS', 6, 'Orang', 5000000, 'DANA_RUTIN_PRODI'],
    ['Biaya registrasi seminar', 'BELANJA_JASA', 6, 'Paket', 1500000, 'RKAT'],
  ]],
  ['Workshop Kurikulum Berbasis Capaian', 'Jumlah dokumen kurikulum diperbarui', '8 dokumen', [2, 3], gkm, [
    ['Honorarium narasumber', 'HONOR', 3, 'Orang', 2000000, 'DANA_FAKULTAS'],
    ['Konsumsi peserta', 'BELANJA_BARANG', 40, 'Porsi', 45000, 'DANA_RUTIN_PRODI'],
  ]],
  ['Pembaruan Perangkat Laboratorium', 'Jumlah perangkat siap pakai', '10 unit', [3, 4], admin, [
    ['Pengadaan komputer mini', 'BELANJA_BARANG', 5, 'Unit', 7500000, 'HIBAH'],
  ]],
]);
let posPerjalanan;
if (rkaAktif) {
  await sahkan(rkaAktif);
  const [seminar, workshop, lab] = rkaAktif.activities;
  posPerjalanan = seminar.budget_items[0].id;
  for (const [pos, tanggal, nominal, uraian] of [
    [workshop.budget_items[0], `${tahunIni}-06-18`, 4000000, 'Honor dua narasumber workshop kurikulum'],
    [workshop.budget_items[1], `${tahunIni}-06-18`, 1650000, 'Konsumsi workshop kurikulum'],
    [lab.budget_items[0], `${tahunIni}-10-05`, 30000000, 'Pembelian empat unit komputer mini'],
  ]) {
    await langkah(`Realisasi ${uraian}`, () =>
      panggil('POST', `/rka/${tahunIni}/realizations`, admin, { budget_item_id: pos.id, tanggal_realisasi: tanggal, nominal, uraian, sumber_pencatatan: 'MANUAL', bukti_transaksi_url: 'https://example.com/kuitansi' }));
  }
}
await rka(tahunIni + 1, `RKA Program Studi Sistem Informasi ${tahunIni + 1}`, [
  ['Persiapan Akreditasi Program Studi', 'Kelengkapan dokumen akreditasi', '100% dokumen', [1, 2], gkm, [
    ['Honor tim penyusun', 'HONOR', 5, 'Orang', 1500000, 'RKAT'], ['Penggandaan dokumen', 'BELANJA_JASA', 1, 'Paket', 3000000, 'DANA_RUTIN_PRODI'],
  ]],
]);

// ---------------------------------------------------------------- Perjalanan dinas
console.log('\nPerjalanan dinas');
const biaya = (t, a, h, l = 0) => [
  { komponen: 'TRANSPORTASI', nominal_estimasi: t, keterangan: 'Kereta pergi pulang' }, { komponen: 'AKOMODASI', nominal_estimasi: a, keterangan: 'Hotel' },
  { komponen: 'UANG_HARIAN', nominal_estimasi: h, keterangan: 'Uang harian' }, { komponen: 'LAINNYA', nominal_estimasi: l, keterangan: 'Registrasi' },
];
const nyata = (t, a, h, l = 0) => biaya(t, a, h, l).map((c) => ({ komponen: c.komponen, nominal_realisasi: c.nominal_estimasi, keterangan: c.keterangan }));
async function perjalanan(sesi, tujuan, keperluan, berangkat, kembali, costs, lain = {}) {
  return langkah(`Perjalanan ke ${tujuan}`, () =>
    panggil('POST', '/trips', sesi, {
      tujuan, keperluan, maksud_kegiatan: keperluan, tanggal_berangkat: hari(berangkat), tanggal_kembali: hari(kembali), sumber_dana: 'LAINNYA', costs,
      members: [{ user_id: dosen.user.id, nama_peserta: dosen.user.nama_lengkap, peran_tugas: 'KETUA_ROMBONGAN' }], ...lain,
    }));
}
const ajukan = (t) => t && langkah('Ajukan perjalanan', () => panggil('POST', `/trips/${t.id}/submit`, dosen));
const putuskan = (t, isi) => t && langkah(`Keputusan Kaprodi ${isi.status}`, () => panggil('POST', `/trips/${t.id}/approve`, kaprodi, isi));
async function laporkan(t, costs) {
  if (!t) return;
  for (const [isi, nama, tipe, kategori] of [[png, 'foto-kegiatan.png', 'image/png', 'FOTO_KEGIATAN'], [pdf, 'kuitansi.pdf', 'application/pdf', 'KUITANSI'], [pdf, 'tiket.pdf', 'application/pdf', 'TIKET']]) {
    await langkah(`Unggah ${kategori}`, () => panggil('POST', `/trips/${t.id}/proofs`, dosen, berkas(isi, nama, tipe, { kategori })));
  }
  await langkah('Kirim laporan perjalanan', () =>
    panggil('POST', `/trips/${t.id}/report`, dosen, { ringkasan_hasil: 'Kegiatan terlaksana dan hasilnya dibagikan ke dosen prodi.', total_realisasi: costs.reduce((s, c) => s + c.nominal_realisasi, 0), costs }));
}

await perjalanan(dosen, 'Yogyakarta', 'Studi banding laboratorium data', 30, 32, biaya(900000, 1200000, 900000));
await ajukan(await perjalanan(dosen, 'Surabaya', 'Pemakalah seminar nasional', 14, 16, biaya(1100000, 1300000, 900000, 500000), posPerjalanan ? { sumber_dana: 'RKA_PRODI', rka_budget_item_id: posPerjalanan } : {}));
const revisi = await perjalanan(dosen, 'Denpasar', 'Pelatihan auditor mutu internal\n\nSumber dana lainnya: Hibah pelatihan', 20, 23, biaya(2500000, 2400000, 1200000), { sumber_dana: 'LAINNYA' });
await ajukan(revisi);
await putuskan(revisi, { status: 'PERLU_REVISI', catatan: 'Lampirkan surat undangan pelatihan.' });
const ditolak = await perjalanan(admin, 'Medan', 'Rapat koordinasi asosiasi program studi', 6, 8, biaya(2800000, 1500000, 900000));
if (ditolak) await langkah('Admin mengajukan perjalanan', () => panggil('POST', `/trips/${ditolak.id}/submit`, admin));
await putuskan(ditolak, { status: 'DITOLAK', catatan: 'Rapat dapat diikuti secara daring.' });
const disetujui = await perjalanan(dosen, 'Jakarta', 'Asesmen sertifikasi kompetensi', 3, 4, biaya(700000, 800000, 600000));
await ajukan(disetujui);
await putuskan(disetujui, { status: 'DISETUJUI', nomor_surat_tugas: `ST/021/SI/${tahunIni}` });
const dilaporkan = await perjalanan(dosen, 'Semarang', 'Narasumber kuliah tamu', -9, -8, biaya(500000, 600000, 600000));
await ajukan(dilaporkan);
await putuskan(dilaporkan, { status: 'DISETUJUI', nomor_surat_tugas: `ST/018/SI/${tahunIni}` });
await laporkan(dilaporkan, nyata(480000, 600000, 600000));
const selesai = await perjalanan(dosen, 'Bandung', 'Seminar internasional sistem informasi', -20, -18, biaya(600000, 1500000, 900000, 750000), posPerjalanan ? { sumber_dana: 'RKA_PRODI', rka_budget_item_id: posPerjalanan } : {});
await ajukan(selesai);
await putuskan(selesai, { status: 'DISETUJUI', nomor_surat_tugas: `ST/015/SI/${tahunIni}` });
await laporkan(selesai, nyata(580000, 1450000, 900000, 750000));
if (selesai) await langkah('Admin mengonfirmasi selesai', () => panggil('POST', `/trips/${selesai.id}/confirm`, admin, { lengkap: true }));

// ---------------------------------------------------------------- Evaluasi perkuliahan
console.log('\nEvaluasi perkuliahan');
const evaluasi = (kelasId, lain = {}) => ({
  course_class_id: kelasId, status: 'DRAF', kesesuaian_rps: 'SESUAI', penjelasan_kesesuaian: '', kendala: 'Waktu praktikum terbatas.', solusi: 'Menambah sesi asistensi daring.',
  cpmk_list: [
    { kode_cpmk: 'CPMK-1', deskripsi: 'Mahasiswa mampu menjelaskan konsep dasar', target_ketercapaian: 75, realisasi_ketercapaian: 82 },
    { kode_cpmk: 'CPMK-2', deskripsi: 'Mahasiswa mampu menerapkan metode pada studi kasus', target_ketercapaian: 75, realisasi_ketercapaian: 71 },
  ],
  grades: [['A', 9], ['AB', 8], ['B', 10], ['BC', 4], ['C', 2], ['D', 1], ['E', 0]].map(([nilai_huruf, jumlah_mahasiswa]) => ({ nilai_huruf, jumlah_mahasiswa })),
  improvement_plans: [{ uraian: 'Menambah studi kasus dari mitra industri', target_komponen_rps: 'METODE', status: 'BELUM_DITERAPKAN' }], ...lain,
});
const daftarKelas = (await panggil('GET', '/ref/course-classes', dosen)) || [];
const kelasLama = daftarKelas.find((k) => k.dosen_pengampu_id === dosen.user.id && !Object.values(kelas).some((x) => x?.id === k.id));
async function simpanEvaluasi(kelasId, kirim, lain, pengisi = dosen) {
  if (!kelasId) return undefined;
  const e = await langkah('Simpan evaluasi kelas', () => panggil('POST', '/evaluations', pengisi, evaluasi(kelasId, lain)));
  if (e && kirim) await langkah('Kirim evaluasi', () => panggil('POST', `/evaluations/class/${kelasId}/submit`, pengisi));
  return e;
}
const evalLama = await simpanEvaluasi(kelasLama?.id, true);
if (evalLama) await langkah('GKM meninjau evaluasi', () => panggil('POST', `/evaluations/${evalLama.id}/review`, gkm, { catatan_gkm: 'CPMK-2 belum mencapai target; perbaiki metode praktikum.' }));
await simpanEvaluasi(kelas.SI401?.id, true, { kesesuaian_rps: 'TIDAK_SESUAI', penjelasan_kesesuaian: 'Dua pertemuan diganti kuliah tamu.' });
await simpanEvaluasi(kelas.SI402?.id, false);
await simpanEvaluasi(kelas.SI403?.id, true, {}, dosenLain);

// ---------------------------------------------------------------- RPS
console.log('\nRPS');
const komponen = ['KESELARASAN_CPL_CPMK', 'BAHAN_KAJIAN', 'METODE_PEMBELAJARAN', 'BENTUK_BOBOT_PENILAIAN', 'REFERENSI'];
async function rps(courseId, sampai, unggah, penyusun = dosen, reviewer = gkm) {
  if (!courseId || !periode) return undefined;
  const s = await langkah(`Draf RPS ${courseId}`, () =>
    panggil('POST', '/rps', penyusun, { course_id: courseId, academic_period_id: periode.id, dokumen_url: unggah ? undefined : 'https://example.com/rps.pdf', catatan_pengaju: 'Pembaruan referensi dan bobot penilaian.' }));
  if (!s) return undefined;
  if (unggah) {
    const a = await langkah('Unggah berkas RPS', () => panggil('POST', '/attachments', dosen, berkas(pdf, 'rps.pdf', 'application/pdf', { entity_type: 'RPS', entity_id: s.id })));
    if (a) await langkah('Tautkan berkas RPS', () => panggil('PUT', `/rps/${s.id}`, dosen, { dokumen_url: `attachment:${a.id}` }));
  }
  if (sampai === 'DRAF') return s;
  await langkah('Ajukan RPS', () => panggil('POST', `/rps/${s.id}/submit`, penyusun));
  if (sampai === 'DIAJUKAN') return s;
  await langkah('GKM menugaskan reviewer', () => panggil('POST', `/rps/${s.id}/assign-reviewer`, gkm, { reviewer_ids: [reviewer.user.id] }));
  if (sampai === 'DIREVIEW') return s;
  const kurang = sampai === 'PERLU_REVISI';
  await langkah(`Hasil review ${sampai}`, () =>
    panggil('POST', `/rps/${s.id}/review`, gkm, {
      komentar: kurang ? 'Bobot penilaian belum berjumlah 100%.' : 'RPS sudah sesuai standar.', rekomendasi: kurang ? 'PERLU_REVISI' : 'DISETUJUI',
      items: komponen.map((k) => (kurang && k === 'BENTUK_BOBOT_PENILAIAN' ? { komponen: k, hasil: 'PERLU_PERBAIKAN', catatan: 'Jumlah bobot 95%.' } : { komponen: k, hasil: 'SESUAI' })),
    }));
  if (sampai === 'DISAHKAN') await langkah('Kaprodi mengesahkan RPS', () => panggil('POST', `/rps/${s.id}/ratify`, kaprodi, { catatan: 'Berlaku mulai semester ini.' }));
  return s;
}
await rps(mk.SI401?.id, 'DISAHKAN', true);
await rps(mk.SI402?.id, 'PERLU_REVISI');
await rps(mk.SI403?.id, 'DIAJUKAN');
const mkLama = ((await panggil('GET', '/ref/courses', dosen)) || []).filter((c) => !Object.values(mk).some((x) => x?.id === c.id));
await rps(mkLama[0]?.id, 'DIREVIEW', false, dosenLain, dosen);
await rps(mkLama[1]?.id, 'DISETUJUI');
await rps(mkLama[2]?.id, 'DRAF');

// ---------------------------------------------------------------- Aduan (maksimal 3 izin per mahasiswa per hari)
console.log('\nAduan');
async function aduan(kategori, judul, isi, sensitif = false) {
  const izin = await langkah('Mahasiswa meminta izin aduan', () => panggil('POST', '/complaints/permit', mhs));
  const token = izin?.permit_token || izin?.token || izin?.permit;
  if (!token) return undefined;
  const dibuat = await langkah(`Aduan "${judul}"`, () => panggil('POST', '/public/aduan', null, { permit_token: token, kategori, judul, isi_aduan: isi, is_sensitif: sensitif }));
  if (!dibuat) return undefined;
  const petugas = sensitif ? p.PETUGAS_KEKERASAN : p.PENGELOLA_ADUAN;
  const daftar = await panggil('GET', '/complaints?limit=100', petugas);
  return { ...dibuat, id: (daftar || []).find((c) => c.nomor_aduan === dibuat.nomor_aduan)?.id };
}
const pengelola = p.PENGELOLA_ADUAN;
const tiket = [];
const a1 = await aduan('FASILITAS', 'AC ruang kelas tidak dingin', 'AC di ruang kelas lantai dua tidak dingin sejak awal bulan.');
if (a1?.id) {
  tiket.push(['selesai dan dinilai', a1.kode_tiket]);
  await langkah('Verifikasi aduan', () => panggil('POST', `/complaints/${a1.id}/verify`, pengelola));
  await langkah('Disposisi aduan', () => panggil('POST', `/complaints/${a1.id}/dispositions`, pengelola, { kepada_petugas_id: dosen.user.id, catatan: 'Mohon cek kondisi ruangan.', deadline: hari(5) }));
  await langkah('Petugas menulis catatan internal', () => panggil('POST', `/complaints/${a1.id}/messages`, dosen, { pesan: 'Teknisi sudah dijadwalkan.', is_catatan_internal: true }));
  await langkah('Pelapor menambah pesan', () => panggil('POST', '/public/aduan/track/messages', null, { ticket: a1.kode_tiket, pesan: 'Ruangan lantai dua sebelah tangga.' }));
  await langkah('Aduan diselesaikan', () => panggil('POST', `/complaints/${a1.id}/resolve`, pengelola, { solusi: 'Freon diisi ulang dan AC sudah diuji.' }));
  await langkah('Pelapor memberi penilaian', () => panggil('POST', '/public/aduan/track/rating', null, { ticket: a1.kode_tiket, rating: 4, komentar: 'Cepat ditangani.' }));
  await langkah('Aduan ditutup', () => panggil('POST', `/complaints/${a1.id}/close`, pengelola, { alasan: 'Pelapor sudah menilai.' }));
}
const a2 = await aduan('LAYANAN_ADMINISTRASI', 'Surat keterangan aktif terlambat', 'Surat keterangan aktif kuliah belum terbit setelah dua minggu.');
if (a2?.id) {
  tiket.push(['sedang didisposisikan', a2.kode_tiket]);
  await langkah('Verifikasi aduan', () => panggil('POST', `/complaints/${a2.id}/verify`, pengelola));
  await langkah('Disposisi aduan', () => panggil('POST', `/complaints/${a2.id}/dispositions`, pengelola, { kepada_petugas_id: dosen.user.id, catatan: 'Mohon koordinasi dengan admin prodi.', deadline: hari(3) }));
}
const a3 = await aduan('PERUNDUNGAN_KEKERASAN', 'Perundungan di grup angkatan', 'Ada pesan merendahkan yang dikirim berulang kepada satu mahasiswa.', true);
if (a3?.id) {
  tiket.push(['sensitif, diteruskan ke satgas', a3.kode_tiket]);
  await langkah('Petugas khusus memverifikasi', () => panggil('POST', `/complaints/${a3.id}/verify`, p.PETUGAS_KEKERASAN));
  await langkah('Teruskan ke satgas', () => panggil('POST', `/complaints/${a3.id}/forward-satgas`, p.PETUGAS_KEKERASAN, { nomor_referensi: `SATGAS/07/${tahunIni}`, petugas_satgas: 'Sekretariat Satgas' }));
}

console.log(`\nSelesai: ${hasil.ok} langkah berhasil, ${hasil.gagal.length} gagal.`);
for (const g of hasil.gagal) console.log(`- ${g}`);
if (tiket.length) console.log('\nKode tiket untuk halaman Lacak Aduan:');
for (const [ket, kode] of tiket) console.log(`- ${kode}  (${ket})`);
if (u2?.token) console.log(`\nKuesioner mitra yang belum diisi: http://localhost:3000/mitra/isi/${u2.token}`);
if (pdlk) console.log('Instrumen PDLK sengaja dibiarkan Draf.');
process.exitCode = hasil.gagal.length ? 1 : 0;
