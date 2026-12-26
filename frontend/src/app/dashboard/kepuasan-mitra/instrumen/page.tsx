'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Plus,
  Copy,
  FileEdit,
  Eye,
  CheckCircle2,
  Archive,
  Trash2,
  ShieldAlert,
} from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import LoadErrorNotice, { ensureOk, errorText } from '@/components/ui/LoadErrorNotice';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import { formatDateShort } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { surveyService } from '@/lib/api';
import type { PartnerSurveyTemplate, SurveyProgram } from '@/lib/types';
import { surveyProgramOptions } from '@/lib/survey-programs';
import { currentAcademicYear, isAcademicYear } from '@/lib/academic-period';
import AcademicYearInput from '@/components/ui/AcademicYearInput';
import MotionCard from '@/components/motion/MotionCard';
import SurveyTemplateConfirmModal, { type SurveyTemplateAction } from '@/components/kepuasan-mitra/SurveyTemplateConfirmModal';

const KOORDINATOR_ROLES = new Set([
  'KOORDINATOR_KP_PSI_PDLK',
  'KOORDINATOR_KP',
  'KOORDINATOR_PSI',
  'KOORDINATOR_PDLK',
]);

/** Susunan awal aspek; koordinator dapat mengubahnya selama instrumen masih draf. */
const DEFAULT_ASPECTS = [
  { nama_aspek: 'Integritas & Etika Profesional', deskripsi: 'Disiplin, tanggung jawab, dan etika kerja mahasiswa di lokasi mitra', bobot: 25 },
  { nama_aspek: 'Kompetensi Teknis Bidang Sistem Informasi', deskripsi: 'Kemampuan analisis, rekayasa perangkat lunak, dan penyelesaian tugas teknis', bobot: 35 },
  { nama_aspek: 'Komunikasi & Kolaborasi Tim', deskripsi: 'Kemampuan bekerja sama dan menyampaikan progres kepada pembimbing lapangan', bobot: 20 },
  { nama_aspek: 'Inisiatif & Adaptabilitas', deskripsi: 'Kemandirian belajar dan kecepatan beradaptasi di lingkungan profesional', bobot: 20 },
];

export default function Page() {
  const { user } = useApp();
  const isKoordinator = KOORDINATOR_ROLES.has(user.activeRole);
  const isKaprodi = user.activeRole === 'KAPRODI';
  const canAccess = isKoordinator || isKaprodi;

  const [templates, setTemplates] = useState<PartnerSurveyTemplate[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [newProgram, setNewProgram] = useState<SurveyProgram>('KP');
  const [newNama, setNewNama] = useState('');
  const [newTahun, setNewTahun] = useState(currentAcademicYear);
  const programOptions = surveyProgramOptions(user.activeRole);
  const selectedProgram = programOptions.some((o) => o.value === newProgram) ? newProgram : programOptions[0].value;
  const [newSkala, setNewSkala] = useState<number>(5);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<SurveyTemplateAction | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const setFeedbackMsg = useCallback((text: string | null, tone: 'ok' | 'error' = 'ok') => {
    setFeedback(text ? { text, tone } : null);
  }, []);

  const loadTemplates = useCallback(async () => {
    try {
      const res = ensureOk(await surveyService.getSurveys());
      if (Array.isArray(res.data)) setTemplates(res.data);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err, 'Daftar instrumen gagal dimuat.'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = ensureOk(await surveyService.getSurveys());
        if (active && Array.isArray(res.data)) setTemplates(res.data);
        if (active) setLoadError(null);
      } catch (err) {
        if (!active) return;
        setTemplates([]);
        setLoadError(errorText(err, 'Daftar instrumen gagal dimuat.'));
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNama.trim() || !isKoordinator) return;
    if (!isAcademicYear(newTahun)) {
      setCreateError(`Tahun akademik harus berurutan, misalnya ${currentAcademicYear()}.`);
      return;
    }
    setCreateError(null);
    setBusyId('create');
    try {
      const tmplId = `tmpl-${Date.now()}`;
      await surveyService.createSurvey({
        id: tmplId,
        program: selectedProgram,
        tahun_akademik: newTahun.trim(),
        nama: newNama.trim(),
        skala_maks: newSkala,
        status: 'DRAF',
        aspek: DEFAULT_ASPECTS.map((a, idx) => ({ ...a, id: `asp-${tmplId}-${idx + 1}`, template_id: tmplId, urutan: idx + 1, is_active: true })),
      });
      await loadTemplates();
      setNewNama('');
      setNewSkala(5);
      setModalOpen(false);
      setFeedbackMsg('Template instrumen baru berhasil dibuat sebagai draf.');
    } catch (err) {
      setCreateError(errorText(err, 'Gagal membuat template instrumen.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleActivate = async (tmpl: PartnerSurveyTemplate) => {
    if (!isKoordinator) return;
    setBusyId(tmpl.id);
    try {
      await surveyService.activateTemplate(tmpl.id);
      await loadTemplates();
      setFeedbackMsg(`Instrumen "${tmpl.nama}" telah diaktifkan.`);
    } catch (err) {
      setFeedbackMsg(errorText(err, 'Gagal mengaktifkan instrumen.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (tmpl: PartnerSurveyTemplate) => {
    if (!isKoordinator) return;
    setBusyId(tmpl.id);
    try {
      await surveyService.duplicateTemplate(tmpl.id).catch(async () => {
        const dupId = `tmpl-${Date.now()}`;
        return surveyService.createSurvey({
          ...tmpl,
          id: dupId,
          nama: `${tmpl.nama} (Salinan)`,
          status: 'DRAF',
          total_responden: 0,
          aspek: (tmpl.aspek || []).map((a, idx) => ({
            ...a,
            id: `asp-${dupId}-${idx + 1}`,
            template_id: dupId,
          })),
        });
      });
      await loadTemplates();
      setFeedbackMsg(`Salinan draf dari "${tmpl.nama}" berhasil dibuat.`);
    } catch (err) {
      setFeedbackMsg(errorText(err, 'Gagal menduplikasi instrumen.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmed = async ({ kind, template }: SurveyTemplateAction) => {
    setPendingAction(null);
    await loadTemplates();
    setFeedbackMsg(`Instrumen "${template.nama}" telah ${kind === 'archive' ? 'diarsipkan' : 'dihapus'}.`);
  };

  const columns: DataTableColumn<PartnerSurveyTemplate>[] = [
    {
      key: 'program',
      header: 'Program',
      render: (r) => (
        <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          {r.program}
        </span>
      ),
    },
    {
      key: 'nama',
      header: 'Nama Template Instrumen',
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-900 text-sm">{r.nama}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            {r.tahun_akademik ? `TA ${r.tahun_akademik} • ` : ''}Skala 1–{r.skala_maks} • Diperbarui {formatDateShort(r.updated_at || r.created_at)}
          </div>
        </div>
      ),
    },
    {
      key: 'aspek',
      header: 'Aspek Penilaian',
      render: (r) => (
        <span className="text-sm font-medium text-slate-700">
          {r.aspek?.filter((a) => a.is_active !== false).length || 0} Aspek
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right whitespace-nowrap',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5 flex-wrap">
          <Link
            href={`/dashboard/kepuasan-mitra/instrumen/${r.id}`}
            className="btn-secondary text-xs px-3 py-1.5"
          >
            {isKoordinator && r.status === 'DRAF' ? (
              <>
                <FileEdit size={13} /> Kelola
              </>
            ) : (
              <>
                <Eye size={13} /> Detail
              </>
            )}
          </Link>

          {isKoordinator && r.status === 'DRAF' && (
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => void handleActivate(r)}
              className="btn-success text-xs px-3 py-1.5"
              title="Aktifkan instrumen untuk pengiriman survei"
            >
              <CheckCircle2 size={13} /> Aktifkan
            </button>
          )}

          {isKoordinator && (
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => void handleDuplicate(r)}
              className="btn-secondary text-xs px-3 py-1.5"
              title="Duplikasi sebagai draf baru"
            >
              <Copy size={13} /> Duplikasi
            </button>
          )}

          {isKoordinator && r.status !== 'ARSIP' && (
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => setPendingAction({ kind: r.status === 'AKTIF' ? 'archive' : 'delete', template: r })}
              className="btn-secondary text-xs px-3 py-1.5 text-slate-600 hover:text-rose-600"
            >
              {r.status === 'AKTIF' ? <><Archive size={13} /> Arsipkan</> : <><Trash2 size={13} /> Hapus</>}
            </button>
          )}
        </div>
      ),
    },
  ];

  if (!canAccess) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Instrumen Kuesioner"
          description="Pengelolaan template kuesioner evaluasi kepuasan mitra."
        />
        <div className="card flex items-start gap-3 p-6">
          <ShieldAlert size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Akses Terbatas</h2>
            <p className="text-sm text-slate-600 mt-1">
              Halaman ini hanya tersedia bagi Koordinator KP/PSI/PDLK dan Ketua Program Studi.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Instrumen Kuesioner"
        description={`Daftar template kuesioner evaluasi kepuasan mitra industri untuk program ${programOptions.map((o) => o.value).join(', ')}.`}
        backHref="/dashboard/kepuasan-mitra"
        backLabel="Kembali ke Kepuasan Mitra"
        actions={
          isKoordinator ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="btn-primary text-sm"
            >
              <Plus size={16} /> Tambah Instrumen
            </button>
          ) : undefined
        }
      />

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => void loadTemplates()} />}

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={
            feedback.tone === 'error'
              ? 'p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center justify-between gap-2'
              : 'p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2'
          }
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="hover:underline font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      <MotionCard index={0} interactive={false} className="card">
        <DataTable
          columns={columns}
          data={templates}
          emptyMessage={loadError ? 'Data belum dapat ditampilkan.' : 'Belum ada template instrumen kuesioner.'}
        />
      </MotionCard>

      <SurveyTemplateConfirmModal action={pendingAction} onClose={() => setPendingAction(null)} onDone={handleConfirmed} />

      {isKoordinator && (
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="Tambah Template Instrumen Baru"
          size="md"
        >
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Program Penempatan</label>
                <select
                  value={selectedProgram}
                  onChange={(e) => setNewProgram(e.target.value as SurveyProgram)}
                  className="select-field"
                >
                  {programOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Skala Penilaian Maksimum</label>
                <select
                  value={newSkala}
                  onChange={(e) => setNewSkala(Number(e.target.value))}
                  className="select-field"
                >
                  <option value={4}>Skala 1 – 4 (Likert 4)</option>
                  <option value={5}>Skala 1 – 5 (Likert 5)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="label">Tahun Akademik</label>
              <AcademicYearInput value={newTahun} onChange={setNewTahun} />
              <p className="text-xs text-slate-500 mt-1">Menjadi periode pada tren kepuasan antar tahun.</p>
            </div>

            <div>
              <label className="label">Nama Template Instrumen</label>
              <input
                type="text"
                value={newNama}
                onChange={(e) => setNewNama(e.target.value)}
                placeholder={`Contoh: Instrumen Evaluasi Kepuasan Mitra KP ${newTahun}`}
                className="input-field"
                required
              />
            </div>

            {createError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">{createError}</div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn-secondary text-sm"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === 'create'}
                className="btn-primary text-sm"
              >
                Simpan Draf
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
