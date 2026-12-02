'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Send, MessageSquare, Copy, Check, Edit3, Plus, Bell, XCircle, Eye } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import { copyToClipboard } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { surveyService } from '@/lib/api';
import type { PartnerSurveyTemplate, PartnerSurveyInvitation, PartnerSurveyResponse, SurveyProgram } from '@/lib/types';
import CreateInvitationModal from './CreateInvitationModal';
import ManualInputModal from './ManualInputModal';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const PROGRAM_KEYS = ['ALL', 'KP', 'PSI', 'PDLK'] as const;
const KOORDINATOR_ROLES = new Set(['KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK']);

type EnrichedInv = PartnerSurveyInvitation & {
  nama_mitra?: string;
  nama_mahasiswa?: string;
  nama_pembimbing?: string;
  email_tujuan?: string;
  program?: SurveyProgram;
};

function PengirimanMitraContent() {
  const { user } = useApp();
  const isKoordinator = KOORDINATOR_ROLES.has(user.activeRole);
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
  const [notice, setNotice] = useState<string | null>(null);

  const reloadAll = useCallback(async () => {
    const [srvRes, invRes] = await Promise.all([surveyService.getSurveys(), surveyService.getInvitations()]);
    if (Array.isArray(srvRes.data)) setTemplates(srvRes.data);
    if (Array.isArray(invRes.data)) setInvitations(invRes.data);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([surveyService.getSurveys(), surveyService.getInvitations()]).then(([srvRes, invRes]) => {
      if (!active) return;
      if (Array.isArray(srvRes.data)) setTemplates(srvRes.data);
      if (Array.isArray(invRes.data)) setInvitations(invRes.data);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const filtered = filterProgram === 'ALL'
    ? invitations
    : invitations.filter((i) => (i.program || i.placement?.program) === filterProgram);

  const getTemplateForInv = (inv: EnrichedInv) =>
    templates.find((t) => t.id === inv.template_id) || templates[0];

  const getSurveyLink = (inv: EnrichedInv) => {
    const token = inv.token_plain || inv.token_hash || inv.id;
    return typeof window !== 'undefined' ? `${window.location.origin}/mitra/isi/${token}` : `/mitra/isi/${token}`;
  };

  const handleSendOrResend = async (inv: EnrichedInv) => {
    if (!isKoordinator) return;
    if (inv.status === 'TERKIRIM') {
      await surveyService.resendInvitation(inv.id).catch(() => undefined);
    } else {
      await surveyService.sendInvitation(inv.id).catch(() => undefined);
    }
    await reloadAll();
    setLinkModalInv({ ...inv, status: 'TERKIRIM' });
  };

  const handleRemind = async (inv: EnrichedInv) => {
    if (!isKoordinator) return;
    await surveyService.remindInvitation(inv.id).catch(() => undefined);
    await reloadAll();
    setNotice(`Pengingat evaluasi berhasil dikirim ke ${inv.nama_mitra || inv.placement?.partner?.nama_mitra || 'mitra'}.`);
  };

  const handleCancel = async (inv: EnrichedInv) => {
    if (!isKoordinator) return;
    const mitraName = inv.nama_mitra || inv.placement?.partner?.nama_mitra || 'mitra ini';
    if (typeof window !== 'undefined' && !window.confirm(`Batalkan undangan kuesioner untuk ${mitraName}?`)) {
      return;
    }
    await surveyService.cancelInvitation(inv.id).catch(() => undefined);
    await reloadAll();
    setNotice('Undangan survei mitra telah dibatalkan.');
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
    const phone = inv.placement?.partner?.telepon_kontak?.replace(/[^0-9]/g, '') || '628123456789';
    const text = encodeURIComponent(
      `Yth. Bapak/Ibu ${pic} (${mitra}),\n\n` +
      `Sehubungan dengan program ${prog} mahasiswa kami (${mhs}), mohon kesediaan Bapak/Ibu mengisi kuesioner evaluasi kepuasan mitra pada tautan berikut:\n${link}\n\n` +
      `Terima kasih atas kerja samanya.\n— Program Studi Sistem Informasi`
    );
    window.open(`https://wa.me/${phone}?text=${text}`, '_blank');
  };

  const handleCreatedInvitation = async (newInv: PartnerSurveyInvitation) => {
    await surveyService.createInvitation({
      template_id: newInv.template_id,
      placement_id: newInv.placement_id,
      partner_id: newInv.placement?.partner_id,
      nama_mitra: newInv.placement?.partner?.nama_mitra,
      nama_mahasiswa: newInv.placement?.student?.nama_lengkap,
      program: newInv.placement?.program,
      nama_pembimbing: newInv.placement?.partner?.nama_kontak,
      email_tujuan: newInv.placement?.partner?.email_kontak,
      dikirim_via: newInv.dikirim_via || 'EMAIL',
    });
    await reloadAll();
    setNotice('Undangan survei mitra baru berhasil dibuat dan siap dikirimkan.');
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
    const respId = `resp-${Date.now()}`;

    await surveyService.submitManualResponse({
      survey_id: tmpl?.id || inv.template_id,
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
    }).catch(() => undefined);

    const localResp: PartnerSurveyResponse = {
      id: respId,
      template_id: tmpl?.id || inv.template_id,
      placement_id: inv.placement_id,
      invitation_id: inv.id,
      sumber: 'INPUT_KOORDINATOR',
      status: 'TERKIRIM',
      nama_pengisi: manualData.namaPenilai.trim(),
      jabatan_pengisi: manualData.jabatan.trim() || undefined,
      komentar: manualData.catatan.trim() || undefined,
      diinput_oleh: user.id,
      submitted_at: new Date().toISOString(),
      placement: inv.placement,
      answers: Object.entries(manualData.scores).map(([aspectId, score], idx) => ({
        id: `ans-${respId}-${idx}`,
        response_id: respId,
        aspect_id: aspectId,
        skor: score,
      })),
    };
    surveyService.saveResponseLocal(localResp);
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
            PIC: {r.nama_pembimbing || r.placement?.partner?.nama_kontak || '-'} • Mhs: {r.nama_mahasiswa || r.placement?.student?.nama_lengkap || '-'}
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
          return <span className="text-xs text-slate-400">Mode Pantau</span>;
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
        return (
          <div className="flex items-center justify-end gap-1.5 flex-wrap">
            <button type="button" onClick={() => void handleSendOrResend(r)} className="btn-primary text-xs px-3 py-1.5">
              <Send size={13} aria-hidden="true" /> {r.status === 'TERKIRIM' ? 'Lihat Tautan' : 'Kirim Tautan'}
            </button>
            {r.status === 'TERKIRIM' && (
              <button type="button" onClick={() => void handleRemind(r)} className="btn-secondary text-xs px-2.5 py-1.5">
                <Bell size={13} aria-hidden="true" /> Ingatkan
              </button>
            )}
            <button type="button" onClick={() => handleWhatsApp(r)} className="btn-secondary text-xs px-2.5 py-1.5">
              <MessageSquare size={13} aria-hidden="true" /> WhatsApp
            </button>
            <button type="button" onClick={() => setManualModalInv(r)} className="btn-secondary text-xs px-2.5 py-1.5">
              <Edit3 size={13} aria-hidden="true" /> Input Manual
            </button>
            <button
              type="button"
              onClick={() => void handleCancel(r)}
              className="btn-secondary text-xs px-2.5 py-1.5 text-rose-700 border-rose-200 hover:bg-rose-50"
            >
              <XCircle size={13} aria-hidden="true" /> Batalkan
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/kepuasan-mitra" className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium">
          <ArrowLeft size={14} /> Kembali ke Kepuasan Mitra
        </Link>
      </div>

      <PageHeader
        title="Pengiriman & Input Mitra"
        description="Distribusi tautan kuesioner unik ke pembimbing mitra industri serta pencatatan evaluasi manual terverifikasi."
        actions={
          isKoordinator ? (
            <button type="button" onClick={() => setCreateModalOpen(true)} className="btn-primary text-sm">
              <Plus size={16} /> Buat Undangan Baru
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
              <Eye size={14} /> Mode Pantau Kaprodi
            </span>
          )
        }
      />

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold hover:underline">Tutup</button>
        </div>
      )}

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <MorphingTabBar
            layoutId="kepuasan-pengiriman-program"
            value={filterProgram}
            onChange={setFilterProgram}
            options={PROGRAM_KEYS.map((prog) => ({ value: prog, label: prog === 'ALL' ? 'Semua Program' : prog }))}
          />
          <span className="text-xs text-slate-500 font-medium">Menampilkan {filtered.length} undangan mitra</span>
        </div>

        <MorphingTabContent activeKey={filterProgram} orderedKeys={PROGRAM_KEYS}>
          <DataTable columns={columns} data={filtered} emptyMessage="Belum ada undangan penempatan mitra untuk filter ini." />
        </MorphingTabContent>
      </MotionCard>

      {isKoordinator && (
        <>
          <CreateInvitationModal
            open={createModalOpen}
            onClose={() => setCreateModalOpen(false)}
            templates={templates}
            onCreated={(inv) => void handleCreatedInvitation(inv)}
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
            <p className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 leading-relaxed">
              Tautan kuesioner untuk <strong>{linkModalInv.nama_mitra || linkModalInv.placement?.partner?.nama_mitra}</strong> dapat diisi langsung oleh pembimbing lapangan tanpa login akun.
            </p>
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
