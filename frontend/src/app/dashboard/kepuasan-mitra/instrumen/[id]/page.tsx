'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Plus, CheckCircle2, Edit2, Trash2, Copy, Save, Archive } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { errorText } from '@/components/ui/LoadErrorNotice';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { useApp } from '@/lib/context';
import { surveyService } from '@/lib/api';
import type { PartnerSurveyTemplate, PartnerSurveyAspect, SurveyProgram } from '@/lib/types';
import { surveyProgramOptions } from '@/lib/survey-programs';
import { currentAcademicYear, isAcademicYear } from '@/lib/academic-period';
import AcademicYearInput from '@/components/ui/AcademicYearInput';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import SurveyTemplateConfirmModal, { type SurveyTemplateAction } from '@/components/kepuasan-mitra/SurveyTemplateConfirmModal';

const KOORDINATOR_ROLES = new Set(['KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK']);

export default function Page() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const { user } = useApp();

  const isKoordinator = KOORDINATOR_ROLES.has(user.activeRole);

  const [template, setTemplate] = useState<PartnerSurveyTemplate | null>(null);
  const [namaTemplate, setNamaTemplate] = useState('');
  const [program, setProgram] = useState<SurveyProgram>('KP');
  const [tahunAkademik, setTahunAkademik] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [skalaMaks, setSkalaMaks] = useState<number>(5);
  const [aspeks, setAspeks] = useState<PartnerSurveyAspect[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAspek, setEditingAspek] = useState<PartnerSurveyAspect | null>(null);
  const [aspekNama, setAspekNama] = useState('');
  const [aspekDeskripsi, setAspekDeskripsi] = useState('');
  const [aspekBobot, setAspekBobot] = useState<number>(25);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingAction, setPendingAction] = useState<SurveyTemplateAction | null>(null);
  const [notice, setNoticeState] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const setNotice = (text: string | null, tone: 'ok' | 'error' = 'ok') => setNoticeState(text ? { text, tone } : null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    surveyService
      .getSurveyById(id)
      .then((res) => {
        if (active && res.data) {
          setTemplate(res.data);
          setNamaTemplate(res.data.nama);
          setProgram(res.data.program);
          setTahunAkademik(res.data.tahun_akademik || '');
          setLoadError(null);
          setSkalaMaks(res.data.skala_maks === 4 ? 4 : 5);
          setAspeks(res.data.aspek || []);
        }
      })
      .catch((err) => {
        if (!active) return;
        setTemplate(null);
        setLoadError(errorText(err, 'Instrumen gagal dimuat.'));
      });
    return () => {
      active = false;
    };
  }, [id, user.activeRole]);

  const hasResponses = Boolean(template && (template.total_responden || 0) > 0);
  const isEditable = Boolean(template && isKoordinator && template.status === 'DRAF' && !hasResponses);
  const totalBobot = aspeks.reduce((sum, a) => sum + (a.is_active !== false ? a.bobot : 0), 0);
  const hasValidActiveAspect = aspeks.some((a) => a.is_active !== false && a.bobot > 0);

  // Mengembalikan false bila penyimpanan gagal, agar aksi lanjutan tidak dijalankan.
  const saveFullTemplate = async (nextAspeks: PartnerSurveyAspect[], msg?: string): Promise<boolean> => {
    if (!template || !isEditable) return false;
    if (tahunAkademik && !isAcademicYear(tahunAkademik)) {
      setNotice(`Tahun akademik harus berurutan, misalnya ${currentAcademicYear()}.`, 'error');
      return false;
    }
    setIsSaving(true);
    try {
      const res = await surveyService.updateSurvey(template.id, {
        ...template,
        nama: namaTemplate.trim() || template.nama,
        program,
        tahun_akademik: tahunAkademik.trim() || template.tahun_akademik,
        skala_maks: skalaMaks,
        aspek: nextAspeks,
      });
      // Pakai aspek dari server supaya aspek baru memakai ID yang tersimpan.
      setAspeks(res.data?.aspek?.length ? res.data.aspek : nextAspeks);
      if (res.data) setTemplate(res.data);
      if (msg) setNotice(msg);
      return true;
    } catch (err) {
      setNotice(errorText(err, 'Gagal menyimpan perubahan instrumen.'), 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleActivate = async () => {
    if (!template || !isEditable || !hasValidActiveAspect) return;
    setIsSaving(true);
    try {
      if (!(await saveFullTemplate(aspeks))) return;
      await surveyService.activateTemplate(template.id);
      setTemplate((prev) => (prev ? { ...prev, status: 'AKTIF' } : prev));
      setNotice('Template instrumen berhasil diaktifkan dan dikunci untuk menjaga konsistensi data.');
    } catch (err) {
      setNotice(errorText(err, 'Gagal mengaktifkan instrumen.'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleArchived = () => {
    setPendingAction(null);
    setTemplate((prev) => (prev ? { ...prev, status: 'ARSIP' } : prev));
    setNotice('Template instrumen telah diarsipkan.');
  };

  const handleDuplicateAsDraft = async () => {
    if (!template || !isKoordinator) return;
    setIsSaving(true);
    try {
      const dupRes = await surveyService.duplicateTemplate(template.id).catch(async () => {
        const dupId = `tmpl-${Date.now()}`;
        return surveyService.createSurvey({
          ...template,
          id: dupId,
          nama: `${template.nama} (Draf Baru)`,
          status: 'DRAF',
          total_responden: 0,
          aspek: aspeks.map((a, idx) => ({ ...a, id: `asp-${dupId}-${idx + 1}`, template_id: dupId })),
        });
      });
      if (dupRes.data?.id) router.push(`/dashboard/kepuasan-mitra/instrumen/${dupRes.data.id}`);
    } catch (err) {
      setNotice(errorText(err, 'Gagal menduplikasi instrumen.'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const openAddModal = () => {
    setEditingAspek(null);
    setAspekNama('');
    setAspekDeskripsi('');
    setAspekBobot(Math.max(5, 100 - totalBobot));
    setModalOpen(true);
  };

  const openEditModal = (item: PartnerSurveyAspect) => {
    setEditingAspek(item);
    setAspekNama(item.nama_aspek);
    setAspekDeskripsi(item.deskripsi || '');
    setAspekBobot(item.bobot);
    setModalOpen(true);
  };

  const handleSaveAspek = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aspekNama.trim() || !template || !isEditable) return;
    const nextAspeks = editingAspek
      ? aspeks.map((a) =>
          a.id === editingAspek.id ? { ...a, nama_aspek: aspekNama.trim(), deskripsi: aspekDeskripsi.trim(), bobot: aspekBobot } : a
        )
      : [
          ...aspeks,
          {
            id: `asp-${Date.now()}`,
            template_id: template.id,
            urutan: aspeks.length + 1,
            nama_aspek: aspekNama.trim(),
            deskripsi: aspekDeskripsi.trim(),
            bobot: aspekBobot,
            is_active: true,
          },
        ];
    setModalOpen(false);
    await saveFullTemplate(nextAspeks, 'Susunan aspek penilaian berhasil diperbarui.');
  };

  const handleDeleteAspek = async (aspekId: string) => {
    if (!isEditable) return;
    const nextAspeks = aspeks.filter((a) => a.id !== aspekId).map((a, idx) => ({ ...a, urutan: idx + 1 }));
    await saveFullTemplate(nextAspeks, 'Aspek penilaian berhasil dihapus.');
  };

  const columns: DataTableColumn<PartnerSurveyAspect>[] = [
    {
      key: 'urutan',
      header: '#',
      className: 'w-12 text-center',
      render: (r) => <span className="font-mono text-xs font-semibold text-slate-500">{r.urutan}</span>,
    },
    {
      key: 'nama_aspek',
      header: 'Aspek Kompetensi & Deskripsi',
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-900 text-sm">{r.nama_aspek}</div>
          {r.deskripsi && <div className="text-xs text-slate-500 mt-0.5">{r.deskripsi}</div>}
        </div>
      ),
    },
    {
      key: 'bobot',
      header: 'Bobot',
      className: 'w-28',
      render: (r) => (
        <span className="font-mono font-semibold text-slate-800 text-xs bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">{r.bobot}%</span>
      ),
    },
    ...(isEditable
      ? [
          {
            key: 'aksi',
            header: 'Aksi',
            className: 'text-right w-40 whitespace-nowrap',
            render: (r: PartnerSurveyAspect) => (
              <div className="flex items-center justify-end gap-1.5">
                <button type="button" onClick={() => openEditModal(r)} className="btn-secondary text-xs px-2.5 py-1">
                  <Edit2 size={12} /> Ubah
                </button>
                <button type="button" onClick={() => void handleDeleteAspek(r.id)} className="btn-secondary text-xs px-2.5 py-1 text-rose-600 hover:border-rose-200">
                  <Trash2 size={12} /> Hapus
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  if (!template) {
    return (
      <div className="space-y-6">
        <PageHeader title="Kelola Template Instrumen" description="Detail template instrumen kuesioner mitra." backHref="/dashboard/kepuasan-mitra/instrumen" backLabel="Kembali ke Daftar Instrumen" />
        <div className="card text-center py-12 text-sm text-slate-500">{loadError || 'Memuat data instrumen...'}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kelola Template Instrumen"
        description={`${template.nama} — Konfigurasi skala penilaian dan bobot aspek program ${template.program}.`}
        backHref="/dashboard/kepuasan-mitra/instrumen"
        backLabel="Kembali ke Daftar Instrumen"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isEditable ? (
              <>
                <button type="button" disabled={isSaving} onClick={() => void saveFullTemplate(aspeks, 'Perubahan template disimpan.')} className="btn-secondary text-sm">
                  <Save size={15} /> Simpan Draf
                </button>
                <button
                  type="button"
                  disabled={isSaving || !hasValidActiveAspect}
                  onClick={() => void handleActivate()}
                  className="btn-success text-sm"
                  title={!hasValidActiveAspect ? 'Minimal 1 aspek aktif berbobot > 0 wajib diisi' : undefined}
                >
                  <CheckCircle2 size={15} /> Aktifkan Template
                </button>
              </>
            ) : (
              isKoordinator && (
                <>
                  <button type="button" disabled={isSaving} onClick={() => void handleDuplicateAsDraft()} className="btn-primary text-sm">
                    <Copy size={15} /> Duplikasi sebagai Draf Baru
                  </button>
                  {template.status === 'AKTIF' && (
                    <button type="button" disabled={isSaving} onClick={() => setPendingAction({ kind: 'archive', template })} className="btn-secondary text-sm">
                      <Archive size={15} /> Arsipkan
                    </button>
                  )}
                </>
              )
            )}
          </div>
        }
      />

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={
            notice.tone === 'error'
              ? 'p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800'
              : 'p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800'
          }
        >
          {notice.text}
        </div>
      )}

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <WordRevealHeading as="h2" text="Identitas & Skala Instrumen" className="text-base font-semibold text-slate-900" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="sm:col-span-2">
            <label className="label">Nama Template Instrumen</label>
            <input type="text" value={namaTemplate} disabled={!isEditable} onChange={(e) => setNamaTemplate(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="label">Program Penempatan</label>
            <select value={program} disabled={!isEditable} onChange={(e) => setProgram(e.target.value as SurveyProgram)} className="select-field">
              {surveyProgramOptions(user.activeRole).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tahun Akademik</label>
            <AcademicYearInput value={tahunAkademik} disabled={!isEditable} onChange={setTahunAkademik} />
          </div>
          <div>
            <label className="label">Skala Penilaian</label>
            <select value={skalaMaks} disabled={!isEditable} onChange={(e) => setSkalaMaks(Number(e.target.value))} className="select-field">
              <option value={5}>Skala 1 – 5</option>
              <option value={4}>Skala 1 – 4</option>
            </select>
          </div>
        </div>
      </MotionCard>

      <MotionCard index={2} interactive={false} className="card space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <WordRevealHeading as="h3" text="Daftar Aspek Penilaian" className="text-base font-semibold text-slate-900" />
            <p className="text-xs text-slate-500">Aspek kinerja mahasiswa yang dinilai oleh pembimbing mitra lapangan</p>
            <p className={`text-xs mt-0.5 ${totalBobot === 100 ? 'text-slate-500' : 'font-medium text-amber-700'}`}>
              Total bobot aspek aktif: {totalBobot}%{totalBobot === 100 ? '' : '. Tidak wajib 100%, indeks dihitung sesuai perbandingan bobotnya.'}
            </p>
          </div>
          {isEditable && (
            <button type="button" onClick={openAddModal} className="btn-primary text-xs px-3.5 py-2">
              <Plus size={14} /> Tambah Aspek
            </button>
          )}
        </div>
        <DataTable columns={columns} data={aspeks} emptyMessage="Belum ada aspek penilaian pada template ini." />
      </MotionCard>

      <SurveyTemplateConfirmModal action={pendingAction} onClose={() => setPendingAction(null)} onDone={handleArchived} />

      {isEditable && (
        <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingAspek ? 'Ubah Aspek Penilaian' : 'Tambah Aspek Penilaian'} size="md">
          <form onSubmit={(e) => void handleSaveAspek(e)} className="space-y-4">
            <div>
              <label className="label">Nama Aspek Kompetensi</label>
              <input type="text" value={aspekNama} onChange={(e) => setAspekNama(e.target.value)} className="input-field" required />
            </div>
            <div>
              <label className="label">Deskripsi Kriteria Penilaian</label>
              <textarea rows={2} value={aspekDeskripsi} onChange={(e) => setAspekDeskripsi(e.target.value)} className="textarea-field text-sm" />
            </div>
            <div>
              <label className="label">Bobot Aspek (%)</label>
              <input type="number" min={1} max={100} value={aspekBobot} onChange={(e) => setAspekBobot(Number(e.target.value))} className="input-field" required />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary text-sm">Batal</button>
              <button type="submit" className="btn-primary text-sm">Simpan Aspek</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
