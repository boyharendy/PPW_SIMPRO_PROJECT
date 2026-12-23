'use client';

import { useParams } from 'next/navigation';
import { useState, useEffect, type FormEvent } from 'react';
import { CheckCircle2, Lock, Paperclip, Plus, Send, ShieldAlert } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { type CaseRow, isCaseEscalatedToKaprodi, useCaseData } from '@/components/aduan/CaseList';
import { apiClient } from '@/lib/api/client';
import { referenceService } from '@/lib/api';
import { useApp } from '@/lib/context';
import { formatDateShort } from '@/lib/utils';
import type { EligibleLecturerOption } from '@/lib/publication-verifiers';
import { errorText } from '@/components/ui/LoadErrorNotice';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const { user } = useApp();
  const { data, error, reload } = useCaseData<CaseRow>('/aduan/' + id);

  const [staffOptions, setStaffOptions] = useState<EligibleLecturerOption[]>([]);
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  const isKaprodi = user.activeRole === 'KAPRODI';
  const isManager = user.activeRole === 'PENGELOLA_ADUAN' || user.activeRole === 'PETUGAS_KEKERASAN';
  const isPglK =
    (user.activeRole === 'PENGELOLA_ADUAN' && Boolean(user.penanganan_kekerasan)) ||
    user.activeRole === 'PETUGAS_KEKERASAN';

  useEffect(() => {
    let active = true;
    referenceService
      .getLecturers()
      .then((res) => {
        if (!active) return;
        setStaffOptions(res.data || []);
      })
      .catch((err) => {
        if (!active) return;
        setStaffOptions([]);
        setFeedback(errorText(err, 'Daftar penanggung jawab disposisi gagal dimuat.'));
      });
    return () => {
      active = false;
    };
  }, []);

  async function act(path: string, body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setFeedback('');
    try {
      await apiClient.post('/aduan/' + id + '/' + path, body);
      reload();
      setFeedback('Perubahan tindak lanjut aduan berhasil disimpan.');
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Perubahan gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  function postForm(e: FormEvent<HTMLFormElement>, path: string) {
    e.preventDefault();
    const formElement = e.currentTarget;
    const form = new FormData(formElement);
    const fields: Record<string, unknown> = Object.fromEntries(form);
    if (path === 'messages') fields.is_catatan_internal = form.has('internal');
    void act(path, fields)
      .then(() => formElement.reset())
      .catch(() => undefined);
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
      setFeedback('Lampiran berkas tidak dapat dibuka.');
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
        <div role="status" className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-medium text-blue-800">
          {feedback}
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

                <div className="space-y-2.5 max-h-80 overflow-y-auto">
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
                          {m.is_catatan_internal ? 'Catatan Internal Petugas' : m.sender_type || m.pengirim}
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

                {!isKaprodi && (
                  <form onSubmit={(e) => postForm(e, 'messages')} className="space-y-3 pt-3 border-t border-slate-200">
                    <div>
                      <label className="label">Tulis Balasan ke Pelapor atau Catatan Internal</label>
                      <textarea className="textarea-field text-sm" rows={3} name="pesan" placeholder="Tulis tanggapan resmi atau catatan koordinasi internal..." required />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input type="checkbox" name="internal" defaultChecked className="checkbox-field" />
                        <span>Simpan sebagai catatan internal petugas (tidak tampil di pelacak publik)</span>
                      </label>
                      <button type="submit" disabled={busy} className="btn-primary text-xs px-4 py-2">
                        <Send size={13} /> Kirim Pesan
                      </button>
                    </div>
                  </form>
                )}
              </MotionCard>

              {!isKaprodi && (
                <MotionCard as="section" index={2} interactive={false} className="card space-y-4">
                  <WordRevealHeading as="h2" text="Tindakan Penanganan" className="text-base font-semibold text-slate-900" />
                  <fieldset disabled={busy} className="space-y-4">
                    {isManager && data.status === 'DITERIMA' && (
                      <button type="button" className="btn-primary w-full text-sm" onClick={() => void act('verify', {})}>
                        <CheckCircle2 size={15} /> Verifikasi Awal Aduan
                      </button>
                    )}

                    {isManager && inHandling && !data.is_sensitif && (
                      <form onSubmit={(e) => postForm(e, 'dispositions')} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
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
                              <option key={st.id} value={st.id}>{st.nama}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="label">Tenggat Penyelesaian</label>
                          <input name="deadline" type="date" min={new Date().toLocaleDateString('en-CA')} className="input-field text-sm" required />
                        </div>
                        <div>
                          <label className="label">Instruksi Tindak Lanjut</label>
                          <textarea className="textarea-field text-sm" rows={2} name="catatan" required />
                        </div>
                        <button type="submit" className="btn-secondary w-full text-xs">Simpan Disposisi</button>
                      </form>
                    )}

                    {isPglK && inHandling && data.is_sensitif && (
                      <form onSubmit={(e) => postForm(e, 'forward-satgas')} className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/40 space-y-3">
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
                      <form onSubmit={(e) => postForm(e, 'resolve')} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
                        <div className="text-xs font-semibold text-slate-800">Tandai Aduan Selesai</div>
                        <div>
                          <label className="label">Ringkasan Penyelesaian / Solusi</label>
                          <textarea className="textarea-field text-sm" rows={2} name="solusi" required />
                        </div>
                        <button type="submit" className="btn-success w-full text-xs">Simpan Penyelesaian</button>
                      </form>
                    )}

                    {isManager && data.status === 'SELESAI' && (
                      <form onSubmit={(e) => postForm(e, 'close')} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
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
        onCreated={(st) => setStaffOptions((prev) => [...prev.filter((x) => x.id !== st.id), st])}
      />
    </div>
  );
}
