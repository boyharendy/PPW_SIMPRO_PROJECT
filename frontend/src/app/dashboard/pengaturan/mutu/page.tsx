'use client';

import React, { useState, useEffect } from 'react';
import { Save, CheckCircle2, Clock, FileText, Play, ShieldAlert } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { useApp } from '@/lib/context';
import { adminService } from '@/lib/api';
import {
  QUALITY_SETTINGS,
  changedSettings,
  parseQualitySettings,
  type QualitySettingName,
  type QualitySettings,
} from '@/lib/quality-settings';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

const DEADLINE_FIELDS: Array<{ name: QualitySettingName; hint: string }> = [
  { name: 'surveyReminder', hint: 'Koordinator diingatkan bila tautan belum diisi selama ini.' },
  { name: 'surveyExpiry', hint: 'Berlaku untuk undangan baru dan yang dikirim ulang.' },
  { name: 'tripReport', hint: 'Dihitung sejak tanggal kembali, untuk pengajuan baru atau yang diubah.' },
  { name: 'complaintSla', hint: 'Tenggat awal saat aduan didisposisikan, masih bisa diubah petugas.' },
  { name: 'verifyGeneral', hint: 'Lewat dari ini, aduan yang belum diverifikasi naik ke Kaprodi.' },
  { name: 'verifySensitive', hint: 'Batas khusus aduan kekerasan dan perundungan.' },
  { name: 'complaintAutoClose', hint: 'Dihitung sejak aduan dinyatakan selesai.' },
  { name: 'cpmkTarget', hint: 'Target awal tiap CPMK pada formulir evaluasi baru.' },
];

export default function Page() {
  const { user } = useApp();
  const isKaprodi = user.activeRole === 'KAPRODI';
  const isAdminProdi = user.activeRole === 'ADMIN_PRODI';
  const canAccess = isKaprodi || isAdminProdi;

  const [saved, setSaved] = useState<QualitySettings>(() => parseQualitySettings([]));
  const [form, setForm] = useState<QualitySettings>(saved);
  const [loaded, setLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunningScheduler, setIsRunningScheduler] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminService.getSettings().then((res) => {
      if (!active) return;
      const current = parseQualitySettings(res.data);
      setSaved(current);
      setForm(current);
      setLoaded(true);
    }).catch(() => {
      if (active) setErrorMsg('Pengaturan gagal dimuat. Muat ulang halaman sebelum mengubahnya.');
    });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccess || !loaded) return;
    setNotice(null);
    setErrorMsg(null);
    const changes = changedSettings(saved, form);
    if (changes.length === 0) {
      setNotice('Tidak ada pengaturan yang berubah.');
      return;
    }
    setIsSaving(true);
    try {
      for (const [key, value] of changes) await adminService.updateSetting(key, value);
      setNotice('Pengaturan disimpan dan langsung berlaku.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan perubahan pengaturan sistem.');
    }
    // Sebagian bisa sudah tersimpan sebelum gagal, jadi acuannya selalu dibaca ulang dari server.
    await adminService.getSettings().then((res) => setSaved(parseQualitySettings(res.data))).catch(() => undefined);
    setIsSaving(false);
  };

  const handleRunScheduler = async () => {
    if (!isKaprodi) return;
    setIsRunningScheduler(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      await adminService.runScheduler();
      setNotice('Tugas harian dijalankan: tautan kedaluwarsa, eskalasi aduan, dan penutupan otomatis sudah diperbarui.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menjalankan tugas penjadwalan otomatis.');
    } finally {
      setIsRunningScheduler(false);
    }
  };

  if (!canAccess) {
    return (
      <div className="space-y-6">
        <PageHeader title="Pengaturan Mutu & Dokumen" description="Konfigurasi parameter operasional dan standar penjaminan mutu program studi." />
        <div className="card flex items-start gap-3 p-6">
          <ShieldAlert size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Akses Terbatas</h2>
            <p className="text-sm text-slate-600 mt-1">Halaman konfigurasi sistem hanya dapat diakses oleh Ketua Program Studi dan Admin Prodi.</p>
          </div>
        </div>
      </div>
    );
  }

  const field = (name: QualitySettingName, hint: string, disabled: boolean) => {
    const rule = QUALITY_SETTINGS[name];
    return (
      <div key={name}>
        <label className="label" htmlFor={`set-${name}`}>{rule.label}</label>
        <input
          id={`set-${name}`}
          type="number"
          min={rule.min}
          max={rule.max}
          disabled={disabled || !loaded}
          value={form[name] || ''}
          onChange={(e) => setForm((prev) => ({ ...prev, [name]: Number(e.target.value) }))}
          className="input-field font-mono"
          aria-describedby={`set-${name}-hint`}
          required
        />
        <p id={`set-${name}-hint`} className="text-xs text-slate-500 mt-1">{hint}</p>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Mutu & Dokumen"
        description="Batas unggahan berkas, tenggat operasional, dan target ketercapaian CPMK."
        actions={
          isKaprodi ? (
            <button
              type="button"
              disabled={isRunningScheduler}
              onClick={() => void handleRunScheduler()}
              className="btn-secondary text-sm"
            >
              <Play size={14} /> {isRunningScheduler ? 'Menjalankan...' : 'Jalankan Tugas Harian'}
            </button>
          ) : undefined
        }
      />

      {notice && (
        <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        <MotionCard index={0} interactive={false} className="card space-y-4">
          <div className="flex items-center gap-2">
            <FileText size={16} className="text-blue-600" />
            <WordRevealHeading as="h3" text="Dokumen & Kanal Aduan" className="text-base font-semibold text-slate-900" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {field('maxUpload', 'Berlaku untuk semua lampiran yang diunggah.', false)}
            <div>
              <p className="label">Mode Pengiriman Aduan Anonim</p>
              <p className="text-sm font-medium text-slate-800 py-2">Izin sekali pakai untuk mahasiswa yang sudah login</p>
              <p className="text-xs text-slate-500">Identitas pelapor tidak disimpan bersama aduan. Kanal publik tanpa login belum tersedia.</p>
            </div>
          </div>
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-4">
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-blue-600" />
            <WordRevealHeading as="h3" text="Tenggat & Standar Mutu" className="text-base font-semibold text-slate-900" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {DEADLINE_FIELDS.map((f) => field(f.name, f.hint, !isKaprodi))}
          </div>
        </MotionCard>

        <div className="flex justify-end">
          <button type="submit" disabled={isSaving || !loaded} className="btn-primary text-sm px-5 py-2.5">
            {isSaving ? <CheckCircle2 size={15} /> : <Save size={15} />}
            {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>
    </div>
  );
}
