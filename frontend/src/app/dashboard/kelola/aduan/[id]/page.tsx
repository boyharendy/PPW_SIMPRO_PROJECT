'use client';

import { useParams } from 'next/navigation';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { CheckCircle2, Lock, Paperclip, Plus, Send, ShieldAlert } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { type CaseRow, isCaseEscalatedToKaprodi, useCaseData } from '@/components/aduan/CaseList';
import CaseFollowUp from '@/components/aduan/CaseFollowUp';
import { apiClient } from '@/lib/api/client';
import { adminService, referenceService } from '@/lib/api';
import { useApp } from '@/lib/context';
import { formatDateShort } from '@/lib/utils';
import { ROLE_LABELS } from '@/components/layout/Header';
import type { StaffOption } from '@/lib/api/services/reference.service';
import type { Role } from '@/lib/types';
import { errorText } from '@/components/ui/LoadErrorNotice';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

/** Tanggal lokal sekian hari dari hari ini, format isian tanggal (YYYY-MM-DD). */
function dateAfter(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
}

const SENDER_LABELS: Record<string, string> = { PETUGAS: 'Petugas', PELAPOR: 'Pelapor', SISTEM: 'Sistem' };

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const { user } = useApp();
  const { data, error, reload } = useCaseData<CaseRow>('/aduan/' + id);

  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [internalNote, setInternalNote] = useState(true);
  const [busy, setBusy] = useState(false);
  const [targetDays, setTargetDays] = useState(5);

  const isKaprodi = user.activeRole === 'KAPRODI';
  const isManager = user.activeRole === 'PENGELOLA_ADUAN' || user.activeRole === 'PETUGAS_KEKERASAN';
  const isPglK =
    (user.activeRole === 'PENGELOLA_ADUAN' && Boolean(user.penanganan_kekerasan)) ||
    user.activeRole === 'PETUGAS_KEKERASAN';

  useEffect(() => {
    let active = true;
    void adminService.getQualitySettings().then((q) => {
      if (active) setTargetDays(q.complaintSla);
    }).catch(() => undefined);
    // Hanya pengelola yang mendisposisikan; peran lain tidak perlu (dan tidak boleh) memuat daftar petugas.
    if (isManager) referenceService
      .getStaff()
      .then((res) => {
        if (!active) return;
        setStaffOptions(res.data || []);
      })
      .catch((err) => {
        if (!active) return;
        setStaffOptions([]);
        setFeedback({ text: errorText(err, 'Daftar penanggung jawab disposisi gagal dimuat.'), error: true });
      });
    return () => {
      active = false;
    };
  }, [isManager]);

  // Formulir ada di bawah halaman; bawa hasil simpan ke layar supaya tidak terlewat.
  useEffect(() => {
    if (feedback) feedbackRef.current?.scrollIntoView({ block: 'center' });
  }, [feedback]);

  async function act(path: string, body: Record<string, unknown>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setFeedback(null);
    try {
      await apiClient.post('/aduan/' + id + '/' + path, body);
      reload();
      const sent = path === 'messages' && !body.is_catatan_internal;
      setFeedback({ text: sent ? 'Balasan terkirim ke pelapor.' : 'Perubahan tindak lanjut aduan berhasil disimpan.' });
      return true;
    } catch (e) {
      setFeedback({ text: e instanceof Error ? e.message : 'Perubahan gagal disimpan.', error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function postForm(e: FormEvent<HTMLFormElement>, path: string) {
    e.preventDefault();
    const formElement = e.currentTarget;
    const form = new FormData(formElement);
    const fields: Record<string, unknown> = Object.fromEntries(form);
    if (path === 'messages') fields.is_catatan_internal = form.has('internal');
    // Isian hanya dikosongkan bila tersimpan, supaya teks tidak hilang saat gagal.
    if (!(await act(path, fields))) return;
    formElement.reset();
    if (path === 'messages') setInternalNote(true);
  }

  async function download(attachment: string) {
    try {
      const response = await apiClient.get<{ url: string }>('/attachments/' + attachment + '/url');
      const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8080';
      const link = document.createElement('a');
      link.href = new URL(response.data.url, baseOrigin).href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    } catch {
      setFeedback({ text: 'Lampiran berkas tidak dapat dibuka.', error: true });
    }
  }

  const narrativeText = data?.isi_aduan || data?.uraian;
  // Tindak lanjut baru tersedia setelah aduan diverifikasi dan sebelum dinyatakan selesai.
  const inHandling = Boolean(data && ['DIVERIFIKASI', 'DIDISPOSISIKAN', 'DITINDAKLANJUTI'].includes(data.status));
  const isRedactedForViewer = Boolean(data?.is_sensitif && !isPglK);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Detail Aduan"
        description="Informasi tiket, riwayat komunikasi anonim, dan disposisi penyelesaian masalah."
        backHref="/dashboard/kelola/aduan"
        backLabel="Kembali ke Daftar Aduan"
        badge={data ? <StatusBadge status={data.status} size="sm" /> : undefined}
      />

      {feedback && (
        <div
          ref={feedbackRef}
          role={feedback.error ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs font-medium ${
            feedback.error ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-blue-50 border-blue-200 text-blue-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {error ? (
        <div role="alert" className="card p-6 text-sm text-amber-800 bg-amber-50 border-amber-200">{error}</div>
      ) : !data ? (
        <div className="card py-12 text-center text-sm text-slate-500">Memuat rincian tiket aduan...</div>
      ) : (
        <>
          <MotionCard as="section" index={0} interactive={false} className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 flex-wrap">
                <WordRevealHeading as="h2" text={data.nomor_aduan} className="text-lg font-bold text-slate-900 font-mono" />
                {data.is_sensitif && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                    <ShieldAlert size={12} /> Kategori Sensitif
                  </span>
                )}
                {isCaseEscalatedToKaprodi(data) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                    Tenggat Terlampaui • Dieskalasi ke Kaprodi
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-500">
                Kategori: <strong className="text-slate-800 capitalize">{data.kategori.replaceAll('_', ' ').toLowerCase()}</strong> • Masuk {formatDateShort(data.tanggal_pengaduan || data.tanggal_diterima || '')}
              </span>
            </div>

            {isRedactedForViewer || !narrativeText ? (
              <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-700">
                <Lock size={16} className="text-slate-500 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-slate-900">Isi Uraian &amp; Percakapan Dirahasiakan</strong>
                  <p className="mt-0.5">
                    Tiket kategori sensitif hanya menampilkan metadata status untuk pemantauan SLA. Uraian lengkap dikelola secara eksklusif oleh Petugas PGL-K.
                  </p>
                  {data.nomor_referensi_satgas && (
                    <p className="mt-1 font-semibold text-rose-700">Rujukan Satgas PPKPT: {data.nomor_referensi_satgas}</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {data.judul && <h3 className="text-base font-semibold text-slate-900">{data.judul}</h3>}
                <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-200">
                  {narrativeText}
                </p>
                {data.solusi_tindak_lanjut && ['SELESAI', 'DITUTUP'].includes(data.status) && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-slate-700">
                    <strong className="block text-xs text-emerald-900">Hasil Penyelesaian</strong>
                    <p className="whitespace-pre-wrap">{data.solusi_tindak_lanjut}</p>
                  </div>
                )}
                {data.lampiran_url && (
                  <button type="button" className="btn-secondary text-xs" onClick={() => void download(data.lampiran_url!)}>
                    <Paperclip size={13} /> Buka Lampiran Bukti
                  </button>
                )}
                <CaseFollowUp data={data} staff={staffOptions} userId={user.id} />
              </div>
            )}
          </MotionCard>

          {!isRedactedForViewer && narrativeText && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <MotionCard
                as="section"
                index={1}
                interactive={false}
                className={`card space-y-4 ${isKaprodi ? 'lg:col-span-3' : 'lg:col-span-2'}`}
              >
                <WordRevealHeading as="h2" text="Riwayat Komunikasi & Catatan Internal" className="text-base font-semibold text-slate-900" />

                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-2">
                  {!data.messages || data.messages.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">Belum ada pesan atau catatan tindak lanjut.</p>
                  ) : (
                    data.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl p-3 border text-sm space-y-1 ${
                          m.is_catatan_internal ? 'bg-amber-50/60 border-amber-200' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-700">
                          {m.is_catatan_internal ? 'Catatan Internal Petugas' : SENDER_LABELS[m.sender_type] || m.sender_type || m.pengirim}
                        </div>
                        <p className="text-slate-700 whitespace-pre-wrap text-xs leading-relaxed">{m.pesan || m.isi}</p>
                        {m.lampiran_url && (
                          <button type="button" className="btn-secondary text-xs mt-1" onClick={() => void download(m.lampiran_url!)}>
                            <Paperclip size={12} /> Lampiran Pesan
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {!isKaprodi && data.status !== 'DITUTUP' && (
                  <form onSubmit={(e) => void postForm(e, 'messages')} className="space-y-3 pt-3 border-t border-slate-200">
                    <div>
                      <label className="label">Tulis Balasan ke Pelapor atau Catatan Internal</label>
                      <textarea className="textarea-field text-sm" rows={3} name="pesan" placeholder="Tulis tanggapan resmi atau catatan koordinasi internal..." required />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input type="checkbox" name="internal" defaultChecked onChange={(e) => setInternalNote(e.target.checked)} className="checkbox-field" />
                        <span>Simpan sebagai catatan internal petugas (tidak tampil di pelacak publik)</span>
                      </label>
                      <button type="submit" disabled={busy} className="btn-primary text-xs px-4 py-2">
                        {internalNote ? <><Lock size={13} /> Simpan Catatan Internal</> : <><Send size={13} /> Kirim ke Pelapor</>}
                      </button>
                    </div>
                  </form>
                )}
              </MotionCard>

              {!isKaprodi && (
                <MotionCard as="section" index={2} interactive={false} className="card space-y-4">
                  <WordRevealHeading as="h2" text="Tindakan Penanganan" className="text-base font-semibold text-slate-900" />
                  <fieldset disabled={busy} className="space-y-4">
                    {(data.status === 'DITUTUP' || (!isManager && !inHandling)) && (
                      <p className="text-xs text-slate-500">
                        {data.status === 'DITUTUP' ? 'Tiket ini sudah ditutup.' : 'Tidak ada tindakan yang menunggu Anda pada tiket ini.'}
                      </p>
                    )}
                    {isManager && data.status === 'DITERIMA' && (
                      <button type="button" className="btn-primary w-full text-sm" onClick={() => void act('verify', {})}>
                        <CheckCircle2 size={15} /> Verifikasi Awal Aduan
                      </button>
                    )}

                    {isManager && inHandling && !data.is_sensitif && (
                      <form onSubmit={(e) => void postForm(e, 'dispositions')} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                        <div className="text-xs font-semibold text-slate-800">Disposisi Tindak Lanjut</div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="label mb-0">Unit / Pejabat Tujuan</label>
                            <button
                              type="button"
                              onClick={() => setAddStaffOpen(true)}
                              className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                            >
                              <Plus size={12} /> Tambah Pejabat
                            </button>
                          </div>
                          <select name="kepada_petugas_id" className="select-field text-sm" required>
                            <option value="">Pilih penanggung jawab...</option>
                            {staffOptions.map((st) => (
                              <option key={st.id} value={st.id}>{st.nama_lengkap} — {ROLE_LABELS[st.peran as Role] || st.peran}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="label">Tenggat Penyelesaian</label>
                          <input
                            key={targetDays}
                            name="deadline"
                            type="date"
                            min={dateAfter(0)}
                            defaultValue={dateAfter(targetDays)}
                            className="input-field text-sm"
                            required
                          />
                          <p className="text-xs text-slate-500 mt-1">Target penyelesaian {targetDays} hari, bisa Anda ubah.</p>
                        </div>
                        <div>
                          <label className="label">Instruksi Tindak Lanjut</label>
                          <textarea className="textarea-field text-sm" rows={2} name="catatan" required />
                        </div>
                        <button type="submit" className="btn-secondary w-full text-xs">Simpan Disposisi</button>
                      </form>
                    )}

                    {isPglK && inHandling && data.is_sensitif && (
                      <form onSubmit={(e) => void postForm(e, 'forward-satgas')} className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/40 space-y-3">
                        <div className="text-xs font-semibold text-rose-900">Rujukan Resmi Satgas PPKPT</div>
                        <div>
                          <label className="label">Nomor Referensi Berkas</label>
                          <input className="input-field text-sm" name="nomor_referensi" placeholder="Contoh: REF-PPKPT-2026-01" required />
                        </div>
                        <div>
                          <label className="label">Petugas Penerima Satgas</label>
                          <input className="input-field text-sm" name="petugas_satgas" required />
                        </div>
                        <button type="submit" className="btn-danger w-full text-xs">Catat Penerusan Satgas</button>
                      </form>
                    )}

                    {inHandling && (
                      <form onSubmit={(e) => void postForm(e, 'resolve')} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
                        <div className="text-xs font-semibold text-slate-800">Tandai Aduan Selesai</div>
                        <div>
                          <label className="label">Ringkasan Penyelesaian / Solusi</label>
                          <textarea className="textarea-field text-sm" rows={2} name="solusi" required />
                        </div>
                        <button type="submit" className="btn-success w-full text-xs">Simpan Penyelesaian</button>
                      </form>
                    )}

                    {isManager && (data.status === 'DITERIMA' || data.status === 'DIVERIFIKASI') && (
                      <form onSubmit={(e) => void postForm(e, 'close')} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                        <div className="text-xs font-semibold text-slate-800">Tutup sebagai Tidak Valid / Duplikat</div>
                        <div>
                          <label className="label">Alasan (terlihat oleh pelapor)</label>
                          <input className="input-field text-sm" name="alasan" placeholder="Contoh: duplikat aduan sebelumnya" required />
                        </div>
                        <button type="submit" className="btn-secondary w-full text-xs">Tutup Aduan</button>
                      </form>
                    )}

                    {isManager && data.status === 'SELESAI' && (
                      <form onSubmit={(e) => void postForm(e, 'close')} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                        <div className="text-xs font-semibold text-slate-800">Arsipkan &amp; Tutup Tiket</div>
                        <div>
                          <label className="label">Catatan Penutupan</label>
                          <input className="input-field text-sm" name="alasan" required />
                        </div>
                        <button type="submit" className="btn-secondary w-full text-xs">Tutup Tiket Aduan</button>
                      </form>
                    )}
                  </fieldset>
                </MotionCard>
              )}
            </div>
          )}
        </>
      )}

      <AddLecturerModal
        open={addStaffOpen}
        onClose={() => setAddStaffOpen(false)}
        title="Tambah Pejabat / Unit Penanggung Jawab"
        onCreated={(st) => setStaffOptions((prev) => [...prev.filter((x) => x.id !== st.id), { id: st.id, nama_lengkap: st.nama, peran: 'DOSEN' }])}
      />
    </div>
  );
}
