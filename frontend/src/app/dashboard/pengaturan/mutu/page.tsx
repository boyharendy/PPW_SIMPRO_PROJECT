'use client';

import React, { useState, useEffect } from 'react';
import { Save, CheckCircle2, Clock, FileText, Lock, Play, ShieldAlert } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { useApp } from '@/lib/context';
import { adminService } from '@/lib/api';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

export default function Page() {
  const { user } = useApp();
  const isKaprodi = user.activeRole === 'KAPRODI';
  const isAdminProdi = user.activeRole === 'ADMIN_PRODI';
  const canAccess = isKaprodi || isAdminProdi;

  const [maxUploadMb, setMaxUploadMb] = useState(10);
  const [aduanMode, setAduanMode] = useState<'LOGIN_PERMIT' | 'PUBLIK_CAPTCHA'>('LOGIN_PERMIT');
  const [surveyReminderDays, setSurveyReminderDays] = useState(7);
  const [surveyExpiryDays, setSurveyExpiryDays] = useState(30);
  const [tripReportDeadlineDays, setTripReportDeadlineDays] = useState(7);
  const [aduanSlaDays, setAduanSlaDays] = useState(14);
  const [aduanEscalationDays, setAduanEscalationDays] = useState(3);
  const [cpmkThreshold, setCpmkThreshold] = useState(70);

  const [isSaving, setIsSaving] = useState(false);
  const [isRunningScheduler, setIsRunningScheduler] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminService.getSettings().then((res) => {
      if (!active || !Array.isArray(res.data)) return;
      const byKey = new Map(res.data.map((s) => [s.key, s.value]));
      if (byKey.has('max_upload_mb')) setMaxUploadMb(Number(byKey.get('max_upload_mb')) || 10);
      if (byKey.has('aduan_mode')) {
        const mode = byKey.get('aduan_mode');
        setAduanMode(mode === 'PUBLIK_CAPTCHA' ? 'PUBLIK_CAPTCHA' : 'LOGIN_PERMIT');
      }
      if (byKey.has('survey_reminder_days')) setSurveyReminderDays(Number(byKey.get('survey_reminder_days')) || 7);
      if (byKey.has('survey_expiry_days')) setSurveyExpiryDays(Number(byKey.get('survey_expiry_days')) || 30);
      if (byKey.has('trip_report_deadline_days')) setTripReportDeadlineDays(Number(byKey.get('trip_report_deadline_days')) || 7);
      if (byKey.has('aduan_sla_days')) setAduanSlaDays(Number(byKey.get('aduan_sla_days')) || 14);
      if (byKey.has('aduan_escalation_days')) setAduanEscalationDays(Number(byKey.get('aduan_escalation_days')) || 3);
      if (byKey.has('cpmk_threshold')) setCpmkThreshold(Number(byKey.get('cpmk_threshold')) || 70);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccess) return;
    setIsSaving(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      if (isAdminProdi) {
        await adminService.updateSetting('max_upload_mb', String(maxUploadMb));
        setNotice('Batas maksimum ukuran unggahan berkas berhasil diperbarui.');
      } else {
        const updates: Array<[string, string]> = [
          ['max_upload_mb', String(maxUploadMb)],
          ['aduan_mode', aduanMode],
          ['survey_reminder_days', String(surveyReminderDays)],
          ['survey_expiry_days', String(surveyExpiryDays)],
          ['trip_report_deadline_days', String(tripReportDeadlineDays)],
          ['aduan_sla_days', String(aduanSlaDays)],
          ['aduan_escalation_days', String(aduanEscalationDays)],
          ['cpmk_threshold', String(cpmkThreshold)],
        ];
        await Promise.all(updates.map(([k, v]) => adminService.updateSetting(k, v)));
        setNotice('Seluruh parameter mutu dan konfigurasi operasional berhasil disimpan ke server.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan perubahan pengaturan sistem.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunScheduler = async () => {
    if (!isKaprodi) return;
    setIsRunningScheduler(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      await adminService.runScheduler();
      setNotice('Penjadwalan otomatis harian (pengingat survei mitra, tenggat laporan dinas, dan eskalasi SLA aduan) berhasil dijalankan.');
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Mutu & Dokumen"
        description="Konfigurasi batas unggahan berkas, mode layanan aduan anonim, tenggat SLA operasional, dan ambang standar CPMK."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isKaprodi && (
              <button
                type="button"
                disabled={isRunningScheduler}
                onClick={() => void handleRunScheduler()}
                className="btn-secondary text-sm"
              >
                <Play size={14} /> {isRunningScheduler ? 'Menjalankan...' : 'Jalankan Pengingat Harian'}
              </button>
            )}
            <button type="button" disabled={isSaving} onClick={(e) => void handleSave(e)} className="btn-primary text-sm">
              {isSaving ? <CheckCircle2 size={15} /> : <Save size={15} />}
              {isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        }
      />

      {isAdminProdi && (
        <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-700">
          <Lock size={15} className="text-slate-500 shrink-0 mt-0.5" />
          <span>
            Sebagai <strong>Admin Prodi</strong>, Anda berwenang mengubah batas ukuran unggahan dokumen (MB). Parameter kebijakan mutu akademik, mode aduan, dan SLA ditetapkan oleh Ketua Program Studi.
          </span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        <MotionCard index={0} interactive={false} className="card space-y-4">
          <div className="flex items-center gap-2">
            <FileText size={16} className="text-blue-600" />
            <WordRevealHeading as="h3" text="1. Pengaturan Dokumen & Kanal Aduan" className="text-base font-semibold text-slate-900" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">Ukuran Maksimum Unggah Berkas (MB)</label>
              <input
                type="number"
                min={1}
                max={50}
                value={maxUploadMb}
                onChange={(e) => setMaxUploadMb(Number(e.target.value))}
                className="input-field font-mono"
                required
              />
              <p className="text-xs text-slate-500 mt-1">Berlaku pada unggahan PDF, DOCX, XLSX, JPG, dan PNG di seluruh modul.</p>
            </div>

            <div>
              <label className="label">Mode Pengiriman Aduan Mahasiswa Anonim</label>
              <select
                value={aduanMode}
                disabled={!isKaprodi}
                onChange={(e) => setAduanMode(e.target.value as 'LOGIN_PERMIT' | 'PUBLIK_CAPTCHA')}
                className="select-field"
              >
                <option value="LOGIN_PERMIT">Permit Mahasiswa Terotentikasi (Token Sekali Pakai Tanpa Identitas)</option>
                <option value="PUBLIK_CAPTCHA">Kanal Publik Terbuka (Verifikasi Keamanan Anti-Spam)</option>
              </select>
              <p className="text-xs text-slate-500 mt-1">Menentukan mekanisme validasi pengiriman aduan tanpa menyimpan identitas pelapor.</p>
            </div>
          </div>
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-4">
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-blue-600" />
            <WordRevealHeading as="h3" text="2. Parameter SLA, Pengingat Otomatis & Standar Mutu" className="text-base font-semibold text-slate-900" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="label">Interval Pengingat Survei Mitra (Hari)</label>
              <input type="number" min={1} disabled={!isKaprodi} value={surveyReminderDays} onChange={(e) => setSurveyReminderDays(Number(e.target.value))} className="input-field font-mono" required />
            </div>
            <div>
              <label className="label">Masa Berlaku Tautan Survei Mitra (Hari)</label>
              <input type="number" min={1} disabled={!isKaprodi} value={surveyExpiryDays} onChange={(e) => setSurveyExpiryDays(Number(e.target.value))} className="input-field font-mono" required />
            </div>
            <div>
              <label className="label">Batas Laporan Perjalanan Dinas (Hari)</label>
              <input type="number" min={1} disabled={!isKaprodi} value={tripReportDeadlineDays} onChange={(e) => setTripReportDeadlineDays(Number(e.target.value))} className="input-field font-mono" required />
            </div>
            <div>
              <label className="label">Target Penyelesaian SLA Aduan (Hari)</label>
              <input type="number" min={1} disabled={!isKaprodi} value={aduanSlaDays} onChange={(e) => setAduanSlaDays(Number(e.target.value))} className="input-field font-mono" required />
            </div>
            <div>
              <label className="label">Ambang Eskalasi Aduan Baru (Hari)</label>
              <input type="number" min={1} disabled={!isKaprodi} value={aduanEscalationDays} onChange={(e) => setAduanEscalationDays(Number(e.target.value))} className="input-field font-mono" required />
            </div>
            <div>
              <label className="label">Ambang Minimal Ketercapaian CPMK (%)</label>
              <input type="number" min={1} max={100} disabled={!isKaprodi} value={cpmkThreshold} onChange={(e) => setCpmkThreshold(Number(e.target.value))} className="input-field font-mono" required />
            </div>
          </div>
        </MotionCard>

        <div className="flex justify-end">
          <button type="submit" disabled={isSaving} className="btn-primary text-sm px-5 py-2.5">
            {isSaving ? <CheckCircle2 size={15} /> : <Save size={15} />}
            {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>
    </div>
  );
}
