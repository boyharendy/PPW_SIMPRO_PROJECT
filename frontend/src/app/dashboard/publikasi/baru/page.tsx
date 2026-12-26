'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, Send, Plus, Trash2, Eye } from 'lucide-react';
import { useLecturers } from '@/lib/hooks/useLecturers';
import {
  ensureVerifierAuthor,
  resolveEligibleVerifiers,
} from '@/lib/publication-verifiers';
import { contributionProblem, ensureBalancedAuthorContributions, parseContribution } from '@/lib/publication-utils';
import PageHeader from '@/components/ui/PageHeader';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import { useUser } from '@/lib/context';
import { publicationService } from '@/lib/api/services/publication.service';
import type { AuthorRole, AuthorType, PublicationRank, PublicationStatus, PublicationType } from '@/lib/types';
import EvidenceField from '@/components/publikasi/EvidenceField';
import { uploadEntityDocument } from '@/lib/rps-document';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

type Penulis = {
  user_id?: string;
  nama: string;
  tipe: AuthorType;
  peran: AuthorRole;
  urutan: number;
  persentase_kontribusi?: number;
};

const PERINGKAT_OPTIONS: Record<string, { value: PublicationRank; label: string }[]> = {
  JURNAL: [
    { value: 'SINTA_1', label: 'SINTA 1' },
    { value: 'SINTA_2', label: 'SINTA 2' },
    { value: 'SINTA_3', label: 'SINTA 3' },
    { value: 'SINTA_4', label: 'SINTA 4' },
    { value: 'SINTA_5', label: 'SINTA 5' },
    { value: 'SINTA_6', label: 'SINTA 6' },
    { value: 'SCOPUS_Q1', label: 'Scopus Q1' },
    { value: 'SCOPUS_Q2', label: 'Scopus Q2' },
    { value: 'SCOPUS_Q3', label: 'Scopus Q3' },
    { value: 'SCOPUS_Q4', label: 'Scopus Q4' },
    { value: 'WOS', label: 'WoS' },
    { value: 'NON_PERINGKAT', label: 'Nasional Non-Peringkat / Lainnya' },
  ],
  PROSIDING: [
    { value: 'SCOPUS_Q1', label: 'Terindeks Scopus (Q1)' },
    { value: 'SCOPUS_Q2', label: 'Terindeks Scopus (Q2)' },
    { value: 'SCOPUS_Q3', label: 'Terindeks Scopus (Q3)' },
    { value: 'SCOPUS_Q4', label: 'Terindeks Scopus / IEEE (Q4)' },
    { value: 'WOS', label: 'Terindeks WoS' },
    { value: 'NON_PERINGKAT', label: 'Prosiding Nasional / Internasional Non-Indeks' },
  ],
  BUKU: [
    { value: 'NON_PERINGKAT', label: 'Buku Ber-ISBN Nasional' },
    { value: 'SINTA_2', label: 'Buku Referensi / Monograf Terakreditasi' },
    { value: 'SCOPUS_Q1', label: 'Buku / Book Chapter Internasional (Scopus)' },
    { value: 'WOS', label: 'Buku Internasional (WoS)' },
  ],
  HKI: [
    { value: 'NON_PERINGKAT', label: 'Hak Cipta / HKI Terdaftar Nasional' },
    { value: 'SINTA_1', label: 'Paten Sederhana / Paten Nasional Granted' },
    { value: 'WOS', label: 'Paten Internasional' },
  ],
};

const PERAN_LABELS: Record<AuthorRole, string> = {
  PENULIS_PERTAMA: 'Penulis Pertama',
  KORESPONDENSI: 'Korespondensi',
  ANGGOTA: 'Anggota / Pendamping',
  PEMBIMBING: 'Pembimbing',
};

const TIPE_LABELS: Record<AuthorType, string> = {
  DOSEN: 'Dosen',
  MAHASISWA: 'Mahasiswa',
  EKSTERNAL: 'Eksternal',
};

export default function Page() {
  const router = useRouter();
  const { user, currentRole } = useUser();
  const lecturers = useLecturers();
  const isKaprodi = currentRole === 'KAPRODI';
  const isMahasiswaRole = currentRole === 'MAHASISWA';

  const [judul, setJudul] = useState('');
  const [jenis, setJenis] = useState<PublicationType>('JURNAL');
  const [namaTarget, setNamaTarget] = useState('');
  const [peringkat, setPeringkat] = useState<PublicationRank>('SINTA_2');
  const [tahun, setTahun] = useState(String(new Date().getFullYear()));
  const [doi, setDoi] = useState('');
  const [urlPublikasi, setUrlPublikasi] = useState('');
  const [buktiLink, setBuktiLink] = useState('');
  const [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [penulisList, setPenulisList] = useState<Penulis[]>([
    {
      user_id: user.id,
      nama: '',
      tipe: isMahasiswaRole ? 'MAHASISWA' : 'DOSEN',
      peran: 'PENULIS_PERTAMA',
      urutan: 1,
    },
  ]);
  const [verifikator, setVerifikator] = useState('');
  const [addLecturerOpen, setAddLecturerOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const hasMahasiswa = isMahasiswaRole || penulisList.some((p) => p.tipe === 'MAHASISWA');
  const eligibleVerifiers = resolveEligibleVerifiers(lecturers, user.id, penulisList);

  const handleAddPenulis = () => {
    setPenulisList((prev) => [
      ...prev,
      { nama: '', tipe: 'DOSEN', peran: 'ANGGOTA', urutan: prev.length + 1 },
    ]);
  };

  const handleRemovePenulis = (idx: number) => {
    setPenulisList((prev) =>
      prev.filter((_, i) => i !== idx).map((p, i) => ({ ...p, urutan: i + 1 }))
    );
  };

  const updatePenulis = (idx: number, field: keyof Penulis, value: string) => {
    setPenulisList((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  };

  const updateKontribusi = (idx: number, value: string) =>
    setPenulisList((prev) => prev.map((p, i) => (i === idx ? { ...p, persentase_kontribusi: parseContribution(value) } : p)));

  const handleSubmit = async (targetStatus: PublicationStatus) => {
    setErrorMsg('');
    if (!judul.trim()) {
      setErrorMsg('Judul publikasi wajib diisi.');
      return;
    }
    if (!namaTarget.trim()) {
      setErrorMsg('Nama target jurnal, konferensi, atau penerbit wajib diisi.');
      return;
    }
    // Penulis pertama boleh dikosongkan karena otomatis memakai nama pencatat.
    const unnamed = penulisList.findIndex((p, i) => i > 0 && !p.nama.trim());
    if (unnamed > 0) {
      setErrorMsg(`Nama penulis ke-${unnamed + 1} wajib diisi.`);
      return;
    }
    const shareProblem = contributionProblem(penulisList.map((p) => p.persentase_kontribusi));
    if (shareProblem) return setErrorMsg(shareProblem);
    if (targetStatus !== 'DRAF' && !buktiLink.trim() && !buktiFile) {
      setErrorMsg('Sertakan bukti submit (tautan atau berkas) untuk mengajukan, atau simpan sebagai draf.');
      return;
    }
    if (hasMahasiswa && targetStatus !== 'DRAF' && !eligibleVerifiers.some((d) => d.id === verifikator)) {
      setErrorMsg('Pilih Dosen Verifikator (Dosen Pembimbing / Penulis Pendamping) terlebih dahulu.');
      return;
    }

    setIsSaving(true);
    try {
      const selectedVerif = eligibleVerifiers.find((d) => d.id === verifikator);
      const knownLecturers = lecturers;
      const baseAuthors = penulisList.map((p) => {
        const normalizedName = p.nama.trim().toLowerCase();
        const matchedLecturer =
          p.tipe === 'DOSEN'
            ? knownLecturers.find((d) => d.nama.trim().toLowerCase() === normalizedName)
            : undefined;
        return {
          id: '',
          user_id: p.user_id || matchedLecturer?.id,
          nama_penulis: p.nama.trim() || user.nama_lengkap,
          tipe_penulis: p.tipe,
          peran: p.peran,
          urutan: p.urutan,
          persentase_kontribusi: p.persentase_kontribusi,
        };
      });
      const finalAuthors = hasMahasiswa
        ? ensureVerifierAuthor(baseAuthors, selectedVerif)
        : baseAuthors;

      const created = await publicationService.createPublication({
        judul: judul.trim(),
        jenis,
        nama_target: namaTarget.trim(),
        peringkat: peringkat || 'NON_PERINGKAT',
        tahun: Number(tahun),
        doi: doi.trim() || undefined,
        url: urlPublikasi.trim() || undefined,
        verifikator_id: selectedVerif?.id,
        authors: penulisList[0]?.persentase_kontribusi ? finalAuthors : ensureBalancedAuthorContributions(finalAuthors),
      });
      if (targetStatus !== 'DRAF') {
        try {
          const bukti = buktiFile
            ? await uploadEntityDocument('PUBLICATION', created.data.id, buktiFile)
            : buktiLink.trim();
          await publicationService.submitPublication(created.data.id, bukti);
        } catch (err) {
          const alasan = err instanceof Error ? ` (${err.message})` : '';
          window.alert(`Draf sudah tersimpan, tetapi pengajuan publikasi belum berhasil${alasan}. Buka draf untuk melanjutkan.`);
          router.push('/dashboard/publikasi/' + created.data.id);
          return;
        }
      }

      router.push('/dashboard/publikasi');
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'Publikasi gagal disimpan.');
    } finally {
      setIsSaving(false);
    }
  };

  const inputCls =
    'w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const labelCls = 'block text-sm font-medium text-slate-700 mb-1.5';

  return (
    <div className="space-y-6">
      {isKaprodi ? (
        <>
          <PageHeader
            title="Pencatatan Publikasi Baru"
            description="Kaprodi hanya memantau data dan rekapitulasi publikasi program studi."
            backHref="/dashboard/publikasi"
            backLabel="Kembali ke Daftar Publikasi"
          />
          <MotionCard index={0} interactive={false} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex items-start gap-3">
            <Eye size={20} className="text-blue-600 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <WordRevealHeading as="h2" text="Mode Pantau Kaprodi" className="text-base font-semibold text-slate-800" />
              <p className="text-sm text-slate-600">
                Pada modul Publikasi, Kaprodi hanya bertugas memantau progres serta rekapitulasi publikasi.
                Pencatatan dan pembaruan status publikasi dilakukan langsung oleh Dosen atau Mahasiswa yang mem-publish karya.
              </p>
              <button
                type="button"
                onClick={() => router.push('/dashboard/publikasi')}
                className="btn-secondary text-xs px-4 py-2"
              >
                Kembali ke Daftar Publikasi
              </button>
            </div>
          </MotionCard>
        </>
      ) : (
        <>
          <PageHeader
            backHref="/dashboard/publikasi"
            backLabel="Kembali ke Daftar Publikasi"
            title="Pencatatan Publikasi Baru"
            description="Isi detail publikasi, daftar penulis, serta dosen verifikator bila melibatkan mahasiswa"
          />

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Form Utama */}
          <MotionCard index={0} interactive={false} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
            <WordRevealHeading as="h2" text="Informasi Publikasi" className="text-lg font-semibold text-slate-800" />
            <div>
              <label className={labelCls}>Judul Publikasi</label>
              <input value={judul} onChange={(e) => setJudul(e.target.value)} className={inputCls} placeholder="Masukkan judul publikasi" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Jenis Publikasi</label>
                <select
                  value={jenis}
                  onChange={(e) => {
                    const nextJenis = e.target.value as PublicationType;
                    setJenis(nextJenis);
                    setPeringkat(PERINGKAT_OPTIONS[nextJenis][0].value);
                  }}
                  className={inputCls}
                >
                  <option value="JURNAL">Jurnal</option>
                  <option value="PROSIDING">Prosiding</option>
                  <option value="BUKU">Buku</option>
                  <option value="HKI">HKI</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Nama Target (Jurnal/Konferensi/Penerbit)</label>
                <input value={namaTarget} onChange={(e) => setNamaTarget(e.target.value)} className={inputCls} placeholder="cth: IEEE Access, ICAICTA 2025, Penerbit Andi" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Peringkat / Kategori Indeksasi</label>
                <select value={peringkat} onChange={(e) => setPeringkat(e.target.value as PublicationRank)} className={inputCls}>
                  {(PERINGKAT_OPTIONS[jenis] || []).map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Tahun</label>
                <input type="number" value={tahun} onChange={(e) => setTahun(e.target.value)} className={inputCls} min="2000" max="2100" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>DOI / Nomor Registrasi (Opsional)</label>
                <input value={doi} onChange={(e) => setDoi(e.target.value)} className={inputCls} placeholder="cth: 10.1109/ACCESS.2025.001" />
              </div>
              <div>
                <label className={labelCls}>Tautan Resmi / URL Karya (Opsional)</label>
                <input value={urlPublikasi} onChange={(e) => setUrlPublikasi(e.target.value)} className={inputCls} placeholder="https://doi.org/... atau tautan repositori" />
              </div>
            </div>
          </MotionCard>

          {/* Daftar Penulis */}
          <MotionCard index={1} interactive={false} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <WordRevealHeading as="h2" text="Daftar Penulis" className="text-lg font-semibold text-slate-800" />
              <button onClick={handleAddPenulis} type="button" className="bg-white text-slate-700 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 transition-colors">
                <Plus size={14} /> Tambah Penulis
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-10">#</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-slate-400">Nama Penulis</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-36">Tipe</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-44">Peran</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-28">Kontribusi (%)</th>
                    <th className="px-3 py-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/80">
                  {penulisList.map((p, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 text-slate-500 text-xs">{p.urutan}</td>
                      <td className="px-3 py-2">
                        <input value={p.nama} onChange={(e) => updatePenulis(idx, 'nama', e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="Nama penulis" />
                      </td>
                      <td className="px-3 py-2">
                        <select value={p.tipe} onChange={(e) => updatePenulis(idx, 'tipe', e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm">
                          {Object.entries(TIPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <select value={p.peran} onChange={(e) => updatePenulis(idx, 'peran', e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm">
                          {Object.entries(PERAN_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={p.persentase_kontribusi ?? ''}
                          onChange={(e) => updateKontribusi(idx, e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
                          placeholder="Rata"
                          aria-label={`Kontribusi penulis ${idx + 1} (%)`}
                        />
                      </td>
                      <td className="px-3 py-2 text-center">
                        {penulisList.length > 1 && (
                          <button type="button" onClick={() => handleRemovePenulis(idx)} className="text-rose-500 hover:text-rose-700 transition-colors">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </MotionCard>

          {/* Verifikator Mahasiswa */}
          {hasMahasiswa && (
            <MotionCard index={2} interactive={false} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <WordRevealHeading as="h2" text="Dosen Verifikator (Dosen Pembimbing / Penulis Pendamping)" className="text-lg font-semibold text-slate-800" />
                {!isMahasiswaRole && (
                  <button
                    type="button"
                    onClick={() => setAddLecturerOpen(true)}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                  >
                    <Plus size={13} /> Tambah Dosen Baru
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Pilih dosen pembimbing atau penulis pendamping sebagai verifikator publikasi mahasiswa.
              </p>
              <select value={verifikator} onChange={(e) => setVerifikator(e.target.value)} className={inputCls}>
                <option value="">— Pilih Dosen Pembimbing / Penulis Pendamping —</option>
                {eligibleVerifiers.map((d) => (
                  <option key={d.id} value={d.id}>{d.nama}</option>
                ))}
              </select>
            </MotionCard>
          )}

          <MotionCard index={3} interactive={false} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <WordRevealHeading as="h2" text="Bukti Submit" className="text-lg font-semibold text-slate-800" />
            <p className="text-xs text-slate-500">Diperlukan saat menekan Ajukan. Draf dapat disimpan tanpa bukti.</p>
            <EvidenceField label="Bukti Submit" link={buktiLink} onLinkChange={setBuktiLink} file={buktiFile} onFileChange={setBuktiFile} />
          </MotionCard>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 flex-wrap">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSubmit('DRAF')}
              className="bg-white text-slate-700 border border-slate-200 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center gap-2"
            >
              <Save size={14} /> Simpan Draf
            </button>
            <button type="button" disabled={isSaving} onClick={() => handleSubmit('DIAJUKAN')} className="bg-blue-600 text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-blue-700 transition-colors flex items-center gap-2">
              <Send size={14} /> Ajukan
            </button>
          </div>

          <AddLecturerModal
            open={addLecturerOpen}
            onClose={() => setAddLecturerOpen(false)}
            title="Tambah Dosen Pembimbing / Verifikator"
            onCreated={(lec) => {
              setVerifikator(lec.id);
            }}
          />
        </>
      )}
    </div>
  );
}
