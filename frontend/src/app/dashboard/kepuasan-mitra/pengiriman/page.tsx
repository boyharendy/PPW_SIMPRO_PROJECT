'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Send, MessageSquare, Copy, Check, Edit3, Plus, Bell, XCircle, Search } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import LoadErrorNotice, { errorText, loadOk } from '@/components/ui/LoadErrorNotice';
import { copyToClipboard } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { surveyService } from '@/lib/api';
import type { PartnerSurveyTemplate, PartnerSurveyInvitation, SurveyProgram } from '@/lib/types';
import CreateInvitationModal from './CreateInvitationModal';
import ManualInputModal from './ManualInputModal';
import { surveyProgramOptions } from '@/lib/survey-programs';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const PROGRAM_KEYS = ['ALL', 'KP', 'PSI', 'PDLK'] as const;
const KOORDINATOR_ROLES = new Set(['KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK']);

type EnrichedInv = Awaited<ReturnType<typeof surveyService.getInvitations>>['data'][number];

function PengirimanMitraContent() {
  const { user } = useApp();
  const isKoordinator = KOORDINATOR_ROLES.has(user.activeRole);
  const programOptions = surveyProgramOptions(user.activeRole);
  const searchParams = useSearchParams();
  const initialProgram = (searchParams?.get('program') as SurveyProgram) || 'ALL';

  const [templates, setTemplates] = useState<PartnerSurveyTemplate[]>([]);
  const [invitations, setInvitations] = useState<EnrichedInv[]>([]);
  const [filterProgram, setFilterProgram] = useState<'ALL' | 'KP' | 'PSI' | 'PDLK'>(
    initialProgram === 'KP' || initialProgram === 'PSI' || initialProgram === 'PDLK' ? initialProgram : 'ALL'
  );
  const [linkModalInv, setLinkModalInv] = useState<EnrichedInv | null>(null);
  const [manualModalInv, setManualModalInv] = useState<EnrichedInv | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNoticeState] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyInvId, setBusyInvId] = useState<string | null>(null);
  const setNotice = useCallback((text: string | null, tone: 'ok' | 'error' = 'ok') => {
    setNoticeState(text ? { text, tone } : null);
  }, []);
  const [searchQuery, setSearchQuery] = useState('');

  const reloadAll = useCallback(async () => {
    try {
      const [srvRes, invRes] = await Promise.all([loadOk(surveyService.getSurveys()), loadOk(surveyService.getInvitations())]);
      if (Array.isArray(srvRes.data)) setTemplates(srvRes.data);
      if (Array.isArray(invRes.data)) setInvitations(invRes.data);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err, 'Daftar undangan gagal dimuat ulang.'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([loadOk(surveyService.getSurveys()), loadOk(surveyService.getInvitations())])
      .then(([srvRes, invRes]) => {
        if (!active) return;
        if (Array.isArray(srvRes.data)) setTemplates(srvRes.data);
        if (Array.isArray(invRes.data)) setInvitations(invRes.data);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setTemplates([]);
        setInvitations([]);
        setLoadError(errorText(err, 'Daftar undangan gagal dimuat.'));
      });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const filtered = invitations.filter((i) => {
    const matchProgram = filterProgram === 'ALL' || (i.program || i.placement?.program) === filterProgram;
    if (!matchProgram) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const mitra = (i.nama_mitra || i.placement?.partner?.nama_mitra || '').toLowerCase();
    const mhs = (i.nama_mahasiswa || i.placement?.student?.nama_lengkap || '').toLowerCase();
    const pic = (i.nama_pembimbing || i.placement?.partner?.nama_kontak || '').toLowerCase();
    return mitra.includes(q) || mhs.includes(q) || pic.includes(q) || (i.nim || '').toLowerCase().includes(q);
  });

  const getTemplateForInv = (inv: EnrichedInv) =>
    templates.find((t) => t.id === inv.template_id) || templates[0];

  const getSurveyLink = (inv: EnrichedInv) => {
    const token = inv.token_plain || inv.token_hash || inv.id;
    return typeof window !== 'undefined' ? `${window.location.origin}/mitra/isi/${token}` : `/mitra/isi/${token}`;
  };

  // Jalankan satu aksi undangan; pesan sukses hanya tampil bila server menerimanya.
  const runInvitationAction = async (inv: EnrichedInv, action: () => Promise<unknown>, failure: string) => {
    setBusyInvId(inv.id);
    setNotice(null);
    try {
      await action();
      return true;
    } catch (err) {
      setNotice(errorText(err, failure), 'error');
      return false;
    } finally {
      await reloadAll();
      setBusyInvId(null);
    }
  };

  const handleSendOrResend = async (inv: EnrichedInv) => {
    if (!isKoordinator) return;
    // Tautan yang sudah terkirim atau kedaluwarsa dikirim ulang (masa berlaku diperpanjang).
    const resend = inv.status === 'TERKIRIM' || inv.status === 'KEDALUWARSA';
    const ok = await runInvitationAction(
      inv,
      () => (resend ? surveyService.resendInvitation(inv.id) : surveyService.sendInvitation(inv.id)),
      'Tautan undangan gagal dikirim.'
    );
    if (ok) setLinkModalInv({ ...inv, status: 'TERKIRIM' });
  };

  const handleRemind = async (inv: EnrichedInv) => {
    if (!isKoordinator) return;
    const ok = await runInvitationAction(inv, () => surveyService.remindInvitation(inv.id), 'Pengingat gagal disiapkan.');
    if (ok) {
      setLinkModalInv(inv);
      setNotice(`Bagikan kembali tautan ini kepada ${inv.nama_mitra || inv.placement?.partner?.nama_mitra || 'mitra'} sebagai pengingat; sistem tidak mengirim pesan otomatis.`);
    }
  };

  const handleCancel = async (inv: EnrichedInv) => {
    if (!isKoordinator) return;
    const mitraName = inv.nama_mitra || inv.placement?.partner?.nama_mitra || 'mitra ini';
    if (typeof window !== 'undefined' && !window.confirm(`Batalkan undangan kuesioner untuk ${mitraName}?`)) {
      return;
    }
    const ok = await runInvitationAction(inv, () => surveyService.cancelInvitation(inv.id), 'Undangan gagal dibatalkan.');
    if (ok) setNotice('Undangan survei mitra telah dibatalkan.');
  };

  const handleCopyLink = (inv: EnrichedInv) => {
    copyToClipboard(getSurveyLink(inv));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsApp = (inv: EnrichedInv) => {
    const link = getSurveyLink(inv);
    const pic = inv.nama_pembimbing || inv.placement?.partner?.nama_kontak || 'Bapak/Ibu Pembimbing';
    const mitra = inv.nama_mitra || inv.placement?.partner?.nama_mitra || 'Mitra Perusahaan';
    const mhs = inv.nama_mahasiswa || inv.placement?.student?.nama_lengkap || 'Mahasiswa';
    const prog = inv.program || inv.placement?.program || 'Kerja Praktik';
    const phone = inv.placement?.partner?.telepon_kontak?.replace(/[^0-9]/g, '').replace(/^0/, '62') || '';
    const text = encodeURIComponent(
      `Yth. Bapak/Ibu ${pic} (${mitra}),\n\n` +
      `Sehubungan dengan program ${prog} mahasiswa kami (${mhs}), mohon kesediaan Bapak/Ibu mengisi kuesioner evaluasi kepuasan mitra pada tautan berikut:\n${link}\n\n` +
      `Terima kasih atas kerja samanya.\n— Program Studi Sistem Informasi`
    );
    // Tanpa nomor PIC, WhatsApp meminta pengguna memilih kontak sendiri.
    window.open(`https://wa.me/${phone}?text=${text}`, '_blank');
    // Membagikan lewat WhatsApp sama dengan mengirim tautan, jadi statusnya ikut diperbarui.
    if (inv.status === 'DIBUAT') void runInvitationAction(inv, () => surveyService.sendInvitation(inv.id), 'Status undangan gagal diperbarui.');
  };

  const handleCreatedInvitation = async (newInv: PartnerSurveyInvitation, periode: string) => {
    try {
      await surveyService.createInvitation({
        template_id: newInv.template_id,
        placement_id: newInv.placement_id,
        partner_id: newInv.placement?.partner_id,
        nama_mitra: newInv.placement?.partner?.nama_mitra,
        nama_mahasiswa: newInv.placement?.student?.nama_lengkap,
        nim: newInv.placement?.student?.nomor_induk,
        program: newInv.placement?.program,
        nama_pembimbing: newInv.placement?.partner?.nama_kontak,
        email_tujuan: newInv.placement?.partner?.email_kontak,
        periode,
      });
      await reloadAll();
      setNotice('Undangan dibuat dan belum terkirim. Klik Kirim Tautan untuk membagikannya ke mitra.');
    } catch (err) {
      setNotice(errorText(err, 'Gagal membuat undangan survei mitra.'), 'error');
    }
  };

  const handleSaveManual = async (manualData: {
    namaPenilai: string;
    jabatan: string;
    alasanManual: string;
    scores: Record<string, number>;
    catatan: string;
  }) => {
    if (!manualModalInv) return;
    const inv = manualModalInv;
    const tmpl = getTemplateForInv(inv);
    try {
      await surveyService.submitManualResponse({
        survey_id: tmpl?.id || inv.template_id,
        invitation_id: inv.id,
        partner_id: inv.placement?.partner_id,
        nama_mitra: inv.nama_mitra || inv.placement?.partner?.nama_mitra,
        placement_id: inv.placement_id,
        nama_mahasiswa: inv.nama_mahasiswa || inv.placement?.student?.nama_lengkap,
        program: inv.program || inv.placement?.program,
        nama_pengisi: manualData.namaPenilai.trim(),
        jabatan: manualData.jabatan.trim(),
        alasan_input_manual: manualData.alasanManual.trim(),
        saran_masukan: manualData.catatan.trim() || undefined,
        answers: Object.entries(manualData.scores).map(([aspectId, score]) => ({
          question_id: aspectId,
          aspek: tmpl?.aspek?.find((a) => a.id === aspectId)?.nama_aspek,
          nilai: score,
        })),
      });
    } catch (err) {
      setNotice(err instanceof Error ? `Input manual gagal disimpan: ${err.message}` : 'Input manual gagal disimpan.', 'error');
      return;
    }
    setManualModalInv(null);
    await reloadAll();
    setNotice('Penilaian kepuasan mitra melalui input manual berhasil disimpan.');
  };

  const columns: DataTableColumn<EnrichedInv>[] = [
    {
      key: 'mitra',
      header: 'Mitra & Mahasiswa',
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-900 text-sm">{r.nama_mitra || r.placement?.partner?.nama_mitra || 'Mitra Industri'}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            PIC: {r.nama_pembimbing || r.placement?.partner?.nama_kontak || '-'} • Mhs: {r.nama_mahasiswa || r.placement?.student?.nama_lengkap || '-'}{r.nim ? ` (${r.nim})` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'program',
      header: 'Program',
      render: (r) => (
        <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          {r.program || r.placement?.program || 'KP'}
        </span>
      ),
    },
    {
      key: 'instrumen',
      header: 'Template Instrumen',
      render: (r) => {
        const tmpl = getTemplateForInv(r);
        return (
          <div>
            <div className="text-sm font-medium text-slate-800">{tmpl?.nama || 'Instrumen Survei'}</div>
            <div className="text-xs text-slate-500">{tmpl?.aspek?.length || 0} Aspek • Skala 1–{tmpl?.skala_maks || 5}</div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div>
          <StatusBadge status={r.status} size="sm" />
          {r.jumlah_pengingat > 0 && (
            <div className="text-[11px] text-slate-500 mt-1">Pengingat: {r.jumlah_pengingat}x</div>
          )}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right whitespace-nowrap',
      render: (r) => {
        if (!isKoordinator) {
          return <span className="text-xs text-slate-400">-</span>;
        }
        if (r.status === 'DIISI') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
              <Check size={13} /> Terisi
            </span>
          );
        }
        if (r.status === 'DIBATALKAN') {
          return <span className="text-xs text-slate-400">Dibatalkan</span>;
        }
        const busy = busyInvId === r.id;
        return (
          <div className="flex items-center justify-end gap-1.5 flex-wrap">
            <button type="button" disabled={busy} onClick={() => void handleSendOrResend(r)} className="btn-primary text-xs px-3 py-1.5 disabled:opacity-60">
              <Send size={13} aria-hidden="true" />{' '}
              {r.status === 'TERKIRIM' ? 'Lihat Tautan' : r.status === 'KEDALUWARSA' ? 'Kirim Ulang Tautan' : 'Kirim Tautan'}
            </button>
            <button type="button" onClick={() => setManualModalInv(r)} className="btn-secondary text-xs px-2.5 py-1.5">
              <Edit3 size={13} aria-hidden="true" /> Input Manual
            </button>
            {r.status === 'TERKIRIM' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRemind(r)}
                title="Bagikan Pengingat"
                aria-label="Bagikan Pengingat"
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-blue-600 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <Bell size={14} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => handleWhatsApp(r)}
              title="Bagikan via WhatsApp"
              aria-label="Bagikan via WhatsApp"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <MessageSquare size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCancel(r)}
              title="Batalkan Undangan"
              aria-label="Batalkan Undangan"
              className="w-8 h-8 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <XCircle size={14} aria-hidden="true" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengiriman & Input Mitra"
        description="Distribusi tautan kuesioner unik ke pembimbing mitra industri serta pencatatan evaluasi manual terverifikasi."
        backHref="/dashboard/kepuasan-mitra"
        backLabel="Kembali ke Kepuasan Mitra"
        actions={
          isKoordinator ? (
            <button type="button" onClick={() => setCreateModalOpen(true)} className="btn-primary text-sm">
              <Plus size={16} /> Buat Undangan Baru
            </button>
          ) : undefined
        }
      />

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${notice.tone === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold hover:underline">Tutup</button>
        </div>
      )}

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => void reloadAll()} />}

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {programOptions.length > 1 && (
            <MorphingTabBar
              layoutId="kepuasan-pengiriman-program"
              value={filterProgram}
              onChange={setFilterProgram}
              options={PROGRAM_KEYS.map((prog) => ({ value: prog, label: prog === 'ALL' ? 'Semua Program' : prog }))}
            />
          )}
          <div className="relative w-full sm:w-64 shrink-0">
            <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Cari mitra, mahasiswa, atau PIC"
              placeholder="Cari mitra atau mahasiswa…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field pl-9 py-1.5 text-sm"
            />
          </div>
        </div>

        <MorphingTabContent activeKey={filterProgram} orderedKeys={PROGRAM_KEYS}>
          <DataTable columns={columns} data={filtered} emptyMessage={loadError ? 'Data belum dapat ditampilkan.' : 'Belum ada undangan penempatan mitra untuk filter ini.'} />
        </MorphingTabContent>
      </MotionCard>

      {isKoordinator && (
        <>
          <CreateInvitationModal
            open={createModalOpen}
            onClose={() => setCreateModalOpen(false)}
            templates={templates}
            onCreated={(inv, periode) => void handleCreatedInvitation(inv, periode)}
          />
          <ManualInputModal
            open={Boolean(manualModalInv)}
            onClose={() => setManualModalInv(null)}
            invitation={manualModalInv}
            template={manualModalInv ? getTemplateForInv(manualModalInv) : templates[0]}
            onSave={(d) => void handleSaveManual(d)}
          />
        </>
      )}

      <Modal open={Boolean(linkModalInv)} onClose={() => setLinkModalInv(null)} title="Tautan Kuesioner Mitra" size="md">
        {linkModalInv && (
          <div className="space-y-4">
            <div>
              <label className="label">Tautan Unik Responden</label>
              <div className="flex items-center gap-2">
                <input type="text" readOnly value={getSurveyLink(linkModalInv)} className="input-field font-mono text-xs select-all" />
                <button type="button" onClick={() => handleCopyLink(linkModalInv)} className="btn-primary text-xs px-3 py-2.5 shrink-0">
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Tersalin' : 'Salin'}
                </button>
              </div>
            </div>
            <div className="pt-2 flex justify-between items-center border-t border-slate-200">
              <button type="button" onClick={() => handleWhatsApp(linkModalInv)} className="btn-secondary text-xs">
                <MessageSquare size={14} /> Kirim via WhatsApp
              </button>
              <button type="button" onClick={() => setLinkModalInv(null)} className="btn-primary text-xs">Tutup</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Memuat pengiriman mitra...</div>}>
      <PengirimanMitraContent />
    </Suspense>
  );
}
