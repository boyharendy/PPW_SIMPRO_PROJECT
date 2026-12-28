'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  FileBadge,
  CheckCircle2,
  Clock,
  Plus,
  Eye,
  Filter,
  ShieldCheck,
  AlertTriangle,
  Upload,
  Edit3,
  XCircle,
  FileCheck,
  Check,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { StatCard } from '@/components/ui/StatCard';
import { ExportMenu } from '@/components/ui/ExportMenu';
import Modal from '@/components/ui/Modal';
import InlineAlert from '@/components/ui/InlineAlert';
import EvidenceAttachment from '@/components/ui/EvidenceAttachment';
import { ATTACHMENT_LIMIT_LABEL, MAX_ATTACHMENT_BYTES, readFileAsDataURL } from '@/lib/file-data-url';
import { useApp, useUser } from '@/lib/context';
import { formatDateShort } from '@/lib/utils';
import { sertifikatService, userService } from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import type { StudentCertificate, CertificateCategory, CertificateBatchStat } from '@/lib/types';

const DEMO_MAHASISWA_NIM = DEMO_STUDENT.nim;

/** Ambil daftar sertifikat dan statistik angkatan (mode demo: lokal, login: backend). */
const fetchSertifikatData = () =>
  Promise.all([sertifikatService.getCertificates(), sertifikatService.getRecap()]).then(
    ([certRes, recapRes]) => ({
      certificates: certRes.data || [],
      batchStats: recapRes.data?.batch_stats || [],
    })
  );

export default function SertifikatPage() {
  const { user, currentRole } = useUser();
  const { isAuthenticated } = useApp();
  const isMahasiswa = currentRole === 'MAHASISWA';
  const canVerify =
    currentRole === 'DOSEN_VERIFIKATOR' ||
    currentRole === 'DOSEN_WALI' ||
    currentRole === 'DOSEN' ||
    currentRole === 'KAPRODI';
  const canSeeRecap =
    currentRole === 'KAPRODI' ||
    currentRole === 'DOSEN_VERIFIKATOR' ||
    currentRole === 'DOSEN' ||
    currentRole === 'ADMIN_PRODI';
  // Saat login, NIM pemilik diambil server dari akun mahasiswa (tidak diketik).
  const nimFromAccount = isMahasiswa && isAuthenticated;
  const [certificates, setCertificates] = useState<StudentCertificate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | CertificateCategory>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [detailModal, setDetailModal] = useState<StudentCertificate | null>(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingCertId, setEditingCertId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentCertificate | null>(null);

  // Verifikasi modal & rejection state
  const [verifyModal, setVerifyModal] = useState<StudentCertificate | null>(null);
  const [verifyDecision, setVerifyDecision] = useState<'TERVERIFIKASI' | 'DITOLAK'>('TERVERIFIKASI');
  const [catatanPenolakan, setCatatanPenolakan] = useState('');
  const [catatanPerbaikan, setCatatanPerbaikan] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  // Form states
  const [mhsNama, setMhsNama] = useState('');
  const [mhsNim, setMhsNim] = useState('');
  // 0 = angkatan belum dipilih.
  const [angkatan, setAngkatan] = useState(0);
  // Identitas akun mahasiswa yang login; server juga menetapkan nama & angkatan dari akun.
  const [akun, setAkun] = useState<{ nim: string; nama: string; angkatan: number } | null>(null);
  const [akunError, setAkunError] = useState<string | null>(null);
  // Pilihan tahun angkatan: tahun ini mundur 7 tahun (dihitung sekali saat halaman dibuka).
  const [tahunAngkatanTerbaru] = useState(() => new Date().getFullYear());
  const [kategori, setKategori] = useState<CertificateCategory>('BAHASA');
  const [jenisSertifikasi, setJenisSertifikasi] = useState('');
  const [lembagaPenerbit, setLembagaPenerbit] = useState('');
  const [nomorSertifikat, setNomorSertifikat] = useState('');
  const [skorLevel, setSkorLevel] = useState('');
  const [nilaiNumerik, setNilaiNumerik] = useState('');
  const [tanggalTerbit, setTanggalTerbit] = useState('');
  const [tanggalKedaluwarsa, setTanggalKedaluwarsa] = useState('');
  const [isSeumurHidup, setIsSeumurHidup] = useState(false);
  // dataUrl terisi bila mahasiswa memilih berkas baru; saat edit, berkas lama tetap dipakai.
  const [fileObj, setFileObj] = useState<{ name: string; size: number; dataUrl?: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [rejectionNotice, setRejectionNotice] = useState<string | null>(null);

  const verifierLabel = `${user?.name || 'Dr. Ahmad Fauzi, M.T.'} (Dosen Verifikator)`;

  const [batchStats, setBatchStats] = useState<CertificateBatchStat[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const reloadData = () =>
    fetchSertifikatData()
      .then((data) => {
        setCertificates(data.certificates);
        setBatchStats(data.batchStats);
        setLoadError(null);
      })
      .catch((err) => setLoadError(`Gagal memuat data sertifikat: ${getErrorMessage(err)}`));

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchSertifikatData()
        .then((data) => {
          if (!active) return;
          setCertificates(data.certificates);
          setBatchStats(data.batchStats);
          setLoadError(null);
        })
        .catch((err) => {
          if (active) setLoadError(`Gagal memuat data sertifikat: ${getErrorMessage(err)}`);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    };
    load();
    window.addEventListener('simpro_storage_change', load);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.removeEventListener('simpro_storage_change', load);
      window.removeEventListener('focus', load);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!nimFromAccount) return;
    let active = true;
    userService
      .getMyProfile()
      .then(({ data }) => {
        if (!active) return;
        setAkun({
          nim: data.nomor_induk ?? '',
          nama: data.nama_lengkap ?? '',
          angkatan: data.angkatan ?? 0,
        });
        setAkunError(null);
      })
      .catch((err) => {
        if (active) setAkunError(`Gagal memuat data akun Anda: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [nimFromAccount]);

  // Angkatan terkunci bila sudah tercatat di akun mahasiswa yang login.
  const angkatanDariAkun = nimFromAccount && Boolean(akun?.angkatan);
  const pilihanAngkatan = useMemo(() => {
    const daftar = Array.from({ length: 8 }, (_, i) => tahunAngkatanTerbaru - i);
    if (angkatan > 0 && !daftar.includes(angkatan)) daftar.push(angkatan);
    return daftar.sort((a, b) => b - a);
  }, [tahunAngkatanTerbaru, angkatan]);

  const resetForm = () => {
    setEditingCertId(null);
    setMhsNama('');
    setMhsNim('');
    setAngkatan(0);
    setKategori('BAHASA');
    setJenisSertifikasi('');
    setLembagaPenerbit('');
    setNomorSertifikat('');
    setSkorLevel('');
    setNilaiNumerik('');
    setTanggalTerbit('');
    setTanggalKedaluwarsa('');
    setIsSeumurHidup(false);
    setFileObj(null);
    setFileError(null);
    setFormError(null);
    setRejectionNotice(null);
  };

  const openNewForm = () => {
    resetForm();
    if (nimFromAccount) {
      setMhsNama(akun?.nama || user?.name || '');
      setMhsNim(akun?.nim || '');
      setAngkatan(akun?.angkatan || 0);
    } else if (isMahasiswa) {
      setMhsNama(user?.name || DEMO_STUDENT.nama);
      setMhsNim(DEMO_STUDENT.nim);
      setAngkatan(DEMO_STUDENT.angkatan);
    }
    setFormModalOpen(true);
  };

  const openEditForm = (cert: StudentCertificate) => {
    setEditingCertId(cert.id);
    // Saat login, nama & angkatan mengikuti akun (server juga menimpanya dari akun).
    setMhsNama((nimFromAccount && akun?.nama) || cert.mahasiswa_nama);
    setMhsNim(cert.mahasiswa_nim);
    setAngkatan((nimFromAccount && akun?.angkatan) || cert.angkatan || 0);
    setKategori(cert.kategori);
    setJenisSertifikasi(cert.jenis_sertifikasi);
    setLembagaPenerbit(cert.lembaga_penerbit);
    setNomorSertifikat(cert.nomor_sertifikat);
    setSkorLevel(cert.skor_level);
    setNilaiNumerik(cert.nilai_numerik !== undefined ? String(cert.nilai_numerik) : '');
    setTanggalTerbit(cert.tanggal_terbit);
    setTanggalKedaluwarsa(cert.tanggal_kedaluwarsa || '');
    setIsSeumurHidup(cert.is_seumur_hidup);
    setFileObj(cert.berkas_nama ? { name: cert.berkas_nama, size: cert.berkas_ukuran || 0 } : null);
    setFileError(null);
    setFormError(null);
    setRejectionNotice(cert.alasan_penolakan || null);
    setFormModalOpen(true);
    setDetailModal(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];
    e.target.value = '';

    const allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'docx', 'xlsx'];
    const ext = file.name.split('.').pop()?.toLowerCase() || '';

    if (!allowedExtensions.includes(ext)) {
      setFileError('Format berkas tidak diizinkan. Gunakan berkas PDF, JPG, PNG, DOCX, atau XLSX.');
      setFileObj(null);
      return;
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      setFileError(`Ukuran berkas melebihi batas maksimum ${ATTACHMENT_LIMIT_LABEL}.`);
      setFileObj(null);
      return;
    }

    try {
      const dataUrl = await readFileAsDataURL(file);
      setFileObj({ name: file.name, size: file.size, dataUrl });
    } catch (err) {
      setFileError(getErrorMessage(err));
      setFileObj(null);
    }
  };

  const handleSave = async (targetStatus: 'DRAF' | 'MENUNGGU') => {
    if (isSaving) return;
    setFormError(null);

    // Validasi dasar
    if (!mhsNama.trim() || (!mhsNim.trim() && !nimFromAccount)) {
      setFormError('Nama dan NIM mahasiswa wajib diisi.');
      return;
    }

    // NIM bisa berhuruf (mis. 12S22001). Saat login NIM diambil dari akun, jadi tidak dicek di sini.
    if (!nimFromAccount && mhsNim.trim() && !/^[A-Za-z0-9]{5,20}$/.test(mhsNim.trim())) {
      setFormError('Format NIM tidak valid. Gunakan 5 hingga 20 huruf atau angka tanpa spasi.');
      return;
    }

    if (!Number.isInteger(angkatan) || angkatan < 2000 || angkatan > new Date().getFullYear()) {
      setFormError('Pilih tahun angkatan (tahun masuk Anda), misalnya 2023.');
      return;
    }

    if (nilaiNumerik.trim() !== '' && (Number.isNaN(Number(nilaiNumerik)) || Number(nilaiNumerik) < 0)) {
      setFormError('Nilai numerik harus berupa angka bernilai positif atau nol.');
      return;
    }

    if (!isSeumurHidup && tanggalTerbit && tanggalKedaluwarsa && tanggalKedaluwarsa < tanggalTerbit) {
      setFormError('Tanggal kedaluwarsa tidak boleh lebih awal dari tanggal terbit sertifikat.');
      return;
    }

    if (targetStatus === 'MENUNGGU') {
      if (!jenisSertifikasi.trim() || !lembagaPenerbit.trim() || !nomorSertifikat.trim() || !skorLevel.trim() || !tanggalTerbit) {
        setFormError('Lengkapi seluruh data wajib: Jenis Sertifikasi, Lembaga, Nomor, Skor/Level, dan Tanggal Terbit.');
        return;
      }
      if (!isSeumurHidup && !tanggalKedaluwarsa && kategori === 'BAHASA') {
        setFormError('Sertifikat bahasa wajib memiliki tanggal kedaluwarsa (atau centang seumur hidup jika berlaku).');
        return;
      }
    }

    const existing = editingCertId ? certificates.find((c) => c.id === editingCertId) : undefined;
    const berkasUrl = fileObj?.dataUrl || existing?.berkas_url || undefined;
    if (targetStatus === 'MENUNGGU' && !berkasUrl) {
      setFormError('Unggah berkas scan sertifikat sebelum mengajukan verifikasi.');
      return;
    }
    const payload: StudentCertificate = {
      id: editingCertId || `cert-${Date.now()}`,
      mahasiswa_nim: mhsNim.trim(),
      mahasiswa_nama: mhsNama.trim(),
      angkatan,
      kategori,
      jenis_sertifikasi: jenisSertifikasi.trim() || 'Draf Sertifikat Baru',
      lembaga_penerbit: lembagaPenerbit.trim() || '-',
      nomor_sertifikat: nomorSertifikat.trim() || '-',
      skor_level: skorLevel.trim() || '-',
      nilai_numerik: nilaiNumerik.trim() !== '' ? parseFloat(nilaiNumerik) : undefined,
      tanggal_terbit: tanggalTerbit || new Date().toISOString().split('T')[0],
      tanggal_kedaluwarsa: isSeumurHidup ? undefined : (tanggalKedaluwarsa || undefined),
      is_seumur_hidup: isSeumurHidup,
      berkas_url: berkasUrl || "",
      berkas_nama: fileObj?.name || existing?.berkas_nama || undefined,
      berkas_ukuran: fileObj?.size || existing?.berkas_ukuran || undefined,
      status: targetStatus,
      alasan_penolakan: undefined,
      catatan_perbaikan: undefined,
      is_kedaluwarsa: false,
      is_segera_kedaluwarsa: false,
      created_at: existing?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setIsSaving(true);
    const res = await (editingCertId
      ? sertifikatService.updateCertificate(editingCertId, payload)
      : sertifikatService.createCertificate(payload)
    )
      .catch((err) => {
        setFormError(`Sertifikat gagal disimpan: ${getErrorMessage(err)}`);
        return null;
      })
      .finally(() => setIsSaving(false));
    if (!res) return;

    await reloadData();
    setFormModalOpen(false);
    resetForm();
    showToast(
      'success',
      targetStatus === 'MENUNGGU'
        ? `Sertifikat ${payload.jenis_sertifikasi} berhasil diajukan untuk verifikasi dosen.`
        : `Draf sertifikat ${payload.jenis_sertifikasi} berhasil disimpan.`
    );
  };

  // Delete draft certificate with confirmation modal
  const confirmDeleteCertificate = async () => {
    if (!deleteTarget || isSaving) return;
    setIsSaving(true);
    const res = await sertifikatService
      .deleteCertificate(deleteTarget.id)
      .catch((err) => {
        showToast('error', `Draf sertifikat gagal dihapus: ${getErrorMessage(err)}`);
        return null;
      })
      .finally(() => setIsSaving(false));
    if (!res) {
      setDeleteTarget(null);
      return;
    }
    setCertificates((prev) => prev.filter((c) => c.id !== deleteTarget.id));
    if (detailModal?.id === deleteTarget.id) {
      setDetailModal(null);
    }
    showToast('info', `Draf sertifikat "${deleteTarget.jenis_sertifikasi}" milik ${deleteTarget.mahasiswa_nama} telah dihapus.`);
    setDeleteTarget(null);
  };

  // Submit decision by Dosen Verifikator
  const submitVerification = async () => {
    if (!verifyModal || isSaving) return;
    setVerifyError(null);
    if (verifyDecision === 'DITOLAK' && !catatanPenolakan.trim()) {
      setVerifyError('Alasan penolakan wajib diisi agar mahasiswa mengetahui bagian yang perlu diperbaiki.');
      return;
    }

    const isApprove = verifyDecision === 'TERVERIFIKASI';
    setIsSaving(true);
    const res = await sertifikatService
      .verifyCertificate(verifyModal.id, {
        status: verifyDecision,
        alasan_penolakan: isApprove ? undefined : catatanPenolakan.trim(),
        catatan_perbaikan: isApprove ? undefined : (catatanPerbaikan.trim() || undefined),
        verifikator_nama: verifierLabel,
      })
      .catch((err) => {
        setVerifyError(`Keputusan verifikasi gagal disimpan: ${getErrorMessage(err)}`);
        return null;
      })
      .finally(() => setIsSaving(false));
    if (!res) return;
    await reloadData();

    showToast(
      isApprove ? 'success' : 'error',
      `Sertifikat ${verifyModal.jenis_sertifikasi} (${verifyModal.mahasiswa_nama}) berhasil ${
        isApprove ? 'diverifikasi sah' : 'dikembalikan ke mahasiswa untuk perbaikan'
      }.`
    );
    setVerifyModal(null);
    setCatatanPenolakan('');
    setCatatanPerbaikan('');
    setVerifyError(null);
  };

  // RBAC tingkat baris data (NF-02): Mahasiswa hanya melihat datanya sendiri.
  // Saat login, backend sudah membatasi data ke NIM mahasiswa yang login;
  // filter NIM demo hanya dipakai pada mode demo.
  const roleScopedCertificates = useMemo(() => {
    if (isMahasiswa && !isAuthenticated) {
      return certificates.filter((c) => c.mahasiswa_nim === DEMO_MAHASISWA_NIM);
    }
    return certificates;
  }, [certificates, isMahasiswa, isAuthenticated]);

  // Filtered certificates for Tab Daftar
  const filteredCertificates = useMemo(() => {
    return roleScopedCertificates.filter((c) => {
      const matchCat = selectedCategory === 'ALL' || c.kategori === selectedCategory;
      const matchStatus = selectedStatus === 'ALL' || c.status === selectedStatus;
      const matchSearch =
        c.mahasiswa_nama.toLowerCase().includes(search.toLowerCase()) ||
        c.mahasiswa_nim.includes(search) ||
        c.jenis_sertifikasi.toLowerCase().includes(search.toLowerCase()) ||
        c.nomor_sertifikat.toLowerCase().includes(search.toLowerCase()) ||
        c.lembaga_penerbit.toLowerCase().includes(search.toLowerCase());
      return matchCat && matchStatus && matchSearch;
    });
  }, [roleScopedCertificates, selectedCategory, selectedStatus, search]);

  // Export handler (CSV for Excel / Print dialog for PDF)
  const handleExport = (format: 'xlsx' | 'pdf', scope: 'daftar' | 'rekap' = 'daftar') => {
    if (typeof window === 'undefined') return;
    if (format === 'pdf') {
      showToast('info', 'Membuka pratinjau cetak laporan untuk disimpan sebagai PDF.');
      window.print();
      return;
    }

    let csvRows: string[] = [];
    let fileName = 'daftar-sertifikat-mahasiswa.csv';

    if (scope === 'rekap') {
      fileName = 'rekapitulasi-sertifikat-per-angkatan.csv';
      csvRows = [
        'Angkatan,Total Mahasiswa,Mahasiswa Tersertifikasi,Sertifikat Bahasa,Sertifikat Profesi,Total Terverifikasi,Persentase Capaian',
        ...batchStats.map(
          (s) =>
            `${s.angkatan},${s.total_mahasiswa},${s.mahasiswa_memiliki_sertifikat},${s.sertifikat_bahasa},${s.sertifikat_profesi},${s.total_sertifikat_terverifikasi},${s.persentase_kepemilikan}%`
        ),
      ];
    } else {
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      csvRows = [
        'NIM,Nama Mahasiswa,Angkatan,Kategori,Jenis Sertifikasi,Lembaga Penerbit,Nomor Sertifikat,Skor/Level,Tanggal Terbit,Kedaluwarsa,Status',
        ...filteredCertificates.map((c) =>
          [
            esc(c.mahasiswa_nim),
            esc(c.mahasiswa_nama),
            c.angkatan,
            esc(c.kategori === 'BAHASA' ? 'Bahasa Asing' : 'Profesi & Kompetensi'),
            esc(c.jenis_sertifikasi),
            esc(c.lembaga_penerbit),
            esc(c.nomor_sertifikat),
            esc(c.skor_level),
            esc(c.tanggal_terbit),
            esc(c.is_seumur_hidup ? 'Seumur Hidup' : c.tanggal_kedaluwarsa || '-'),
            esc(c.status),
          ].join(',')
        ),
      ];
    }

    const blob = new Blob([`\uFEFF${csvRows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('success', `Laporan berhasil diunduh sebagai ${fileName}.`);
  };

  const resetFilters = () => {
    setSelectedCategory('ALL');
    setSelectedStatus('ALL');
    setSearch('');
  };


  // Statistics
  const verifiedCount = roleScopedCertificates.filter((c) => c.status === 'TERVERIFIKASI').length;
  const pendingCount = roleScopedCertificates.filter((c) => c.status === 'MENUNGGU').length;
  const needAttentionCount = roleScopedCertificates.filter(
    (c) => c.status === 'DITOLAK' || c.is_segera_kedaluwarsa || c.is_kedaluwarsa
  ).length;

  // Kolom tabel daftar sertifikat
  const allDaftarColumns: DataTableColumn<StudentCertificate>[] = [
    {
      key: 'mahasiswa',
      header: 'Mahasiswa & Angkatan',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0">
            {r.mahasiswa_nama.charAt(0)}
          </div>
          <div className="min-w-[9rem]">
            <div className="font-semibold text-slate-900 text-sm leading-snug">{r.mahasiswa_nama}</div>
            <div className="text-xs text-slate-500 font-mono mt-0.5 whitespace-nowrap">
              {r.mahasiswa_nim} · {r.angkatan}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'jenis_sertifikasi',
      header: 'Sertifikasi & Kategori',
      render: (r) => (
        <div className="space-y-1 max-w-xs">
          <div className="font-semibold text-slate-900 text-sm leading-snug">{r.jenis_sertifikasi}</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-bold border ${
                r.kategori === 'BAHASA'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-purple-50 text-purple-700 border-purple-200'
              }`}
            >
              {r.kategori === 'BAHASA' ? 'Bahasa Asing' : 'Profesi & Kompetensi'}
            </span>
            <span className="text-xs text-slate-500 truncate">{r.lembaga_penerbit}</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            <span className="font-mono text-slate-600">{r.nomor_sertifikat}</span>
            <span className="inline-flex items-center font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-md border border-blue-200">
              Skor: {r.skor_level}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'masa_berlaku',
      header: 'Masa Berlaku',
      render: (r) => (
        <div className="space-y-1 text-sm">
          {r.is_seumur_hidup ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              <Check size={11} /> Seumur Hidup
            </span>
          ) : !r.tanggal_kedaluwarsa ? (
            <span className="text-xs text-slate-400">Tanggal belum diisi</span>
          ) : (
            <div>
              <div className="text-slate-700 font-medium">
                s.d. {formatDateShort(r.tanggal_kedaluwarsa)}
              </div>
              {r.is_kedaluwarsa ? (
                <span className="inline-block mt-0.5 text-xs font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                  Kedaluwarsa
                </span>
              ) : r.is_segera_kedaluwarsa ? (
                <span className="inline-block mt-0.5 text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  &lt; 30 Hari Lagi
                </span>
              ) : (
                <span className="inline-block mt-0.5 text-xs text-slate-500">Masa Aktif Sah</span>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status Validasi',
      render: (r) => <StatusBadge status={r.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right min-w-[170px] whitespace-nowrap',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setDetailModal(r)}
            className="h-7 px-2.5 text-sm font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 inline-flex items-center gap-1 transition-all shadow-2xs"
            title="Lihat Detail Sertifikat"
          >
            <Eye size={12} /> Detail
          </button>
          {isMahasiswa && (r.status === 'DRAF' || r.status === 'DITOLAK') && (
            <button
              type="button"
              onClick={() => openEditForm(r)}
              className="h-7 px-2.5 text-sm font-semibold rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 inline-flex items-center gap-1 transition-all shadow-2xs"
              title={r.status === 'DITOLAK' ? 'Perbaiki Sertifikat' : 'Lanjutkan Edit'}
            >
              <Edit3 size={12} /> {r.status === 'DITOLAK' ? 'Perbaiki' : 'Edit'}
            </button>
          )}
          {isMahasiswa && r.status === 'DRAF' && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="h-7 px-2 text-sm font-semibold rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 inline-flex items-center gap-1 transition-all shadow-2xs"
              title="Hapus Draf Sertifikat"
            >
              <Trash2 size={12} />
            </button>
          )}
          {canVerify && r.status === 'MENUNGGU' && (
            <button
              type="button"
              onClick={() => {
                setVerifyModal(r);
                setVerifyDecision('TERVERIFIKASI');
                setCatatanPenolakan('');
                setCatatanPerbaikan('');
                setVerifyError(null);
              }}
              className="h-7 px-2.5 text-sm font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1 transition-all shadow-2xs"
              title="Verifikasi Validitas"
            >
              <ShieldCheck size={12} /> Verifikasi
            </button>
          )}
        </div>
      ),
    },
  ];

  // Mahasiswa hanya melihat sertifikatnya sendiri: kolom identitas tidak perlu.
  const daftarColumns = isMahasiswa ? allDaftarColumns.filter((c) => c.key !== 'mahasiswa') : allDaftarColumns;

  return (
    <div className="space-y-6">
      <InlineAlert message={loadError} onDismiss={() => setLoadError(null)} />
      {/* Page Header */}
      <PageHeader
        title="Sertifikat Bahasa & Profesi"
        description="Pusat pencatatan, verifikasi dosen, dan rekapitulasi kelulusan berbasis sertifikasi kemampuan bahasa asing serta kompetensi profesi mahasiswa untuk akreditasi prodi dan SKPI."
        badge={
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 border border-blue-200">
            Standar Akreditasi &amp; SKPI
          </span>
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {canVerify && (
              <Link
                href="/dashboard/sertifikat/verifikasi"
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 shadow-xs"
              >
                <ShieldCheck className="h-4 w-4 text-blue-600" />
                Verifikasi
                {pendingCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800">{pendingCount}</span>
                )}
              </Link>
            )}
            {canSeeRecap && (
              <Link
                href="/dashboard/sertifikat/rekap"
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 shadow-xs"
              >
                <FileCheck className="h-4 w-4 text-blue-600" />
                Rekap &amp; Masa Berlaku
              </Link>
            )}
            {isMahasiswa && (
              <button
                type="button"
                onClick={openNewForm}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="h-4 w-4" />
                Unggah Sertifikat Baru
              </button>
            )}
            <ExportMenu
              filename="daftar-sertifikat-mahasiswa"
              onExport={(fmt) => handleExport(fmt)}
            />
          </div>
        }
      />

      {/* Feedback Toast */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center justify-between shadow-xs ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : toast.type === 'error' ? (
              <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-blue-600 shrink-0" />
            )}
            <span className="font-medium">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-500 hover:text-slate-800 font-bold ml-2 text-base leading-none"
            aria-label="Tutup notifikasi"
          >
            ×
          </button>
        </div>
      )}

      {/* KPI Stats Symmetrical Grid (Color Icon Containers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Total Sertifikat"
          value={`${roleScopedCertificates.length} Berkas`}
          subtitle={isMahasiswa ? 'Sertifikat pribadi Anda' : 'Tercatat di basis data prodi'}
          color="blue"
          icon={<FileBadge size={18} />}
        />
        <StatCard
          title="Terverifikasi"
          value={`${verifiedCount} Berkas`}
          subtitle="Tervalidasi & masuk rekap resmi"
          color="emerald"
          icon={<CheckCircle2 size={18} />}
        />
        <StatCard
          title="Menunggu Validasi"
          value={`${pendingCount} Berkas`}
          subtitle="Menanti peninjauan verifikator"
          color="amber"
          icon={<Clock size={18} />}
        />
        <StatCard
          title="Perlu Perhatian"
          value={`${needAttentionCount} Berkas`}
          subtitle="Ditolak / segera kedaluwarsa"
          color="rose"
          icon={<AlertTriangle size={18} />}
        />
      </div>

      {/* ========================================================================= */}
      {/* DAFTAR SERTIFIKAT */}
      {/* ========================================================================= */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          {/* Toolbar Pencarian & Filter Terstandar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-slate-500 flex items-center gap-1">
                <Filter className="h-3.5 w-3.5" />
                Filter:
              </span>

              {/* Filter Kategori */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                {(['ALL', 'BAHASA', 'PROFESI_KOMPETENSI'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1 rounded text-sm font-semibold transition-colors ${
                      selectedCategory === cat
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat === 'ALL' ? 'Semua Kategori' : cat === 'BAHASA' ? 'Bahasa Asing' : 'Profesi & Kompetensi'}
                  </button>
                ))}
              </div>

              {/* Filter Status */}
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="rounded-lg border border-slate-300 p-1.5 text-sm text-slate-700 bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="ALL">Semua Status Validasi</option>
                <option value="MENUNGGU">Menunggu Validasi</option>
                <option value="TERVERIFIKASI">Terverifikasi Sah</option>
                <option value="DITOLAK">Ditolak / Perlu Revisi</option>
                <option value="DRAF">Draf Tersimpan</option>
              </select>
            </div>

            {/* Kotak Pencarian */}
            <div className="flex items-center gap-3">
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isMahasiswa ? 'Cari nama atau nomor sertifikat...' : 'Cari mahasiswa, NIM, atau nomor...'}
                  className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>
              <span className="text-sm text-slate-500 whitespace-nowrap hidden sm:inline">
                Menampilkan <strong>{filteredCertificates.length}</strong> data
              </span>
            </div>
          </div>

          {/* Tabel Sertifikat */}
          {isLoading ? (
            <div className="py-16 text-center text-slate-500 text-sm space-y-2">
              <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p>Memuat data sertifikat mahasiswa...</p>
            </div>
          ) : filteredCertificates.length === 0 ? (
            <div className="py-14 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 space-y-2">
              <FileBadge className="h-8 w-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">Data sertifikat tidak ditemukan</p>
              <p className="text-sm text-slate-500">
                Belum ada berkas yang sesuai dengan filter atau kata kunci pencarian saat ini.
              </p>
              {(selectedCategory !== 'ALL' || selectedStatus !== 'ALL' || search.trim() !== '') && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                >
                  <RefreshCw size={12} /> Reset Filter
                </button>
              )}
            </div>
          ) : (
            <DataTable
              columns={daftarColumns}
              data={filteredCertificates}
              emptyMessage="Tidak ada data sertifikat mahasiswa untuk filter yang dipilih."
            />
          )}
        </div>

      {/* ========================================================================= */}
      {/* MODAL: DETAIL SERTIFIKAT */}
      {/* ========================================================================= */}
      <Modal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title="Detail Berkas Sertifikat Mahasiswa"
        size="md"
      >
        {detailModal && (
          <div className="space-y-4">
            {detailModal.status === 'DITOLAK' && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <XCircle size={15} />
                  <span>Catatan Penolakan oleh Dosen Verifikator:</span>
                </div>
                <p className="text-slate-700 pl-5">
                  {detailModal.alasan_penolakan || 'Dokumen scan tidak terbaca jelas atau nomor registrasi tidak valid.'}
                </p>
                {detailModal.catatan_perbaikan && (
                  <p className="text-slate-600 pl-5 text-xs italic">
                    Saran: {detailModal.catatan_perbaikan}
                  </p>
                )}
              </div>
            )}

            {detailModal.status === 'TERVERIFIKASI' && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>
                  Sertifikat telah terverifikasi sah. Berkas terkunci dan tidak dapat diubah tanpa izin prodi.
                </span>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Nama Mahasiswa:</span>
                <span className="font-semibold text-slate-800">{detailModal.mahasiswa_nama}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">NIM / Angkatan:</span>
                <span className="font-semibold text-slate-800">
                  {detailModal.mahasiswa_nim} (Angkatan {detailModal.angkatan})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Kategori:</span>
                <span className="font-medium text-slate-800">
                  {detailModal.kategori === 'BAHASA' ? 'Bahasa Asing' : 'Profesi & Kompetensi'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Jenis Sertifikasi:</span>
                <span className="font-semibold text-slate-800">{detailModal.jenis_sertifikasi}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Lembaga Penerbit:</span>
                <span className="font-semibold text-slate-800">{detailModal.lembaga_penerbit}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Nomor Sertifikat:</span>
                <span className="font-mono font-semibold text-slate-800">{detailModal.nomor_sertifikat}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Hasil / Skor / Level:</span>
                <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                  {detailModal.skor_level}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Masa Berlaku:</span>
                <span className="font-medium text-slate-800">
                  {formatDateShort(detailModal.tanggal_terbit)} s.d.{' '}
                  {detailModal.is_seumur_hidup
                    ? 'Seumur Hidup'
                    : detailModal.tanggal_kedaluwarsa
                    ? formatDateShort(detailModal.tanggal_kedaluwarsa)
                    : '-'}
                </span>
              </div>
              <div className="space-y-1.5">
                <span className="text-slate-400">Berkas Dokumen:</span>
                <EvidenceAttachment
                  url={detailModal.berkas_url}
                  fileName={detailModal.berkas_nama}
                  caption="Scan sertifikat"
                />
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Status Validasi:</span>
                <StatusBadge status={detailModal.status} size="sm" />
              </div>
              {detailModal.diverifikasi_oleh && (
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-400">Diverifikasi Oleh:</span>
                  <span className="font-medium text-slate-800">{detailModal.diverifikasi_oleh}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              {isMahasiswa && detailModal.status === 'DITOLAK' && (
                <button
                  type="button"
                  onClick={() => openEditForm(detailModal)}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors flex items-center gap-1.5 shadow-xs"
                >
                  <RefreshCw size={13} /> Perbaiki &amp; Ajukan Ulang
                </button>
              )}
              {isMahasiswa && detailModal.status === 'DRAF' && (
                <>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(detailModal)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 transition-colors flex items-center gap-1.5"
                  >
                    <Trash2 size={13} /> Hapus Draf
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(detailModal)}
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors flex items-center gap-1.5 shadow-xs"
                  >
                    <Edit3 size={13} /> Lanjutkan Draf
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL: VERIFIKASI DOSEN */}
      {/* ========================================================================= */}
      <Modal
        open={Boolean(verifyModal)}
        onClose={() => setVerifyModal(null)}
        title="Validasi Sertifikat Mahasiswa"
        size="md"
      >
        {verifyModal && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 space-y-1.5">
              <div className="font-bold text-slate-900 text-sm">{verifyModal.jenis_sertifikasi}</div>
              <div className="text-slate-500">
                Oleh: <strong>{verifyModal.mahasiswa_nama}</strong> ({verifyModal.mahasiswa_nim})
              </div>
              <div className="flex items-center gap-3 pt-1 text-slate-600">
                <span>Lembaga: <strong>{verifyModal.lembaga_penerbit}</strong></span>
                <span>•</span>
                <span>No: <strong className="font-mono">{verifyModal.nomor_sertifikat}</strong></span>
                <span>•</span>
                <span>Skor: <strong className="text-blue-700">{verifyModal.skor_level}</strong></span>
              </div>
            </div>

            {verifyError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{verifyError}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">Keputusan Verifikasi *</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setVerifyDecision('TERVERIFIKASI');
                    setVerifyError(null);
                  }}
                  className={`p-3 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                    verifyDecision === 'TERVERIFIKASI'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  Setujui &amp; Verifikasi Sah
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyDecision('DITOLAK');
                    setVerifyError(null);
                  }}
                  className={`p-3 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                    verifyDecision === 'DITOLAK'
                      ? 'border-rose-500 bg-rose-50 text-rose-800 ring-2 ring-rose-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <XCircle size={16} className="text-rose-600" />
                  Tolak / Minta Revisi
                </button>
              </div>
            </div>

            {verifyDecision === 'DITOLAK' && (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Alasan Penolakan (Wajib Diisi) *
                  </label>
                  <textarea
                    rows={2}
                    value={catatanPenolakan}
                    onChange={(e) => setCatatanPenolakan(e.target.value)}
                    placeholder="Contoh: Dokumen scan buram, nomor sertifikat tidak terlacak di pangkalan data penerbit."
                    className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-rose-500"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Saran &amp; Arahan Perbaikan (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={catatanPerbaikan}
                    onChange={(e) => setCatatanPerbaikan(e.target.value)}
                    placeholder="Contoh: Silakan unggah ulang scan dokumen asli dengan resolusi minimal 300 DPI."
                    className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setVerifyModal(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={submitVerification}
                disabled={isSaving}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors ${
                  verifyDecision === 'TERVERIFIKASI'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                Simpan Keputusan
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL: FORM UNGGAH / PERBAIKI SERTIFIKAT */}
      {/* ========================================================================= */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingCertId ? 'Perbaiki / Perbarui Pengajuan Sertifikat' : 'Unggah Sertifikat Bahasa & Profesi'}
        size="md"
      >
        <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          {rejectionNotice && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              <p className="font-bold flex items-center gap-1 mb-0.5">
                <AlertTriangle size={13} /> Catatan Perbaikan Sebelumnya:
              </p>
              <p className="text-slate-700">{rejectionNotice}</p>
            </div>
          )}

          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <InlineAlert message={nimFromAccount ? akunError : null} />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Nama Mahasiswa *</label>
              <input
                type="text"
                value={mhsNama}
                onChange={(e) => setMhsNama(e.target.value)}
                readOnly={isMahasiswa}
                placeholder="Nama lengkap mahasiswa"
                className={`w-full rounded-lg border p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500 ${isMahasiswa ? 'border-slate-200 bg-slate-50' : 'border-slate-300'}`}
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">NIM Mahasiswa *</label>
              <input
                type="text"
                value={nimFromAccount && !mhsNim ? 'Diisi otomatis dari akun Anda' : mhsNim}
                onChange={(e) => setMhsNim(e.target.value)}
                readOnly={isMahasiswa}
                placeholder="NIM mahasiswa"
                className={`w-full rounded-lg border p-2 text-sm focus:outline-none focus:border-blue-500 ${isMahasiswa ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-slate-300 text-slate-800'}`}
                required={!nimFromAccount}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Kategori Sertifikat *</label>
              <select
                value={kategori}
                onChange={(e) => setKategori(e.target.value as CertificateCategory)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-700 bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="BAHASA">Bahasa Asing (TOEFL, IELTS, dll)</option>
                <option value="PROFESI_KOMPETENSI">Profesi &amp; Kompetensi (BNSP, Industri)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Tahun Angkatan *</label>
              <select
                value={angkatan || ''}
                onChange={(e) => setAngkatan(Number(e.target.value) || 0)}
                disabled={angkatanDariAkun}
                className={`w-full rounded-lg border p-2 text-sm focus:outline-none focus:border-blue-500 ${angkatanDariAkun ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-slate-300 bg-white text-slate-700'}`}
                required
              >
                <option value="">Pilih tahun angkatan</option>
                {pilihanAngkatan.map((tahun) => (
                  <option key={tahun} value={tahun}>
                    {tahun}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {nimFromAccount && (
            <p className="text-xs text-slate-500 -mt-1">
              {angkatanDariAkun
                ? 'Nama, NIM, dan angkatan diambil dari akun Anda.'
                : 'Nama dan NIM diambil dari akun Anda. Angkatan belum tercatat di akun, pilih tahun masuk Anda.'}
            </p>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Jenis Sertifikasi *</label>
            <input
              type="text"
              value={jenisSertifikasi}
              onChange={(e) => setJenisSertifikasi(e.target.value)}
              placeholder="Contoh: TOEFL ITP, AWS Certified Cloud Practitioner, Junior Web Developer BNSP"
              className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Lembaga Penerbit *</label>
              <input
                type="text"
                value={lembagaPenerbit}
                onChange={(e) => setLembagaPenerbit(e.target.value)}
                placeholder="Contoh: ETS, BNSP, Microsoft"
                className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Nomor Registrasi Sertifikat *</label>
              <input
                type="text"
                value={nomorSertifikat}
                onChange={(e) => setNomorSertifikat(e.target.value)}
                placeholder="Contoh: FTS-ITP-2024-88912"
                className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 font-mono focus:outline-none focus:border-blue-500"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Hasil / Skor / Level *</label>
              <input
                type="text"
                value={skorLevel}
                onChange={(e) => setSkorLevel(e.target.value)}
                placeholder="Contoh: 520, Band 6.5, Kompeten"
                className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Nilai Numerik (Opsional)</label>
              <input
                type="number"
                step="0.1"
                value={nilaiNumerik}
                onChange={(e) => setNilaiNumerik(e.target.value)}
                placeholder="Contoh: 520"
                className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Tanggal Terbit *</label>
              <input
                type="date"
                value={tanggalTerbit}
                onChange={(e) => setTanggalTerbit(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Tanggal Kedaluwarsa {isSeumurHidup ? '(Tidak Berlaku)' : '*'}
              </label>
              <input
                type="date"
                disabled={isSeumurHidup}
                value={tanggalKedaluwarsa}
                onChange={(e) => setTanggalKedaluwarsa(e.target.value)}
                className={`w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-800 focus:outline-none focus:border-blue-500 ${
                  isSeumurHidup ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : ''
                }`}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="seumurHidupCheck"
              checked={isSeumurHidup}
              onChange={(e) => {
                setIsSeumurHidup(e.target.checked);
                if (e.target.checked) setTanggalKedaluwarsa('');
              }}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
            />
            <label htmlFor="seumurHidupCheck" className="text-xs text-slate-700 font-medium cursor-pointer">
              Sertifikat berlaku seumur hidup (tanpa tanggal kedaluwarsa)
            </label>
          </div>

          {/* Area Unggah Berkas */}
          <div className="space-y-1.5 pt-1">
            <label className="text-xs font-semibold text-slate-700 block">
              Unggah Berkas Scan Sertifikat (PDF, JPG, PNG, Maks. {ATTACHMENT_LIMIT_LABEL}) *
            </label>
            <div className="border-2 border-dashed border-slate-200 rounded-xl p-4 text-center hover:border-blue-300 transition-colors bg-slate-50/50">
              <input
                type="file"
                id="certFile"
                accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx"
                onChange={handleFileChange}
                className="hidden"
              />
              <label htmlFor="certFile" className="cursor-pointer block">
                <Upload className="h-7 w-7 text-blue-600 mx-auto mb-1.5" />
                <span className="text-sm font-semibold text-blue-600 hover:underline">
                  {fileObj ? fileObj.name : 'Pilih dokumen dari perangkat Anda'}
                </span>
                <p className="text-xs text-slate-400 mt-1">
                  {fileObj
                    ? fileObj.dataUrl
                      ? `${(fileObj.size / 1024).toFixed(1)} KB · siap diunggah`
                      : 'Berkas tersimpan · pilih berkas lain untuk mengganti'
                    : `Maksimal ${ATTACHMENT_LIMIT_LABEL} (PDF diutamakan)`}
                </p>
              </label>
            </div>
            {fileError && <p className="text-sm text-rose-600 font-medium">{fileError}</p>}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => handleSave('DRAF')}
              disabled={isSaving}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
            >
              Simpan sebagai Draf
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleSave('MENUNGGU')}
                disabled={isSaving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-xs"
              >
                {editingCertId ? 'Simpan & Ajukan Ulang' : 'Ajukan untuk Verifikasi'}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL: KONFIRMASI HAPUS DRAF SERTIFIKAT */}
      {/* ========================================================================= */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Konfirmasi Hapus Draf Sertifikat"
        size="sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                Tindakan ini tidak dapat dibatalkan
              </p>
              <p className="text-rose-800">
                Apakah Anda yakin ingin menghapus draf sertifikat{' '}
                <strong>{deleteTarget.jenis_sertifikasi}</strong> atas nama{' '}
                <strong>{deleteTarget.mahasiswa_nama}</strong> ({deleteTarget.mahasiswa_nim})?
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDeleteCertificate}
                disabled={isSaving}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
              >
                <Trash2 size={13} /> Hapus Draf
              </button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}
