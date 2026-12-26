'use client';

import { useState, type FormEvent } from 'react';
import { Paperclip, Search, Send, Star } from 'lucide-react';
import PublicShell from '@/components/layout/PublicShell';
import StatusStepper from '@/components/ui/StatusStepper';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { complaintService, type PublicCase } from '@/lib/api/services/complaint.service';
import { formatDateShort } from '@/lib/utils';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

const steps = [
  { id: 'DITERIMA', label: 'Diterima' },
  { id: 'DIVERIFIKASI', label: 'Diverifikasi' },
  { id: 'DITINDAKLANJUTI', label: 'Ditindaklanjuti' },
  { id: 'SELESAI', label: 'Selesai' },
  { id: 'DITUTUP', label: 'Ditutup' },
];

export default function PublicLacakAduanPage() {
  const [input, setInput] = useState('');
  const [ticket, setTicket] = useState('');
  const [record, setRecord] = useState<PublicCase | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>, action: 'track' | 'reply' | 'rate') {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const code = action === 'track' ? input.trim() : ticket;
    setBusy(true);
    setError('');
    if (action === 'track') {
      setRecord(null);
      setTicket('');
    }
    try {
      if (action === 'reply') {
        const kontakSukarela = String(data.get('kontak_sukarela') || '').trim();
        if (kontakSukarela) {
          const basePesan = String(data.get('pesan') || '').trim();
          data.set('pesan', `${basePesan}\n\n[Kontak Sukarela Pelapor: ${kontakSukarela}]`);
        }
        data.delete('kontak_sukarela');
        data.set('ticket', code);
        await complaintService.reply(data);
        form.reset();
      }
      if (action === 'rate') {
        await complaintService.rate(code, Number(data.get('rating')), String(data.get('komentar') || ''));
      }
      setRecord(await complaintService.track(code));
      setTicket(code);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kode tiket tidak ditemukan atau permintaan gagal.');
    } finally {
      setBusy(false);
    }
  }

  async function download(id: string) {
    setError('');
    try {
      const { url } = await complaintService.attachment(ticket, id);
      const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8080';
      const link = document.createElement('a');
      link.href = new URL(url, baseOrigin).href;
      link.rel = 'noreferrer noopener';
      link.target = '_blank';
      link.click();
    } catch {
      setError('Lampiran berkas belum dapat dibuka.');
    }
  }

  return (
    <PublicShell title="Lacak Tiket Aduan Anonim" badgeText="Tanpa Login Akun">
      <div className="space-y-6">
        <MotionCard index={0} interactive={false} className="card">
          <form className="space-y-3" onSubmit={(e) => void submit(e, 'track')}>
            <label htmlFor="ticket" className="label">Masukkan Kode Tiket Rahasia</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="ticket"
                className="input-field font-mono text-sm"
                placeholder="Contoh: ADU-1A2B3C4D…"
                required
                autoComplete="off"
                spellCheck={false}
                value={input}
                disabled={busy}
                onChange={(e) => {
                  setInput(e.target.value);
                  setRecord(null);
                  setTicket('');
                }}
              />
              <button type="submit" className="btn-primary text-sm px-5 w-full sm:w-auto shrink-0" disabled={busy}>
                <Search size={15} aria-hidden="true" /> {busy ? 'Mencari…' : 'Cek Status Tiket'}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Kode tiket diberikan satu kali saat Anda mengirim aduan. Simpan kode tersebut untuk melihat status dan membalas petugas.
            </p>
          </form>
        </MotionCard>

        {error && (
          <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {record && (
          <>
            <MotionCard as="section" index={0} interactive={false} className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <WordRevealHeading as="h2" text={record.nomor_aduan} className="text-lg font-bold text-slate-900 font-mono" />
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kategori: <strong className="text-slate-700 capitalize">{record.kategori.replaceAll('_', ' ').toLowerCase()}</strong> &middot; Diterima {formatDateShort(record.tanggal_diterima)}
                  </p>
                </div>
                <StatusBadge status={record.status} size="sm" />
              </div>

              <StatusStepper steps={steps} currentStepId={record.status} />

              {(record.solusi_tindak_lanjut || record.alasan_penutupan) && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm space-y-2">
                  {record.solusi_tindak_lanjut && (
                    <div>
                      <strong className="block text-xs text-emerald-900">Hasil Penyelesaian</strong>
                      <p className="whitespace-pre-wrap text-slate-700">{record.solusi_tindak_lanjut}</p>
                    </div>
                  )}
                  {record.alasan_penutupan && (
                    <div>
                      <strong className="block text-xs text-emerald-900">Catatan Penutupan</strong>
                      <p className="whitespace-pre-wrap text-slate-700">{record.alasan_penutupan}</p>
                    </div>
                  )}
                </div>
              )}

              {record.lampiran_id && (
                <div>
                  <button type="button" className="btn-secondary text-xs" onClick={() => void download(record.lampiran_id!)}>
                    <Paperclip size={13} /> Buka Lampiran Awal
                  </button>
                </div>
              )}
            </MotionCard>

            <MotionCard as="section" index={1} interactive={false} className="card space-y-4">
              <WordRevealHeading as="h2" text="Percakapan Dua Arah dengan Petugas" className="text-base font-semibold text-slate-900" />

              {record.messages.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">Belum ada pesan tanggapan dari petugas.</p>
              ) : (
                <div className="space-y-2.5">
                  {record.messages.map((m, i) => (
                    <div
                      key={i}
                      className={`rounded-xl p-3.5 border text-sm space-y-1 ${
                        m.pengirim === 'PELAPOR' ? 'bg-blue-50/50 border-blue-200' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <strong className="text-slate-800">{m.pengirim === 'PELAPOR' ? 'Anda (Pelapor)' : 'Petugas Layanan Aduan'}</strong>
                        <span>{formatDateShort(m.tanggal)}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-xs text-slate-700 leading-relaxed">{m.isi}</p>
                      {m.lampiran_id && (
                        <button type="button" className="btn-secondary text-xs mt-1" onClick={() => void download(m.lampiran_id!)}>
                          <Paperclip size={12} /> Lampiran Pesan
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {record.status !== 'DITUTUP' && (
                <form className="space-y-3 pt-3 border-t border-slate-200" onSubmit={(e) => void submit(e, 'reply')}>
                  <div>
                    <label className="label">Kirim Balasan atau Informasi Tambahan</label>
                    <textarea name="pesan" rows={3} className="textarea-field text-sm" placeholder="Tuliskan pesan balasan untuk petugas..." required />
                    {record.status === 'SELESAI' && (
                      <p className="text-xs text-amber-700 mt-1">
                        Mengirim balasan akan membuka kembali aduan ini untuk ditindaklanjuti. Bila sudah puas, cukup isi penilaian di bawah.
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="label">Kontak Sukarela (Opsional)</label>
                      <input
                        name="kontak_sukarela"
                        type="text"
                        className="input-field text-sm"
                        placeholder="Email / No. HP jika bersedia dihubungi petugas..."
                      />
                    </div>
                    <div>
                      <label className="label">Lampiran Tambahan (Opsional)</label>
                      <input className="input-field text-sm" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx" />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" className="btn-primary text-sm" disabled={busy}>
                      <Send size={14} /> Kirim Balasan
                    </button>
                  </div>
                </form>
              )}
            </MotionCard>

            {['SELESAI', 'DITUTUP'].includes(record.status) && (
              <MotionCard as="section" index={2} interactive={false} className="card space-y-3">
                <WordRevealHeading as="h2" text="Penilaian Kepuasan Penanganan" className="text-base font-semibold text-slate-900" />
                {record.rating_kepuasan ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                    <Star size={14} className="fill-amber-500 text-amber-500" />
                    Penilaian Anda telah tercatat: {record.rating_kepuasan} / 5
                  </div>
                ) : (
                  <form className="space-y-3" onSubmit={(e) => void submit(e, 'rate')}>
                    <div>
                      <label className="label">Tingkat Kepuasan Penanganan (Skala 1 – 5)</label>
                      <select name="rating" className="select-field" defaultValue="5">
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>Skor {n} dari 5</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label">Masukan Tambahan (Opsional)</label>
                      <textarea name="komentar" rows={2} className="textarea-field text-sm" />
                    </div>
                    <div className="flex justify-end">
                      <button type="submit" className="btn-primary text-sm" disabled={busy}>Simpan Penilaian</button>
                    </div>
                  </form>
                )}
              </MotionCard>
            )}
          </>
        )}
      </div>
    </PublicShell>
  );
}
