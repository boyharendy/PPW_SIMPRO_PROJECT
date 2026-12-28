'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import Modal from '@/components/ui/Modal';
import InlineAlert from '@/components/ui/InlineAlert';
import { useApp, useUser } from '@/lib/context';
import { perwalianService } from '@/lib/api/services/perwalian.service';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import { downloadWordTable, printAsPdf } from '@/lib/export-file';
import { daysBetween, isInPeriod, perwalianDeadline, toISODate, useActivePeriod } from '@/lib/period-scope';
import { useToday } from '@/lib/hooks/useToday';
import type {
  ClassPerwalianReport,
  DosenWaliSessionReport,
  PerwalianStatus,
  PerwalianSessionType,
  AttentionStudent,
  DosenWaliStudentNote,
} from '@/lib/types';
import { formatDate, formatDateTime, getStatusLabel } from '@/lib/utils';
import DosenBelumBerperanBadge from '@/components/kemahasiswaan/DosenBelumBerperanBadge';
import {
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Plus,
  Bell,
  Eye,
  FileCheck,
  Send,
  PieChart,
  Trash2,
  Calendar,
  BookOpen,
  FileText,
  Filter,
  CheckCircle,
  HelpCircle,
  AlertCircle,
  Lock,
  ArrowLeft,
  Pencil,
  RotateCcw,
  FileDown,
  Printer,
  UserCheck,
} from 'lucide-react';


// SIMPRO khusus Prodi Sistem Informasi: pola kelas SI-ANGKATAN-ROMBEL, contoh SI-2024-A.
const KELAS_PATTERN = /^SI-\d{4}-[A-Z0-9]{1,3}$/;

export default function LaporanPerwalianPage() {
  const { user, currentRole } = useUser();
  const { isAuthenticated } = useApp();
  const [activeTab, setActiveTab] = useState<'KELAS' | 'SESI_DOSEN' | 'STATUS_MONITORING'>('KELAS');

  const canAccessPage =
    currentRole === 'KETUA_KELAS' ||
    currentRole === 'DOSEN_WALI' ||
    currentRole === 'KAPRODI';
  const isKetuaKelas = currentRole === 'KETUA_KELAS';
  const isDosenWali = currentRole === 'DOSEN_WALI';
  const isKaprodi = currentRole === 'KAPRODI';
  const canViewRecap = currentRole === 'KAPRODI';
  const canViewSessions = currentRole === 'KAPRODI' || currentRole === 'DOSEN_WALI';
  const canManageMonitoring = currentRole === 'KAPRODI' || currentRole === 'DOSEN_WALI';
  const demoActor = useMemo(
    () => ({
      role: currentRole,
      userId: user?.id,
      nim: isKetuaKelas ? DEMO_STUDENT.nim : undefined,
    }),
    [currentRole, user?.id, isKetuaKelas]
  );

  // Filter state
  // Periode berjalan (null sampai halaman terpasang di peramban).
  const period = useActivePeriod();
  const today = useToday();
  const [selectedAngkatan, setSelectedAngkatan] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');

  // State data
  const [rawClassReports, setClassReports] = useState<ClassPerwalianReport[]>([]);
  // Mode demo: batasi data sesuai aktor (saat login, backend yang membatasi).
  // Fail-closed: Dosen Wali hanya melihat kelas yang ditetapkan kepadanya.
  const classReports = useMemo(() => {
    if (isAuthenticated) return rawClassReports;
    if (isKetuaKelas) return rawClassReports.filter((r) => r.ketua_kelas_nim === DEMO_STUDENT.nim);
    if (isDosenWali) {
      return rawClassReports.filter(
        (r) => r.status !== 'DRAF' && r.status !== 'BELUM' && Boolean(r.dosen_wali_id) && r.dosen_wali_id === user?.id
      );
    }
    return rawClassReports;
  }, [rawClassReports, isAuthenticated, isKetuaKelas, isDosenWali, user?.id]);
  // Ketua Kelas melapor untuk kelasnya sendiri (bukan memilih kelas lain).
  const ownReport = isKetuaKelas ? classReports[0] : undefined;
  const ownKelas = isKetuaKelas ? (isAuthenticated ? ownReport?.kelas : DEMO_STUDENT.kelas) : undefined;
  // Satu laporan per kelas per semester: bila sudah ada, Ketua Kelas melanjutkan laporan itu.
  const currentPeriodReport = isKetuaKelas
    ? classReports.find((r) => isInPeriod(r, period))
    : undefined;
  const canContinueCurrent =
    !!currentPeriodReport && ['DRAF', 'BELUM', 'REVISI'].includes(currentPeriodReport.status);
  const [classFormError, setClassFormError] = useState<string | null>(null);
  const [rawDosenSessions, setDosenSessions] = useState<DosenWaliSessionReport[]>([]);
  // Notulen bimbingan memuat catatan akademik: Dosen Wali hanya melihat sesinya sendiri (fail-closed).
  const dosenSessions = useMemo(() => {
    if (isAuthenticated || !isDosenWali) return rawDosenSessions;
    return rawDosenSessions.filter((s) => Boolean(s.dosen_wali_id) && s.dosen_wali_id === user?.id);
  }, [rawDosenSessions, isAuthenticated, isDosenWali, user?.id]);
  const [loadingData, setLoading] = useState(true);
  const loading = canAccessPage && loadingData;
  const [loadError, setLoadError] = useState<string | null>(null);
  // Statistik & monitoring hanya untuk periode berjalan; tabel tetap menampilkan riwayat.
  const periodReports = classReports.filter((r) => isInPeriod(r, period));
  const periodSessions = dosenSessions.filter((s) => isInPeriod(s, period));
  const deadlineISO = period ? perwalianDeadline(period) : null;
  const daysToDeadline = deadlineISO && today ? daysBetween(toISODate(today), deadlineISO) : null;

  useEffect(() => {
    let active = true;
    // Admin Prodi bukan aktor Modul 1; Ketua Kelas tidak membaca notulen dosen wali.
    if (!canAccessPage) return;
    const loadSessions: Promise<{ data: DosenWaliSessionReport[] }> =
      currentRole === 'KETUA_KELAS' ? Promise.resolve({ data: [] }) : perwalianService.getAdvisorSessions(undefined, demoActor);
    Promise.all([perwalianService.getClassReports(undefined, demoActor), loadSessions])
      .then(([reportsRes, sessionsRes]) => {
        if (!active) return;
        setClassReports(reportsRes.data);
        setDosenSessions(sessionsRes.data);
        setLoadError(null);
      })
      .catch((err) => {
        if (active) setLoadError(`Gagal memuat data perwalian: ${getErrorMessage(err)}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, currentRole, canAccessPage, demoActor]);

  // Daftar dosen wali untuk penetapan oleh Kaprodi
  const [accountDosenWali, setAccountDosenWali] = useState<{ id: string; nama: string }[]>([]);
  const [dosenWaliReady, setDosenWaliReady] = useState(false);
  const [dosenWaliLoadError, setDosenWaliLoadError] = useState<string | null>(null);
  const [assigningReport, setAssigningReport] = useState<ClassPerwalianReport | null>(null);
  const [selectedAdvisorKey, setSelectedAdvisorKey] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !isKaprodi) return;
    let active = true;
    // Hanya akun aktif yang sudah berperan Dosen Wali (server menolak dosen lain).
    perwalianService
      .getDosenWaliOptions()
      .then((res) => {
        if (!active) return;
        setAccountDosenWali(res.data);
        setDosenWaliReady(true);
        setDosenWaliLoadError(null);
      })
      .catch((err) => {
        if (active) setDosenWaliLoadError(`Daftar dosen wali belum dapat dimuat: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, isKaprodi]);

  const dosenWaliOptions = useMemo(() => {
    if (isAuthenticated) return accountDosenWali;
    // Mode demo: dosen wali yang tercatat pada data contoh.
    const byId = new Map<string, { id: string; nama: string }>();
    rawClassReports.forEach((r) => {
      if (r.dosen_wali_id && !byId.has(r.dosen_wali_id)) {
        byId.set(r.dosen_wali_id, { id: r.dosen_wali_id, nama: r.dosen_wali_nama || r.dosen_wali_id });
      }
    });
    return Array.from(byId.values()).sort((a, b) => a.nama.localeCompare(b.nama));
  }, [accountDosenWali, isAuthenticated, rawClassReports]);
  const [selectedReport, setSelectedReport] = useState<ClassPerwalianReport | null>(null);
  const [selectedSession, setSelectedSession] = useState<DosenWaliSessionReport | null>(null);

  // Modal forms
  const [showCreateClassModal, setShowCreateClassModal] = useState(false);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [showCreateSessionModal, setShowCreateSessionModal] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [reminderToast, setReminderToast] = useState<string | null>(null);

  const [sendingReminder, setSendingReminder] = useState<string | null>(null);

  // Form state for Ketua Kelas
  const [formKelas, setFormKelas] = useState('');
  // Angkatan selalu mengikuti kode kelas (SI-ANGKATAN-ROMBEL), tidak diisi terpisah.
  const formAngkatan = formKelas.trim().toUpperCase().match(/^SI-(\d{4})-/)?.[1] ?? '';
  const [formKondisiUmum, setFormKondisiUmum] = useState('');
  const [formKendalaAkademik, setFormKendalaAkademik] = useState('');
  const [formKendalaNonAkademik, setFormKendalaNonAkademik] = useState('');
  const [formAspirasi, setFormAspirasi] = useState('');

  // Dynamic attention students list in form
  const [attentionList, setAttentionList] = useState<AttentionStudent[]>([
    {
      nim: '',
      nama: '',
      isu: '',
      persentase_kehadiran: 70,
      catatan: '',
    },
  ]);

  const addAttentionRow = () => {
    setAttentionList([
      ...attentionList,
      { nim: '', nama: '', isu: '', persentase_kehadiran: 75, catatan: '' },
    ]);
  };

  const removeAttentionRow = (index: number) => {
    setAttentionList(attentionList.filter((_, idx) => idx !== index));
  };

  const updateAttentionRow = (index: number, field: keyof AttentionStudent, value: string | number) => {
    const updated = [...attentionList];
    updated[index] = { ...updated[index], [field]: value };
    setAttentionList(updated);
  };

  // Form state for Dosen Wali Session
  // Sesi hanya untuk kelas binaan Dosen Wali ini. Daftarnya diambil dari server
  // dengan aturan yang sama seperti saat sesi disimpan (laporan terbaru tiap
  // kelas, termasuk yang masih draf), jadi pilihan di form selalu bisa disimpan.
  const [kelasBinaan, setKelasBinaan] = useState<string[] | null>(null); // null = belum termuat
  const [kelasBinaanError, setKelasBinaanError] = useState<string | null>(null);
  const [kelasBinaanVersi, setKelasBinaanVersi] = useState(0); // dinaikkan untuk memuat ulang
  const [formSessKelas, setFormSessKelas] = useState('');
  useEffect(() => {
    if (!isDosenWali) return;
    let active = true;
    perwalianService
      .getKelasBinaan(demoActor)
      .then((res) => {
        if (!active) return;
        setKelasBinaan(res.data);
        setKelasBinaanError(null);
        setFormSessKelas((cur) => (res.data.includes(cur) ? cur : res.data[0] ?? ''));
      })
      .catch((err) => {
        if (active) setKelasBinaanError(`Gagal memuat kelas binaan: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, isDosenWali, demoActor, kelasBinaanVersi]);
  const [sessionFormError, setSessionFormError] = useState<string | null>(null);
  const [formSessType, setFormSessType] = useState<PerwalianSessionType>('AWAL_SEMESTER');
  const [formSessTanggal, setFormSessTanggal] = useState('');
  const [formSessTotalMhs, setFormSessTotalMhs] = useState('');
  const [formSessHadirMhs, setFormSessHadirMhs] = useState('');
  const [formSessTopik, setFormSessTopik] = useState('');
  const [formSessRekomendasi, setFormSessRekomendasi] = useState('');
  const [formSessTindakLanjut, setFormSessTindakLanjut] = useState('');

  // Dynamic special student notes in Dosen Wali Session
  const [sessionStudentNotes, setSessionStudentNotes] = useState<DosenWaliStudentNote[]>([
    { nim: '', nama: '', catatan: '', status_akademik: 'Perlu Monitoring', hadir: true },
  ]);

  const addSessionStudentRow = () => {
    setSessionStudentNotes([
      ...sessionStudentNotes,
      { nim: '', nama: '', catatan: '', status_akademik: 'Perlu Monitoring', hadir: true },
    ]);
  };

  const removeSessionStudentRow = (index: number) => {
    setSessionStudentNotes(sessionStudentNotes.filter((_, idx) => idx !== index));
  };

  const updateSessionStudentRow = (index: number, field: keyof DosenWaliStudentNote, value: any) => {
    const updated = [...sessionStudentNotes];
    updated[index] = { ...updated[index], [field]: value };
    setSessionStudentNotes(updated);
  };

  // Filtered class reports
  const filteredClassReports = classReports.filter((r) => {
    const matchAngkatan = selectedAngkatan === 'ALL' || r.angkatan.toString() === selectedAngkatan;
    const matchStatus = selectedStatus === 'ALL' || r.status === selectedStatus;
    return matchAngkatan && matchStatus;
  });

  const handleOpenNewClassReport = () => {
    setEditingReportId(null);
    setClassFormError(null);
    setFormKelas(ownKelas || '');
    setFormKondisiUmum('');
    setFormKendalaAkademik('');
    setFormKendalaNonAkademik('');
    setFormAspirasi('');
    setAttentionList([{ nim: '', nama: '', isu: '', persentase_kehadiran: 70, catatan: '' }]);
    setShowCreateClassModal(true);
  };

  const handleOpenEditClassReport = (report: ClassPerwalianReport) => {
    if (report.status === 'TERVERIFIKASI') return;
    setEditingReportId(report.id);
    setClassFormError(null);
    setFormKelas(report.kelas);
    setFormKondisiUmum(report.kondisi_umum);
    setFormKendalaAkademik(report.kendala_akademik);
    setFormKendalaNonAkademik(report.kendala_non_akademik);
    setFormAspirasi(report.aspirasi_mahasiswa);
    setAttentionList(
      report.mahasiswa_perhatian.length > 0
        ? report.mahasiswa_perhatian
        : [{ nim: '', nama: '', isu: '', persentase_kehadiran: 70, catatan: '' }]
    );
    setShowCreateClassModal(true);
  };

  // Handle submit Ketua Kelas
  const handleSaveClassReport = async (statusToSave: PerwalianStatus) => {
    if (!isKetuaKelas || !period) return;
    if (statusToSave === 'TERKIRIM' && !formKondisiUmum.trim()) {
      setClassFormError('Isi kondisi umum kelas sebelum mengirim laporan ke Dosen Wali.');
      return;
    }
    const kelas = formKelas.trim().toUpperCase();
    if (!KELAS_PATTERN.test(kelas)) {
      setClassFormError('Format kelas belum sesuai. Gunakan pola SI-ANGKATAN-ROMBEL, contoh: SI-2024-A (khusus Prodi Sistem Informasi).');
      return;
    }
    const angkatan = parseInt(kelas.split('-')[1], 10);
    setClassFormError(null);
    const validAttentionStudents = attentionList.filter((s) => s.nim.trim() !== '');
    const payload = {
      kelas,
      angkatan,
      kondisi_umum: formKondisiUmum.trim(),
      kendala_akademik: formKendalaAkademik || 'Tidak ada kendala akademik mayor.',
      kendala_non_akademik: formKendalaNonAkademik || 'Tidak ada kendala sarana prasarana.',
      aspirasi_mahasiswa: formAspirasi.trim(),
      mahasiswa_perhatian: validAttentionStudents,
      status: statusToSave,
    };

    try {
      if (editingReportId) {
        const { data: updated } = await perwalianService.updateClassReport(editingReportId, payload, demoActor);
        setClassReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      } else {
        // Saat login, NIM ketua kelas & dosen wali diisi server dari profil akun / riwayat kelas.
        const { data: saved } = await perwalianService.createClassReport({
          ...payload,
          semester: period.semester,
          tahun_akademik: period.tahun_akademik,
          ketua_kelas_nim: isAuthenticated ? undefined : DEMO_STUDENT.nim,
          ketua_kelas_nama: user?.nama_lengkap || DEMO_STUDENT.nama,
        }, demoActor);
        setClassReports((prev) => [saved, ...prev]);
      }

      setShowCreateClassModal(false);
      setEditingReportId(null);

      // Reset Form
      setFormKondisiUmum('');
      setFormKendalaAkademik('');
      setFormKendalaNonAkademik('');
      setFormAspirasi('');
      setAttentionList([{ nim: '', nama: '', isu: '', persentase_kehadiran: 70, catatan: '' }]);

      const message = statusToSave === 'TERKIRIM'
        ? `Laporan perwalian kelas ${kelas} berhasil dikirimkan ke Dosen Wali untuk verifikasi.`
        : `Draf laporan perwalian kelas ${kelas} berhasil disimpan.`;
      setReminderToast(message);
      setTimeout(() => setReminderToast(null), 6000);
    } catch (err) {
      setClassFormError(`Gagal menyimpan laporan: ${getErrorMessage(err)}`);
    }
  };

  // Handle submit Dosen Wali Session
  const handleSaveSession = async () => {
    if (!isDosenWali || !period) return;
    const sessKelas = formSessKelas.trim().toUpperCase();
    if (!kelasBinaan) {
      setSessionFormError('Daftar kelas binaan belum termuat. Tutup lalu buka kembali formulir ini.');
      return;
    }
    if (!KELAS_PATTERN.test(sessKelas) || !kelasBinaan.includes(sessKelas)) {
      setSessionFormError(
        kelasBinaan.length === 0
          ? 'Belum ada kelas yang ditugaskan kepada Anda. Sesi bimbingan dapat dicatat setelah Kaprodi menetapkan Anda sebagai Dosen Wali kelas.'
          : 'Pilih kelas binaan Anda dari daftar.'
      );
      return;
    }
    const totalMhs = parseInt(formSessTotalMhs, 10);
    const hadirMhs = parseInt(formSessHadirMhs, 10);
    if (!formSessTanggal) {
      setSessionFormError('Isi tanggal pelaksanaan sesi bimbingan.');
      return;
    }
    if (!(totalMhs > 0) || Number.isNaN(hadirMhs) || hadirMhs < 0 || hadirMhs > totalMhs) {
      setSessionFormError('Isi total mahasiswa dan jumlah hadir dengan benar (jumlah hadir tidak melebihi total).');
      return;
    }
    if (!formSessTopik.trim()) {
      setSessionFormError('Topik bahasan sesi bimbingan wajib diisi.');
      return;
    }
    setSessionFormError(null);
    const validNotes = sessionStudentNotes.filter((s) => s.nim.trim() !== '');

    try {
      const { data: saved } = await perwalianService.createAdvisorSession({
        dosen_wali_nama: user?.nama_lengkap || 'Dr. Eng. Hendra Wijaya, M.Sc.',
        kelas: sessKelas,
        angkatan: parseInt(sessKelas.split('-')[1]),
        semester: period.semester,
        tahun_akademik: period.tahun_akademik,
        sesi: formSessType,
        tanggal_sesi: formSessTanggal,
        total_mahasiswa: totalMhs,
        hadir_mahasiswa: hadirMhs,
        topik_bahasan: formSessTopik.trim(),
        catatan_per_mahasiswa: validNotes,
        rekomendasi: formSessRekomendasi.trim(),
        rencana_tindak_lanjut: formSessTindakLanjut.trim(),
        status: 'SELESAI',
      }, demoActor);

      setDosenSessions((prev) => [saved, ...prev]);
      setShowCreateSessionModal(false);
      setFormSessTopik('');
      setFormSessRekomendasi('');
      setFormSessTindakLanjut('');
      setSessionStudentNotes([{ nim: '', nama: '', catatan: '', status_akademik: 'Perlu Monitoring', hadir: true }]);

      setReminderToast(`Notulen sesi perwalian ${formSessType.replace('_', ' ')} kelas ${sessKelas} berhasil disimpan.`);
      setTimeout(() => setReminderToast(null), 6000);
    } catch (err) {
      setSessionFormError(`Gagal menyimpan notulen: ${getErrorMessage(err)}`);
    }
  };

  // Keputusan Dosen Wali: verifikasi, atau kembalikan ke Ketua Kelas untuk revisi.
  const handleVerify = async (keputusan: 'TERVERIFIKASI' | 'REVISI') => {
    if (!selectedReport) return;
    setVerifyError(null);
    if (keputusan === 'REVISI' && !verifyNotes.trim()) {
      setVerifyError('Tuliskan catatan revisi agar Ketua Kelas tahu bagian yang perlu diperbaiki.');
      return;
    }
    try {
      const { data: updated } = await perwalianService.verifyClassReport(
        selectedReport.id,
        verifyNotes.trim() || 'Laporan telah ditinjau dan disetujui Dosen Wali. Rekomendasi diteruskan ke program studi.',
        keputusan,
        demoActor
      );

      setClassReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setShowVerifyModal(false);
      setVerifyNotes('');
      setReminderToast(
        keputusan === 'REVISI'
          ? `Laporan perwalian kelas ${selectedReport.kelas} dikembalikan ke Ketua Kelas untuk diperbaiki.`
          : `Laporan perwalian kelas ${selectedReport.kelas} telah diverifikasi dan disetujui secara resmi.`
      );
      setTimeout(() => setReminderToast(null), 6000);
    } catch (err) {
      setVerifyError(`Keputusan gagal disimpan: ${getErrorMessage(err)}`);
    }
  };

  // Penetapan Dosen Wali oleh Kaprodi
  const handleAssignDosenWali = async () => {
    if (!assigningReport || !isKaprodi) return;
    const chosen = dosenWaliOptions.find((d) => d.id === selectedAdvisorKey);
    if (!chosen) {
      setAssignError('Pilih Dosen Wali yang akan ditugaskan.');
      return;
    }
    setAssignError(null);
    try {
      const { data: updated } = await perwalianService.assignDosenWali(
        assigningReport.id,
        chosen.id,
        chosen.nama,
        demoActor
      );
      setClassReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setAssigningReport(null);
      setSelectedAdvisorKey('');
      setReminderToast(`Dosen Wali untuk kelas ${updated.kelas} ditetapkan kepada ${chosen.nama}.`);
      setTimeout(() => setReminderToast(null), 6000);
    } catch (err) {
      setAssignError(`Gagal menetapkan dosen wali: ${getErrorMessage(err)}`);
    }
  };

  // Ekspor laporan kelas bimbingan (Dosen Wali) tanpa rekap isu lintas prodi
  const handleExportScoped = (format: 'PDF' | 'WORD') => {
    if (format === 'PDF') {
      printAsPdf();
      return;
    }
    const labelPeriode = period?.label ?? 'Semua Periode';
    const verified = classReports.filter((r) => r.status === 'TERVERIFIKASI');
    const rows = [
      ...verified.map((r) => [
        'Laporan Ketua Kelas',
        r.kelas,
        r.angkatan,
        `${r.semester} ${r.tahun_akademik}`,
        r.dosen_wali_nama || '-',
        getStatusLabel(r.status),
        r.kondisi_umum,
        `Akademik: ${r.kendala_akademik} | Non-Akademik: ${r.kendala_non_akademik} | Aspirasi: ${r.aspirasi_mahasiswa}`,
      ]),
      ...dosenSessions.map((s) => [
        `Sesi ${s.sesi.replace('_', ' ')}`,
        s.kelas,
        s.angkatan,
        `${s.semester} ${s.tahun_akademik}`,
        s.dosen_wali_nama || '-',
        getStatusLabel(s.status),
        `${s.tanggal_sesi} (${s.hadir_mahasiswa}/${s.total_mahasiswa} hadir) - ${s.topik_bahasan}`,
        `Rekomendasi: ${s.rekomendasi} | Tindak Lanjut: ${s.rencana_tindak_lanjut}`,
      ]),
    ];
    downloadWordTable(
      `laporan-perwalian-bimbingan.doc`,
      `Laporan Perwalian Kelas Bimbingan — ${labelPeriode}`,
      ['Bagian', 'Kelas', 'Angkatan', 'Semester', 'Dosen Wali', 'Status', 'Ringkasan', 'Catatan & Tindak Lanjut'],
      rows
    );
    setReminderToast(`Dokumen Word berisi ${verified.length} laporan terverifikasi dan ${dosenSessions.length} sesi bimbingan berhasil diunduh.`);
    setTimeout(() => setReminderToast(null), 5000);
  };
  // Pengingat disimpan di server dan muncul di beranda/notifikasi penerimanya:
  // Dosen Wali bila laporan menunggu verifikasi, selain itu Ketua Kelas.
  const reminderRecipient = (r: ClassPerwalianReport) =>
    r.status === 'TERKIRIM' ? `Dosen Wali (${r.dosen_wali_nama || 'belum ditetapkan'})` : `Ketua Kelas (${r.ketua_kelas_nama})`;
  const reminderHistory = periodReports
    .filter((r) => r.pengingat_terakhir_at)
    .sort((a, b) => (b.pengingat_terakhir_at || '').localeCompare(a.pengingat_terakhir_at || ''));

  const showToast = (message: string) => {
    setReminderToast(message);
    setTimeout(() => setReminderToast(null), 6000);
  };

  const handleSendReminder = async (report: ClassPerwalianReport) => {
    setSendingReminder(report.id);
    try {
      const { data: updated } = await perwalianService.sendReminder(report.id, demoActor);
      setClassReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      showToast(`Pengingat untuk kelas ${updated.kelas} terkirim ke ${reminderRecipient(updated)}.`);
    } catch (err) {
      showToast(`Pengingat kelas ${report.kelas} gagal dikirim: ${getErrorMessage(err)}`);
    } finally {
      setSendingReminder(null);
    }
  };

  const handleSendBroadcastReminder = async () => {
    const targets = periodReports.filter((r) => r.status !== 'TERVERIFIKASI');
    if (targets.length === 0) {
      showToast('Semua laporan kelas periode ini sudah terverifikasi.');
      return;
    }
    setSendingReminder('ALL');
    const results = await Promise.allSettled(targets.map((r) => perwalianService.sendReminder(r.id, demoActor)));
    const sent = results.flatMap((res) => (res.status === 'fulfilled' ? [res.value.data] : []));
    setClassReports((prev) => prev.map((r) => sent.find((u) => u.id === r.id) || r));
    setSendingReminder(null);
    const failed = targets.length - sent.length;
    showToast(
      failed === 0
        ? `Pengingat terkirim ke ${sent.length} kelas yang belum menyelesaikan pelaporan.`
        : `Pengingat terkirim ke ${sent.length} kelas; ${failed} kelas gagal. Coba kirim ulang dari tabel di bawah.`
    );
  };

  // Columns for Class Reports
  // Dosen Wali tercatat yang perannya sudah dicabut: laporannya belum bisa diverifikasi.
  const waliLacksRole = (row: ClassPerwalianReport) =>
    isKaprodi &&
    isAuthenticated &&
    dosenWaliReady &&
    row.status !== 'TERVERIFIKASI' &&
    Boolean(row.dosen_wali_id) &&
    !accountDosenWali.some((d) => d.id === row.dosen_wali_id);

  const classReportColumns = [
    {
      key: 'kelas',
      header: 'Kelas & Angkatan',
      render: (row: ClassPerwalianReport) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-sm">{row.kelas}</span>
          <p className="text-xs text-slate-500">Angkatan {row.angkatan} • {row.tahun_akademik} {row.semester}</p>
        </div>
      ),
    },
    {
      key: 'ketua',
      header: 'Ketua Kelas',
      render: (row: ClassPerwalianReport) => (
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-slate-800">{row.ketua_kelas_nama}</p>
          <p className="text-xs text-slate-500 font-mono">NIM: {row.ketua_kelas_nim}</p>
        </div>
      ),
    },
    {
      key: 'dosen_wali',
      header: 'Dosen Wali Pembina',
      render: (row: ClassPerwalianReport) => (
        row.dosen_wali_id ? (
          <div className="flex flex-col items-start gap-1">
            <span className="text-sm font-medium text-slate-700">{row.dosen_wali_nama || row.dosen_wali_id}</span>
            {waliLacksRole(row) && <DosenBelumBerperanBadge peran="Dosen Wali" />}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-1">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
              <AlertCircle className="h-3 w-3" />
              Belum ada Dosen Wali
            </span>
          </div>
        )
      ),
    },
    {
      key: 'perhatian',
      header: 'Mahasiswa Perlu Perhatian',
      render: (row: ClassPerwalianReport) => (
        row.mahasiswa_perhatian.length > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
            <AlertTriangle className="h-3 w-3" />
            {row.mahasiswa_perhatian.length} Mahasiswa
          </span>
        ) : (
          <span className="text-xs text-slate-400">Nihil</span>
        )
      ),
    },
    {
      key: 'status',
      header: 'Status Laporan',
      render: (row: ClassPerwalianReport) => <StatusBadge status={row.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (row: ClassPerwalianReport) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => setSelectedReport(row)}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold flex items-center gap-1 transition-colors"
            title="Lihat Detail Laporan"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Detail</span>
          </button>
          {(row.status === 'DRAF' || row.status === 'BELUM' || row.status === 'REVISI') && isKetuaKelas && (
            <button
              onClick={() => handleOpenEditClassReport(row)}
              className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-sm font-semibold flex items-center gap-1 transition-colors"
              title={row.status === 'REVISI' ? 'Perbaiki sesuai catatan Dosen Wali lalu kirim ulang' : 'Lanjutkan atau Kirim Laporan'}
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{row.status === 'REVISI' ? 'Perbaiki & Kirim' : 'Edit / Kirim'}</span>
            </button>
          )}
          {row.status === 'TERKIRIM' && isDosenWali && (
            <button
              onClick={() => {
                setSelectedReport(row);
                setVerifyError(null);
                setShowVerifyModal(true);
              }}
              className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-sm font-semibold flex items-center gap-1 shadow-xs transition-colors"
              title="Tinjau Laporan"
            >
              <FileCheck className="h-3.5 w-3.5" />
              <span>Tinjau</span>
            </button>
          )}
          {/* Laporan terverifikasi dikunci: Dosen Wali-nya tercatat sebagai pemverifikasi. */}
          {isKaprodi && row.status !== 'TERVERIFIKASI' && (
            <button
              onClick={() => {
                setAssigningReport(row);
                setSelectedAdvisorKey(row.dosen_wali_id || '');
                setAssignError(null);
              }}
              className={`p-1.5 rounded-lg border text-sm font-semibold flex items-center gap-1 transition-colors ${
                row.dosen_wali_id
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
              title={row.dosen_wali_id ? 'Ubah Dosen Wali kelas' : 'Tetapkan Dosen Wali'}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>{row.dosen_wali_id ? 'Ubah Wali' : 'Tetapkan Wali'}</span>
            </button>
          )}
          {row.status === 'TERVERIFIKASI' && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg">
              <Lock className="h-3 w-3" />
              Terkunci
            </span>
          )}
        </div>
      ),
    },
  ];

  // Columns for Dosen Wali Sessions
  const sessionColumns = [
    {
      key: 'sesi',
      header: 'Sesi & Kelas',
      render: (row: DosenWaliSessionReport) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-sm">
            {row.sesi.replace('_', ' ')}
          </span>
          <p className="text-xs text-slate-500">Kelas: <strong className="text-slate-700">{row.kelas}</strong> ({row.tahun_akademik})</p>
        </div>
      ),
    },
    {
      key: 'dosen',
      header: 'Dosen Wali',
      render: (row: DosenWaliSessionReport) => (
        <span className="text-sm font-medium text-slate-700">{row.dosen_wali_nama || <span className="text-slate-400">Belum ditetapkan</span>}</span>
      ),
    },
    {
      key: 'tanggal',
      header: 'Tanggal Sesi',
      render: (row: DosenWaliSessionReport) => (
        <span className="text-sm text-slate-700 font-medium">{formatDate(row.tanggal_sesi)}</span>
      ),
    },
    {
      key: 'kehadiran',
      header: 'Presensi Mahasiswa',
      render: (row: DosenWaliSessionReport) => {
        const rate = row.total_mahasiswa > 0 ? Math.round((row.hadir_mahasiswa / row.total_mahasiswa) * 100) : 0;
        return (
          <div className="space-y-0.5">
            <span className="text-sm font-bold text-emerald-700">
              {row.hadir_mahasiswa} / {row.total_mahasiswa} Hadir
            </span>
            <p className="text-xs text-slate-500">
              ({rate}% Tingkat Kehadiran)
            </p>
          </div>
        );
      },
    },
    {
      key: 'topik',
      header: 'Topik Bahasan & Rekomendasi',
      render: (row: DosenWaliSessionReport) => (
        <div className="space-y-0.5 max-w-sm">
          <p className="text-sm font-semibold text-slate-800 line-clamp-1">{row.topik_bahasan}</p>
          <p className="text-xs text-slate-500 line-clamp-1">{row.rekomendasi}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row: DosenWaliSessionReport) => <StatusBadge status={row.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (row: DosenWaliSessionReport) => (
        <button
          onClick={() => setSelectedSession(row)}
          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold flex items-center gap-1 transition-colors"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Lihat Notulen</span>
        </button>
      ),
    },
  ];

  if (!canAccessPage) {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-2xl mx-auto my-12 space-y-4">
        <Lock className="h-12 w-12 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">Akses Dibatasi — Khusus Peran Perwalian</h3>
        <p className="text-sm text-rose-700 leading-relaxed">
          Halaman <strong>Laporan Perwalian</strong> hanya dapat diakses oleh <strong>Ketua Kelas</strong>,{' '}
          <strong>Dosen Wali</strong>, dan <strong>Kaprodi</strong>. Peran Anda saat ini tidak memiliki kewenangan pada layanan ini.
        </p>
        <div className="pt-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Dashboard Utama
          </Link>
        </div>
      </div>
    );
  }

  const effectiveTab =
    !canViewSessions && activeTab !== 'KELAS' ? 'KELAS' : activeTab;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Perwalian Mahasiswa"
        description="Pusat pengelolaan dan pelaporan perwalian mahasiswa: pencatatan kondisi kelas oleh Ketua Kelas, verifikasi dan notulen sesi bimbingan oleh Dosen Wali, serta pemantauan kepatuhan tenggat pelaporan prodi."
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            {canViewRecap && (
              <Link
                href="/dashboard/perwalian/rekap"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
              >
                <PieChart className="h-4 w-4 text-blue-600" />
                <span>Rekap & Analisis Isu</span>
              </Link>
            )}
            {isDosenWali && (
              <>
                <button
                  onClick={() => handleExportScoped('PDF')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 shadow-xs transition-colors"
                >
                  <Printer className="h-4 w-4 text-rose-600" />
                  <span>Ekspor PDF Bimbingan</span>
                </button>
                <button
                  onClick={() => handleExportScoped('WORD')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 shadow-xs transition-colors"
                >
                  <FileDown className="h-4 w-4 text-blue-600" />
                  <span>Ekspor Word Bimbingan</span>
                </button>
              </>
            )}
            {isKetuaKelas && !currentPeriodReport && (
              <button
                onClick={handleOpenNewClassReport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Isi Laporan Ketua Kelas</span>
              </button>
            )}
            {isKetuaKelas && currentPeriodReport && canContinueCurrent && (
              <button
                onClick={() => handleOpenEditClassReport(currentPeriodReport)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
              >
                {currentPeriodReport.status === 'REVISI' ? <RotateCcw className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                <span>{currentPeriodReport.status === 'REVISI' ? 'Perbaiki Laporan Semester Ini' : 'Lanjutkan Draf Laporan'}</span>
              </button>
            )}
            {isKetuaKelas && currentPeriodReport && !canContinueCurrent && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                {currentPeriodReport.status === 'TERKIRIM'
                  ? 'Laporan semester ini sedang ditinjau Dosen Wali'
                  : 'Laporan semester ini sudah terverifikasi'}
              </span>
            )}
            {isDosenWali && (
              <button
                onClick={() => {
                  setSessionFormError(null);
                  if (today && !formSessTanggal) setFormSessTanggal(toISODate(today));
                  // Muat ulang supaya penugasan terbaru dari Kaprodi langsung terlihat.
                  setKelasBinaanVersi((v) => v + 1);
                  setShowCreateSessionModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 shadow-xs transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Catat Sesi Bimbingan</span>
              </button>
            )}
          </div>
        }
      />

      {/* Reminder Toast */}
      <InlineAlert message={loadError} onDismiss={() => setLoadError(null)} />

      {/* Pengingat otomatis untuk Ketua Kelas selama laporan semester ini belum dikirim */}
      {isKetuaKelas && period && !loading && !loadError && !currentPeriodReport && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-sm">
            <p className="font-semibold">Laporan perwalian {period.label} belum diisi.</p>
            <p className="mt-0.5 text-amber-800">Isi kondisi kelas lalu kirim ke Dosen Wali agar kelas Anda tercatat di rekap prodi.</p>
          </div>
        </div>
      )}
      {isKetuaKelas && currentPeriodReport && (currentPeriodReport.status === 'DRAF' || currentPeriodReport.status === 'REVISI') && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <RotateCcw className="h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-sm">
            <p className="font-semibold">
              {currentPeriodReport.status === 'REVISI'
                ? 'Laporan dikembalikan Dosen Wali untuk diperbaiki.'
                : 'Laporan semester ini masih berupa draf dan belum dikirim ke Dosen Wali.'}
            </p>
            {currentPeriodReport.status === 'REVISI' && currentPeriodReport.catatan_verifikasi_dosen && (
              <p className="mt-0.5 text-amber-800">Catatan Dosen Wali: {currentPeriodReport.catatan_verifikasi_dosen}</p>
            )}
          </div>
        </div>
      )}

      {reminderToast && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-sm flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle className="h-4 w-4 text-blue-600 flex-shrink-0" />
            <span className="font-medium">{reminderToast}</span>
          </div>
          <button onClick={() => setReminderToast(null)} className="text-blue-500 hover:text-blue-800 font-bold ml-2 text-base leading-none">×</button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Total Laporan Kelas"
          value={periodReports.length.toString()}
          description={period?.label ?? 'Semester berjalan'}
          icon="Users"
        />
        <StatCard
          title="Terverifikasi Dosen"
          value={periodReports.filter((r) => r.status === 'TERVERIFIKASI').length.toString()}
          description="Telah ditinjau resmi dosen wali"
          icon="CheckCircle2"
        />
        <StatCard
          title="Menunggu Tinjauan"
          value={periodReports.filter((r) => r.status === 'TERKIRIM').length.toString()}
          description="Menunggu persetujuan dosen wali"
          icon="Clock"
        />
        <StatCard
          title="Sesi Bimbingan Selesai"
          value={periodSessions.filter((s) => s.status === 'SELESAI').length.toString()}
          description="Notulen tercatat semester ini"
          icon="BookOpen"
        />
      </div>

      {/* Tab Selector */}
      <div className="border-b border-slate-200">
        <div className="flex gap-6">
          <button
            onClick={() => setActiveTab('KELAS')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              effectiveTab === 'KELAS'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Laporan Ketua Kelas</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
              {classReports.length}
            </span>
          </button>
          {canViewSessions && (
            <button
              onClick={() => setActiveTab('SESI_DOSEN')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
                effectiveTab === 'SESI_DOSEN'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Sesi Bimbingan Dosen Wali</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {dosenSessions.length}
              </span>
            </button>
          )}
          {canManageMonitoring && (
            <button
              onClick={() => setActiveTab('STATUS_MONITORING')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
                effectiveTab === 'STATUS_MONITORING'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Monitoring Kepatuhan & Tenggat</span>
              {classReports.filter((r) => r.status !== 'TERVERIFIKASI').length > 0 && (
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  {classReports.filter((r) => r.status !== 'TERVERIFIKASI').length} Belum Lengkap
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: Laporan Ketua Kelas */}
      {effectiveTab === 'KELAS' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-slate-500 flex items-center gap-1">
                <Filter className="h-3.5 w-3.5" />
                Filter:
              </span>
              <select
                value={selectedAngkatan}
                onChange={(e) => setSelectedAngkatan(e.target.value)}
                className="rounded-lg border border-slate-300 p-1.5 text-sm text-slate-700 bg-white"
              >
                <option value="ALL">Semua Angkatan</option>
                <option value="2022">Angkatan 2022</option>
                <option value="2023">Angkatan 2023</option>
                <option value="2024">Angkatan 2024</option>
              </select>

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="rounded-lg border border-slate-300 p-1.5 text-sm text-slate-700 bg-white"
              >
                <option value="ALL">Semua Status</option>
                <option value="TERVERIFIKASI">Terverifikasi</option>
                <option value="TERKIRIM">Menunggu Verifikasi</option>
                <option value="REVISI">Perlu Revisi</option>
                {!isDosenWali && <option value="DRAF">Draf</option>}
              </select>
            </div>
            <p className="text-sm text-slate-500">
              Menampilkan <strong>{filteredClassReports.length}</strong> laporan kelas
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <DataTable
              data={filteredClassReports}
              columns={classReportColumns}
              searchPlaceholder="Cari kelas, ketua kelas, atau dosen wali..."
              searchKey="kelas"
            />
          </div>
        </div>
      )}

      {/* TAB 2: Sesi Bimbingan Dosen Wali */}
      {effectiveTab === 'SESI_DOSEN' && canViewSessions && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <DataTable
              data={dosenSessions}
              columns={sessionColumns}
              searchPlaceholder="Cari sesi, topik, atau kelas..."
              searchKey="kelas"
            />
          </div>
        </div>
      )}

      {/* TAB 3: Monitoring Kepatuhan & Tenggat */}
      {effectiveTab === 'STATUS_MONITORING' && canManageMonitoring && (
        <div className="space-y-6">
          {/* Compliance Summary Banner */}
          <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50/40 p-6 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700 bg-white border border-blue-200 px-2.5 py-1 rounded-full">
                  Periode {period?.label ?? 'semester berjalan'}
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-2">
                  Tenggat Pelaporan Perwalian Tengah Semester
                </h3>
                <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                  {deadlineISO ? (
                    <>
                      Batas akhir penyampaian laporan Ketua Kelas dan verifikasi Dosen Wali adalah{' '}
                      <strong>{formatDate(deadlineISO)} (Pukul 23:59 WIB)</strong>.{' '}
                      {daysToDeadline === null
                        ? ''
                        : daysToDeadline >= 0
                          ? `Sisa waktu ${daysToDeadline} hari kalender.`
                          : `Tenggat sudah lewat ${Math.abs(daysToDeadline)} hari.`}
                    </>
                  ) : (
                    'Memuat tenggat pelaporan semester berjalan...'
                  )}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleSendBroadcastReminder}
                  disabled={sendingReminder !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-sm font-semibold shadow-xs transition-colors"
                >
                  <Send className="h-4 w-4" />
                  <span>{sendingReminder === 'ALL' ? 'Mengirim pengingat…' : 'Kirim Pengingat ke Semua Kelas Belum Selesai'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Matriks Kepatuhan Table */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Matriks Kepatuhan Pengisian Laporan Perwalian</h3>
                <p className="text-sm text-slate-500 mt-0.5">
                  Monitoring kesiapan laporan per kelas, peran dosen wali, serta status verifikasi akhir.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border border-slate-200 rounded-lg">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-3">Kelas & Angkatan</th>
                    <th className="p-3">Ketua Kelas</th>
                    <th className="p-3">Dosen Wali</th>
                    <th className="p-3">Status Laporan Kelas</th>
                    <th className="p-3">Status Sesi Bimbingan</th>
                    <th className="p-3 text-right">Aksi Notifikasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {periodReports.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-slate-500">
                        Belum ada laporan kelas untuk {period?.label ?? 'semester berjalan'}.
                      </td>
                    </tr>
                  )}
                  {periodReports.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-semibold">
                        {r.kelas} <span className="text-slate-400 font-normal">({r.angkatan})</span>
                      </td>
                      <td className="p-3 font-medium">{r.ketua_kelas_nama}</td>
                      <td className="p-3">{r.dosen_wali_nama || 'Belum ditetapkan'}</td>
                      <td className="p-3">
                        <StatusBadge status={r.status} size="sm" />
                      </td>
                      <td className="p-3">
                        {(() => {
                          const count = periodSessions.filter((s) => s.kelas === r.kelas).length;
                          return count > 0 ? (
                            <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-xs">
                              Terselenggara ({count} Sesi)
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full text-xs">
                              Belum ada sesi
                            </span>
                          );
                        })()}
                      </td>
                      <td className="p-3 text-right">
                        {r.status === 'TERVERIFIKASI' ? (
                          <span className="text-xs text-slate-400">Selesai</span>
                        ) : (
                          <button
                            onClick={() => handleSendReminder(r)}
                            disabled={sendingReminder !== null}
                            title={r.pengingat_terakhir_at ? `Terakhir: ${formatDateTime(r.pengingat_terakhir_at)}` : undefined}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-60 disabled:cursor-not-allowed text-xs font-semibold transition-colors"
                          >
                            <Send className="h-3 w-3" />
                            <span>{sendingReminder === r.id ? 'Mengirim…' : r.jumlah_pengingat ? 'Ingatkan Lagi' : 'Kirim Pengingat'}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Riwayat Notifikasi Pengingat */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600" />
              <span>Riwayat Pengingat</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border border-slate-200 rounded-lg">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Pengingat Terakhir</th>
                    <th className="p-2.5">Kelas Sasaran</th>
                    <th className="p-2.5">Ditujukan ke</th>
                    <th className="p-2.5">Dikirim oleh</th>
                    <th className="p-2.5 text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {reminderHistory.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-4 text-center text-slate-400">Belum ada pengingat yang dikirim pada periode ini.</td>
                    </tr>
                  )}
                  {reminderHistory.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/50">
                      <td className="p-2.5 font-mono text-xs text-slate-500">{formatDateTime(r.pengingat_terakhir_at)}</td>
                      <td className="p-2.5 font-bold text-slate-800">{r.kelas}</td>
                      <td className="p-2.5">{r.status === 'TERVERIFIKASI' ? 'Laporan sudah terverifikasi' : reminderRecipient(r)}</td>
                      <td className="p-2.5 text-slate-600">{r.pengingat_oleh || '-'}</td>
                      <td className="p-2.5 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="h-3 w-3" />
                          {r.jumlah_pengingat || 1}x terkirim
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Formulir Laporan Ketua Kelas */}
      <Modal
        isOpen={showCreateClassModal}
        onClose={() => setShowCreateClassModal(false)}
        title="Formulir Laporan Perwalian Kelas — Ketua Kelas"
      >
        <div className="space-y-5 max-h-[78vh] overflow-y-auto pr-1 text-sm">
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-blue-800 text-sm">
            <p className="font-semibold">Petunjuk Pengisian:</p>
            <p className="mt-0.5">
              Ketua kelas menyampaikan kondisi umum kelas, kendala akademik maupun fasilitas, aspirasi mahasiswa, serta mencatat mahasiswa yang membutuhkan perhatian khusus. Laporan dapat disimpan sebagai draf atau langsung dikirimkan ke Dosen Wali untuk ditinjau dan diverifikasi.
            </p>
          </div>

          <InlineAlert message={classFormError} onDismiss={() => setClassFormError(null)} />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kelas *</label>
              {ownKelas ? (
                <input
                  value={formKelas}
                  readOnly
                  title="Kelas mengikuti akun Ketua Kelas"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm text-slate-700"
                />
              ) : (
                <>
                  <input
                    value={formKelas}
                    onChange={(e) => {
                      setFormKelas(e.target.value.toUpperCase());
                    }}
                    placeholder="Contoh: SI-2024-A"
                    className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Format SI-ANGKATAN-ROMBEL sesuai kelas Anda. Setelah laporan pertama, kelas terkunci ke kelas tersebut.
                  </p>
                </>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Angkatan Mahasiswa *</label>
              <input
                value={formAngkatan}
                readOnly
                placeholder="Otomatis dari kode kelas"
                title="Angkatan mengikuti kode kelas"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm text-slate-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Kondisi Umum & Dinamika Kelas *</label>
            <textarea
              rows={3}
              value={formKondisiUmum}
              onChange={(e) => setFormKondisiUmum(e.target.value)}
              placeholder="Jelaskan suasana kelas, tingkat keaktifan, interaksi antarmahasiswa, dan kehadiran rata-rata..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Kendala Akademik (Perkuliahan, Praktikum, Tugas) *</label>
            <textarea
              rows={2}
              value={formKendalaAkademik}
              onChange={(e) => setFormKendalaAkademik(e.target.value)}
              placeholder="Contoh: Kesulitan pemahaman materi basis data lanjut, jadwal praktikum bertabrakan dengan kuis..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Kendala Fasilitas / Sarana Prasarana Kampus</label>
            <textarea
              rows={2}
              value={formKendalaNonAkademik}
              onChange={(e) => setFormKendalaNonAkademik(e.target.value)}
              placeholder="Contoh: AC laboratorium sering kurang dingin, koneksi WiFi di gedung lantai 3 sering putus..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Aspirasi & Masukan Mahasiswa</label>
            <textarea
              rows={2}
              value={formAspirasi}
              onChange={(e) => setFormAspirasi(e.target.value)}
              placeholder="Contoh: Harapan penambahan kuota akses laboratorium komputer di malam hari menjelang evaluasi akhir..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          {/* Section: Daftar Mahasiswa Perlu Perhatian Khusus */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <span>Daftar Mahasiswa yang Memerlukan Perhatian Khusus</span>
                </h4>
                <p className="text-xs text-slate-500">
                  Cantumkan mahasiswa dengan kehadiran rendah (&lt;75%), kendala kesehatan, atau masalah akademik/personal.
                </p>
              </div>
              <button
                type="button"
                onClick={addAttentionRow}
                className="px-2.5 py-1 text-sm font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 flex items-center gap-1"
              >
                <Plus className="h-3 w-3" />
                <span>Tambah Mahasiswa</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {attentionList.map((item, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Mahasiswa #{idx + 1}</span>
                    {attentionList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeAttentionRow(idx)}
                        className="text-rose-600 hover:text-rose-800 text-xs flex items-center gap-0.5"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="NIM Mahasiswa"
                      value={item.nim}
                      onChange={(e) => updateAttentionRow(idx, 'nim', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-1.5 text-sm bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Nama Mahasiswa"
                      value={item.nama}
                      onChange={(e) => updateAttentionRow(idx, 'nama', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-1.5 text-sm bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <input
                        type="text"
                        placeholder="Isu / Masalah (mis. Kehadiran rendah, sakit berkepanjangan)"
                        value={item.isu}
                        onChange={(e) => updateAttentionRow(idx, 'isu', e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-1.5 text-sm bg-white"
                      />
                    </div>
                    <div>
                      <input
                        type="number"
                        placeholder="% Kehadiran"
                        value={item.persentase_kehadiran}
                        onChange={(e) => updateAttentionRow(idx, 'persentase_kehadiran', parseInt(e.target.value) || 0)}
                        className="w-full rounded-lg border border-slate-300 p-1.5 text-sm bg-white"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              onClick={() => handleSaveClassReport('DRAF')}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
            >
              Simpan sebagai Draf
            </button>
            <button
              onClick={() => handleSaveClassReport('TERKIRIM')}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-xs transition-colors"
            >
              Kirim Resmi ke Dosen Wali
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Formulir Sesi Perwalian Dosen Wali */}
      <Modal
        isOpen={showCreateSessionModal}
        onClose={() => setShowCreateSessionModal(false)}
        title="Formulir Laporan Sesi Perwalian — Dosen Wali"
      >
        <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-sm">
          <p className="text-slate-600 text-sm">
            Dosen Wali mencatat sesi perwalian berkala: tanggal pelaksanaan, presensi mahasiswa, topik pembahasan, catatan bimbingan khusus per mahasiswa, rekomendasi akademik, dan rencana tindak lanjut.
          </p>

          <InlineAlert message={sessionFormError} onDismiss={() => setSessionFormError(null)} />

          <InlineAlert message={kelasBinaanError} />

          {kelasBinaan && kelasBinaan.length === 0 && (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-800">
              Belum ada kelas yang ditugaskan kepada Anda. Sesi bimbingan dapat dicatat setelah Kaprodi menetapkan Anda sebagai Dosen Wali kelas.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kelas Binaan *</label>
              <select
                value={formSessKelas}
                onChange={(e) => setFormSessKelas(e.target.value)}
                disabled={!kelasBinaan || kelasBinaan.length === 0}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white disabled:bg-slate-100 disabled:text-slate-500"
              >
                <option value="">
                  {!kelasBinaan
                    ? 'Memuat kelas binaan...'
                    : kelasBinaan.length === 0
                      ? 'Belum ada kelas binaan'
                      : 'Pilih kelas binaan'}
                </option>
                {(kelasBinaan ?? []).map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Sesi Perwalian *</label>
              <select
                value={formSessType}
                onChange={(e) => setFormSessType(e.target.value as PerwalianSessionType)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              >
                <option value="AWAL_SEMESTER">Awal Semester (Penyusunan & Pengesahan KRS)</option>
                <option value="TENGAH_SEMESTER">Tengah Semester (Evaluasi UTS & Kemajuan Studi)</option>
                <option value="AKHIR_SEMESTER">Akhir Semester (Evaluasi Akhir UAS & Indeks Prestasi)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Sesi *</label>
              <input
                type="date"
                value={formSessTanggal}
                onChange={(e) => setFormSessTanggal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Total Mahasiswa *</label>
              <input
                type="number"
                value={formSessTotalMhs}
                onChange={(e) => setFormSessTotalMhs(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jumlah Hadir *</label>
              <input
                type="number"
                value={formSessHadirMhs}
                onChange={(e) => setFormSessHadirMhs(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Topik yang Dibahas Secara Rinci *</label>
            <textarea
              rows={2}
              value={formSessTopik}
              onChange={(e) => setFormSessTopik(e.target.value)}
              placeholder="Contoh: Evaluasi capaian UTS, pembahasan strategi registrasi mata kuliah prasyarat, sosialisasi program magang industri..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          {/* Section: Catatan Per Mahasiswa */}
          <div className="border-t border-slate-200 pt-3 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-800">Catatan Khusus Bimbingan Mahasiswa</h4>
                <p className="text-xs text-slate-500">Catat perkembangan khusus bagi mahasiswa yang membutuhkan perhatian.</p>
              </div>
              <button
                type="button"
                onClick={addSessionStudentRow}
                className="px-2 py-1 text-sm font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 flex items-center gap-1"
              >
                <Plus className="h-3 w-3" />
                <span>Tambah Catatan Mahasiswa</span>
              </button>
            </div>

            <div className="space-y-2">
              {sessionStudentNotes.map((note, idx) => (
                <div key={idx} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Mahasiswa #{idx + 1}</span>
                    {sessionStudentNotes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSessionStudentRow(idx)}
                        className="text-rose-600 hover:text-rose-800 text-xs"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="NIM"
                      value={note.nim}
                      onChange={(e) => updateSessionStudentRow(idx, 'nim', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-1.5 text-sm bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Nama Mahasiswa"
                      value={note.nama}
                      onChange={(e) => updateSessionStudentRow(idx, 'nama', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-1.5 text-sm bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Catatan perkembangan akademik / personal..."
                    value={note.catatan}
                    onChange={(e) => updateSessionStudentRow(idx, 'catatan', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-1.5 text-sm bg-white"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Rekomendasi Dosen Wali *</label>
            <textarea
              rows={2}
              value={formSessRekomendasi}
              onChange={(e) => setFormSessRekomendasi(e.target.value)}
              placeholder="Contoh: Mahasiswa dengan IPK di bawah 3.00 dibatasi maksimal 20 SKS dan wajib mengikuti bimbingan per dua pekan..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Rencana Tindak Lanjut *</label>
            <textarea
              rows={2}
              value={formSessTindakLanjut}
              onChange={(e) => setFormSessTindakLanjut(e.target.value)}
              placeholder="Contoh: Dosen wali berkoordinasi dengan dosen pengampu terkait monitoring tugas perbaikan..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowCreateSessionModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handleSaveSession}
              disabled={!kelasBinaan || kelasBinaan.length === 0}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs disabled:cursor-not-allowed disabled:opacity-50"
            >
              Simpan Sesi Perwalian
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Detail Laporan Ketua Kelas */}
      {selectedReport && !showVerifyModal && (
        <Modal
          isOpen={!!selectedReport}
          onClose={() => setSelectedReport(null)}
          title={`Detail Laporan Perwalian — Kelas ${selectedReport.kelas}`}
        >
          <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  {selectedReport.kelas} • Angkatan {selectedReport.angkatan}
                </h4>
                <p className="text-slate-500 text-sm">
                  Ketua Kelas: <strong>{selectedReport.ketua_kelas_nama}</strong> ({selectedReport.ketua_kelas_nim})
                </p>
                <p className="text-slate-500 text-sm">
                  Dosen Wali Pembina: <strong>{selectedReport.dosen_wali_nama || 'Belum ditetapkan'}</strong>
                </p>
              </div>
              <StatusBadge status={selectedReport.status} size="md" />
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <span className="font-bold text-slate-700 block mb-1">Kondisi Umum & Suasana Kelas:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedReport.kondisi_umum}
                </p>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1">Kendala Akademik:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedReport.kendala_akademik}
                </p>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1">Kendala Non-Akademik / Sarana Prasarana:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedReport.kendala_non_akademik}
                </p>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1">Aspirasi Mahasiswa:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedReport.aspirasi_mahasiswa}
                </p>
              </div>

              {selectedReport.mahasiswa_perhatian.length > 0 && (
                <div>
                  <span className="font-bold text-amber-800 block mb-1 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    Daftar Mahasiswa yang Memerlukan Perhatian Khusus:
                  </span>
                  <div className="space-y-1.5">
                    {selectedReport.mahasiswa_perhatian.map((m, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 flex items-start justify-between">
                        <div>
                          <p className="font-bold text-slate-800">{m.nama} ({m.nim})</p>
                          <p className="text-amber-800 text-xs mt-0.5">{m.isu}</p>
                          {m.catatan && <p className="text-slate-600 text-xs italic mt-0.5">{m.catatan}</p>}
                        </div>
                        {m.persentase_kehadiran && (
                          <span className="text-xs font-bold text-rose-700 bg-white px-2 py-0.5 rounded border border-rose-200">
                            Kehadiran: {m.persentase_kehadiran}%
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedReport.status === 'REVISI' && selectedReport.catatan_verifikasi_dosen && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                  <span className="font-bold text-amber-900 block text-sm flex items-center gap-1.5">
                    <RotateCcw className="h-4 w-4 text-amber-700" />
                    Perlu Revisi — Catatan Dosen Wali:
                  </span>
                  <p className="text-amber-800 text-sm leading-relaxed">{selectedReport.catatan_verifikasi_dosen}</p>
                </div>
              )}

              {selectedReport.catatan_verifikasi_dosen && selectedReport.status !== 'REVISI' && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                  <span className="font-bold text-emerald-900 block text-sm flex items-center gap-1.5">
                    <FileCheck className="h-4 w-4 text-emerald-700" />
                    Catatan Verifikasi Resmi Dosen Wali:
                  </span>
                  <p className="text-emerald-800 text-sm leading-relaxed">{selectedReport.catatan_verifikasi_dosen}</p>
                  <p className="text-xs text-emerald-600 pt-1">
                    Diverifikasi pada: {selectedReport.diverifikasi_at ? formatDate(selectedReport.diverifikasi_at) : '-'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                onClick={() => setSelectedReport(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL: Verifikasi Dosen Wali */}
      <Modal
        isOpen={showVerifyModal}
        onClose={() => setShowVerifyModal(false)}
        title="Tinjau Laporan Perwalian Kelas — Dosen Wali"
      >
        <div className="space-y-4 text-sm">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-slate-800">
              Meninjau laporan perwalian kelas <strong>{selectedReport?.kelas}</strong> yang diajukan oleh Ketua Kelas <strong>{selectedReport?.ketua_kelas_nama}</strong>.
            </p>
            <p className="text-slate-500 text-xs mt-1">
              Setelah disetujui, laporan masuk ke rekap resmi program studi untuk Kaprodi. Bila masih ada yang kurang, kembalikan ke Ketua Kelas dengan catatan revisi.
            </p>
          </div>

          <InlineAlert message={verifyError} onDismiss={() => setVerifyError(null)} />

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Dosen Wali (wajib bila dikembalikan untuk revisi)</label>
            <textarea
              rows={3}
              value={verifyNotes}
              onChange={(e) => setVerifyNotes(e.target.value)}
              placeholder="Tuliskan arahan, tindak lanjut prodi, atau catatan persetujuan untuk kelas ini..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowVerifyModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={() => handleVerify('REVISI')}
              className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-sm font-semibold hover:bg-amber-100 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Kembalikan untuk Revisi
            </button>
            <button
              onClick={() => handleVerify('TERVERIFIKASI')}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs"
            >
              Setujui & Verifikasi Laporan
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Detail Notulen Sesi Dosen */}
      {selectedSession && (
        <Modal
          isOpen={!!selectedSession}
          onClose={() => setSelectedSession(null)}
          title={`Notulen Sesi Perwalian — ${selectedSession.kelas} (${selectedSession.sesi.replace('_', ' ')})`}
        >
          <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Dosen Wali: {selectedSession.dosen_wali_nama}</h4>
                <p className="text-slate-500 text-sm">Tanggal Pelaksanaan: {formatDate(selectedSession.tanggal_sesi)}</p>
              </div>
              <StatusBadge status={selectedSession.status} size="md" />
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <span className="font-bold text-blue-900 block">Tingkat Presensi Mahasiswa:</span>
                <p className="text-blue-800 text-sm mt-0.5 font-medium">
                  Hadir {selectedSession.hadir_mahasiswa} dari {selectedSession.total_mahasiswa} mahasiswa ({selectedSession.total_mahasiswa > 0 ? Math.round((selectedSession.hadir_mahasiswa / selectedSession.total_mahasiswa) * 100) : 0}%)
                </p>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-0.5">Topik Bahasan Sesi:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedSession.topik_bahasan}
                </p>
              </div>

              {selectedSession.catatan_per_mahasiswa.length > 0 && (
                <div>
                  <span className="font-bold text-slate-700 block mb-1">Catatan Khusus Bimbingan Mahasiswa:</span>
                  <div className="space-y-1.5">
                    {selectedSession.catatan_per_mahasiswa.map((m, idx) => (
                      <div key={idx} className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="flex items-center justify-between">
                          <p className="font-bold text-slate-800">{m.nama} ({m.nim})</p>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded ${m.hadir ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                            {m.hadir ? 'Hadir' : 'Tidak Hadir'}
                          </span>
                        </div>
                        <p className="text-slate-600 text-sm mt-1">{m.catatan}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <span className="font-bold text-slate-700 block mb-0.5">Rekomendasi Dosen Wali:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedSession.rekomendasi}
                </p>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-0.5">Rencana Tindak Lanjut:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedSession.rencana_tindak_lanjut}
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                onClick={() => setSelectedSession(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL: Penetapan Dosen Wali (Khusus Kaprodi) */}
      {assigningReport && isKaprodi && (
        <Modal
          isOpen={!!assigningReport}
          onClose={() => {
            setAssigningReport(null);
            setSelectedAdvisorKey('');
            setAssignError(null);
          }}
          title={`Tetapkan Dosen Wali — Kelas ${assigningReport.kelas}`}
        >
          <div className="space-y-4 text-sm">
            <p className="text-slate-600 text-sm">
              Pilih Dosen Wali yang bertanggung jawab meninjau dan memverifikasi laporan kelas{' '}
              <strong>{assigningReport.kelas}</strong> ({assigningReport.semester} {assigningReport.tahun_akademik}).
              Laporan tanpa Dosen Wali hanya terlihat oleh Kaprodi hingga ditetapkan.
            </p>
            <InlineAlert message={assignError} onDismiss={() => setAssignError(null)} />
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Dosen Wali *</label>
              <select
                value={dosenWaliOptions.some((d) => d.id === selectedAdvisorKey) ? selectedAdvisorKey : ''}
                onChange={(e) => setSelectedAdvisorKey(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              >
                <option value="">— Pilih Dosen Wali —</option>
                {dosenWaliOptions.map((d) => (
                  <option key={d.id} value={d.id}>{d.nama}</option>
                ))}
              </select>
              {isAuthenticated &&
                dosenWaliReady &&
                assigningReport.dosen_wali_id &&
                !dosenWaliOptions.some((d) => d.id === assigningReport.dosen_wali_id) && (
                  <p className="mt-1 text-xs text-amber-700">
                    Dosen Wali saat ini ({assigningReport.dosen_wali_nama || 'tanpa nama'}) belum punya peran Dosen Wali, jadi belum bisa
                    memverifikasi laporan. Pilih Dosen Wali lain, atau berikan perannya lewat Pengaturan Peran.
                  </p>
                )}
              {dosenWaliLoadError && <p className="mt-1 text-xs text-rose-600">{dosenWaliLoadError}</p>}
              {!dosenWaliLoadError && dosenWaliOptions.length === 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  Belum ada akun berperan Dosen Wali. Tetapkan perannya terlebih dahulu di Pengaturan Peran.
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => {
                  setAssigningReport(null);
                  setSelectedAdvisorKey('');
                  setAssignError(null);
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                onClick={handleAssignDosenWali}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-xs"
              >
                Simpan Penetapan
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
