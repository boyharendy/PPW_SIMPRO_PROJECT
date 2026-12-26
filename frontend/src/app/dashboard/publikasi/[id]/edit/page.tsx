'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useUser } from '@/lib/context';
import { useLecturers } from '@/lib/hooks/useLecturers';
import { publicationService } from '@/lib/api/services/publication.service';
import {
  canUserEditPublication,
  contributionProblem,
  ensureBalancedAuthorContributions,
  isPublicationEditable,
  normalizeAuthorRole,
  normalizePublicationType,
  parseContribution,
  PUBLICATION_AUTHOR_ROLE_LABELS,
  PUBLICATION_AUTHOR_TYPE_LABELS,
  PUBLICATION_RANK_OPTIONS,
} from '@/lib/publication-utils';
import type {
  AuthorRole,
  AuthorType,
  Publication,
  PublicationRank,
  PublicationType,
} from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

interface EditableAuthor {
  id: string;
  user_id?: string;
  nama: string;
  tipe: AuthorType;
  peran: AuthorRole;
  urutan: number;
  persentase_kontribusi?: number;
}

export default function EditPublikasiPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, currentRole } = useUser();
  const lecturers = useLecturers();

  const [pub, setPub] = useState<Publication | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [judul, setJudul] = useState('');
  const [jenis, setJenis] = useState<PublicationType>('JURNAL');
  const [namaTarget, setNamaTarget] = useState('');
  const [peringkat, setPeringkat] = useState<PublicationRank>('SINTA_2');
  const [tahun, setTahun] = useState(String(new Date().getFullYear()));
  const [doi, setDoi] = useState('');
  const [urlPublikasi, setUrlPublikasi] = useState('');
  const [penulisList, setPenulisList] = useState<EditableAuthor[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    publicationService
      .getPublicationById(id)
      .then((res) => {
        if (!active) return;
        const data = res.data;
        if (!data) {
          setPub(null);
          setLoadError(true);
          setIsLoading(false);
          return;
        }
        setPub(data);
        const normalizedType = normalizePublicationType(data.jenis);
        const validRanks = PUBLICATION_RANK_OPTIONS[normalizedType];
        const initialRank = validRanks.some((r) => r.value === data.peringkat)
          ? data.peringkat
          : validRanks[0].value;

        setJudul(data.judul || '');
        setJenis(normalizedType);
        setNamaTarget(data.nama_target && data.nama_target !== '-' ? data.nama_target : '');
        setPeringkat(initialRank);
        setTahun(String(data.tahun || new Date().getFullYear()));
        setDoi(data.doi || '');
        setUrlPublikasi(data.url || '');

        const existingAuthors = (data.authors || []).map((a, idx) => {
          const rawAuthor = a as typeof a & { persentase_kontribusi?: number };
          return {
            id: a.id || `author-${idx + 1}`,
            user_id: a.user_id,
            nama: a.nama_penulis || '',
            tipe: (a.tipe_penulis || 'DOSEN') as AuthorType,
            peran: normalizeAuthorRole(a.peran),
            urutan: a.urutan || idx + 1,
            persentase_kontribusi: rawAuthor.persentase_kontribusi || undefined,
          };
        });
        setPenulisList(
          existingAuthors.length > 0
            ? existingAuthors
            : [
                {
                  id: 'author-1',
                  user_id: user.id,
                  nama: user.nama_lengkap || '',
                  tipe: currentRole === 'MAHASISWA' ? 'MAHASISWA' : 'DOSEN',
                  peran: 'PENULIS_PERTAMA',
                  urutan: 1,
                },
              ]
        );
        setIsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setPub(null);
        setLoadError(true);
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, user.id, user.nama_lengkap, currentRole]);

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (loadError || !pub) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Publikasi Tidak Ditemukan"
          backHref="/dashboard/publikasi"
          backLabel="Kembali ke Daftar Publikasi"
        />
        <div className="card text-center py-12">
          <p className="text-sm font-semibold text-slate-800">
            Data publikasi tidak ditemukan atau tidak dapat dimuat.
          </p>
        </div>
      </div>
    );
  }

  const editableStatus = isPublicationEditable(pub);
  const canEdit = canUserEditPublication(pub, user, currentRole);

  if (!canEdit) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Edit Publikasi Tidak Tersedia"
          description={pub.judul}
          backHref={`/dashboard/publikasi/${pub.id}`}
          backLabel="Kembali ke Detail Publikasi"
          badge={<StatusBadge status={pub.status} size="sm" />}
        />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {!editableStatus
                  ? 'Publikasi ini tidak dapat diedit.'
                  : 'Anda tidak memiliki wewenang untuk mengedit publikasi ini.'}
              </p>
              <p className="text-xs text-amber-800 mt-1">
                {!editableStatus
                  ? 'Edit publikasi hanya tersedia saat status Draf, Review Internal, Diajukan, Dalam Review, Revisi, atau Menunggu Verifikasi serta belum terverifikasi/terbit/ditolak.'
                  : 'Hanya pencatat, penulis terkait, atau Kaprodi yang dapat mengubah data publikasi.'}
              </p>
            </div>
          </div>
          <div>
            <Link
              href={`/dashboard/publikasi/${pub.id}`}
              className="btn-secondary text-xs px-4 py-2 inline-flex items-center"
            >
              Kembali ke Detail Publikasi
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleAddPenulis = () => {
    setPenulisList((prev) => [
      ...prev,
      {
        id: `author-${Date.now()}-${prev.length + 1}`,
        nama: '',
        tipe: 'DOSEN',
        peran: 'ANGGOTA',
        urutan: prev.length + 1,
      },
    ]);
  };

  const handleRemovePenulis = (idx: number) => {
    setPenulisList((prev) =>
      prev.filter((_, i) => i !== idx).map((p, i) => ({ ...p, urutan: i + 1 }))
    );
  };

  const updateKontribusi = (idx: number, value: string) =>
    setPenulisList((prev) => prev.map((p, i) => (i === idx ? { ...p, persentase_kontribusi: parseContribution(value) } : p)));

  const updatePenulis = (idx: number, field: keyof EditableAuthor, value: string) => {
    setPenulisList((prev) =>
      prev.map((p, i) => {
        if (i !== idx) return p;
        if (field === 'nama') {
          return { ...p, nama: value, user_id: undefined };
        }
        return { ...p, [field]: value };
      })
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!judul.trim()) {
      setErrorMsg('Judul publikasi wajib diisi.');
      return;
    }

    const parsedYear = Number(tahun);
    if (!Number.isFinite(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
      setErrorMsg('Tahun publikasi harus berada di antara 2000 hingga 2100.');
      return;
    }

    const cleanedAuthors = penulisList.filter((p) => p.nama.trim().length > 0);
    if (cleanedAuthors.length === 0) {
      setErrorMsg('Minimal satu nama penulis wajib diisi.');
      return;
    }
    const shareProblem = contributionProblem(cleanedAuthors.map((p) => p.persentase_kontribusi));
    if (shareProblem) {
      setErrorMsg(shareProblem);
      return;
    }

    setIsSaving(true);
    try {
      const knownLecturers = lecturers;
      const mappedAuthors = cleanedAuthors.map((p, idx) => {
        const normalizedName = p.nama.trim().toLowerCase();
        const matchedLecturer =
          p.tipe === 'DOSEN'
            ? knownLecturers.find(
                (d) =>
                  (d.nama_lengkap || d.nama || '').trim().toLowerCase() === normalizedName ||
                  d.nama.trim().toLowerCase() === normalizedName
              )
            : undefined;
        return {
          id: p.id,
          publication_id: pub.id,
          user_id: p.user_id || matchedLecturer?.id,
          nama_penulis: p.nama.trim(),
          tipe_penulis: p.tipe,
          peran: p.peran,
          urutan: idx + 1,
          is_corresponding: p.peran === 'KORESPONDENSI',
          persentase_kontribusi: p.persentase_kontribusi,
        };
      });

      const balancedAuthors = ensureBalancedAuthorContributions(mappedAuthors);

      await publicationService.updatePublication(pub.id, {
        judul: judul.trim(),
        jenis,
        nama_target: namaTarget.trim() || 'Target Publikasi',
        peringkat: peringkat || 'NON_PERINGKAT',
        tahun: parsedYear,
        doi: doi.trim(),
        url: urlPublikasi.trim(),
      });

      await publicationService.updateAuthors(pub.id, balancedAuthors);

      router.push(`/dashboard/publikasi/${pub.id}`);
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan perubahan data publikasi.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const inputCls =
    'w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const labelCls = 'block text-sm font-medium text-slate-700 mb-1.5';

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        title="Edit Publikasi"
        description="Perbarui informasi karya ilmiah, target publikasi, dan daftar penulis."
        backHref={`/dashboard/publikasi/${pub.id}`}
        backLabel="Kembali ke Detail Publikasi"
        badge={<StatusBadge status={pub.status} size="sm" />}
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-800 flex items-start gap-2"
        >
          <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Informasi Publikasi */}
      <MotionCard
        index={0}
        interactive={false}
        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5"
      >
        <WordRevealHeading
          as="h2"
          text="Informasi Publikasi"
          className="text-lg font-semibold text-slate-800"
        />

        <div>
          <label className={labelCls}>Judul Publikasi</label>
          <input
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            className={inputCls}
            placeholder="Masukkan judul publikasi"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Jenis Publikasi</label>
            <select
              value={jenis}
              onChange={(e) => {
                const nextJenis = e.target.value as PublicationType;
                setJenis(nextJenis);
                const opts = PUBLICATION_RANK_OPTIONS[nextJenis];
                if (!opts.some((o) => o.value === peringkat)) {
                  setPeringkat(opts[0].value);
                }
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
            <input
              value={namaTarget}
              onChange={(e) => setNamaTarget(e.target.value)}
              className={inputCls}
              placeholder="cth: IEEE Access, ICAICTA 2025, Penerbit Andi"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Peringkat / Kategori Indeksasi</label>
            <select
              value={peringkat}
              onChange={(e) => setPeringkat(e.target.value as PublicationRank)}
              className={inputCls}
            >
              {(PUBLICATION_RANK_OPTIONS[jenis] || []).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Tahun</label>
            <input
              type="number"
              value={tahun}
              onChange={(e) => setTahun(e.target.value)}
              className={inputCls}
              min="2000"
              max="2100"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>DOI / Nomor Registrasi (Opsional)</label>
            <input
              value={doi}
              onChange={(e) => setDoi(e.target.value)}
              className={inputCls}
              placeholder="cth: 10.1109/ACCESS.2025.001"
            />
          </div>

          <div>
            <label className={labelCls}>Tautan Resmi / URL Karya (Opsional)</label>
            <input
              value={urlPublikasi}
              onChange={(e) => setUrlPublikasi(e.target.value)}
              className={inputCls}
              placeholder="https://doi.org/... atau tautan repositori"
            />
          </div>
        </div>
      </MotionCard>

      {/* Daftar Penulis */}
      <MotionCard
        index={1}
        interactive={false}
        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <WordRevealHeading
            as="h2"
            text="Daftar Penulis"
            className="text-lg font-semibold text-slate-800"
          />
          <button
            onClick={handleAddPenulis}
            type="button"
            className="bg-white text-slate-700 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 transition-colors"
          >
            <Plus size={14} /> Tambah Penulis
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-10">#</th>
                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400">
                  Nama Penulis
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-36">
                  Tipe
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-44">
                  Peran
                </th>
                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 w-28">
                  Kontribusi (%)
                </th>
                <th className="px-3 py-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80">
              {penulisList.map((p, idx) => (
                <tr key={p.id || idx}>
                  <td className="px-3 py-2 text-slate-500 text-xs">{p.urutan}</td>
                  <td className="px-3 py-2">
                    <input
                      value={p.nama}
                      onChange={(e) => updatePenulis(idx, 'nama', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                      placeholder="Nama penulis"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={p.tipe}
                      onChange={(e) => updatePenulis(idx, 'tipe', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
                    >
                      {Object.entries(PUBLICATION_AUTHOR_TYPE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={p.peran}
                      onChange={(e) => updatePenulis(idx, 'peran', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
                    >
                      {Object.entries(PUBLICATION_AUTHOR_ROLE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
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
                  <td className="px-3 py-2 text-right">
                    {penulisList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemovePenulis(idx)}
                        aria-label={`Hapus penulis ${idx + 1}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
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

      {/* Tombol Aksi */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-end gap-2.5">
        <Link
          href={`/dashboard/publikasi/${pub.id}`}
          className="btn-secondary text-sm px-4 py-2"
        >
          Batal
        </Link>
        <button
          type="submit"
          disabled={isSaving}
          className="btn-primary text-sm px-5 py-2 inline-flex items-center gap-2 disabled:opacity-50"
        >
          <Save size={14} /> {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
        </button>
      </div>
    </form>
  );
}
