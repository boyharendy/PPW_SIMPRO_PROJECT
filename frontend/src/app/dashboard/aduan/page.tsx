'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ExternalLink, Send } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import CopyOnceDialog from '@/components/ui/CopyOnceDialog';
import { complaintService } from '@/lib/api/services/complaint.service';
import MotionCard from '@/components/motion/MotionCard';

const categories = [
  ['AKADEMIK', 'Akademik & Perkuliahan'],
  ['LAYANAN_ADMINISTRASI', 'Layanan Administrasi Prodi'],
  ['KEUANGAN_ADMINISTRASI', 'Keuangan & Beasiswa'],
  ['FASILITAS', 'Sarana & Fasilitas'],
  ['DOSEN_TENDIK', 'Etika Dosen & Tenaga Kependidikan'],
  ['PERUNDUNGAN_KEKERASAN', 'Perundungan & Kekerasan (Kanal Sensitif)'],
  ['LAINNYA', 'Lainnya'],
] as const;

export default function ComplaintPage() {
  const [ticket, setTicket] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError('');
    try {
      const result = await complaintService.create(data);
      setTicket(result.kode_tiket);
      form.reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Aduan gagal dikirim.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title="Kirim Aduan Anonim"
        description="Identitas akun Anda tidak disimpan bersama laporan. Simpan kode tiket unik untuk memantau tanggapan petugas."
        actions={
          <Link className="btn-secondary text-sm" href="/aduan/lacak">
            <ExternalLink size={15} /> Lacak Tiket Aduan
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MotionCard index={0} interactive={false} className="card lg:col-span-12">
        <form className="space-y-4" onSubmit={send}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">Kategori Laporan</label>
              <select className="select-field" name="kategori">
                {categories.map(([v, t]) => (
                  <option key={v} value={v}>{t}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Judul Ringkas Laporan</label>
              <input className="input-field" name="judul" placeholder="Tuliskan pokok permasalahan secara singkat..." required />
            </div>
          </div>

          <div>
            <label className="label">Uraian Kronologi / Detail Kejadian</label>
            <textarea
              className="textarea-field text-sm"
              name="isi_aduan"
              rows={6}
              placeholder="Sampaikan kronologi, waktu, atau lokasi kejadian..."
              required
            />
          </div>

          <div>
            <label className="label">Lampiran Pendukung (Opsional)</label>
            <input className="input-field text-sm" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx" />
          </div>

          {error && (
            <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <div className="flex justify-end pt-2">
            <button type="submit" className="btn-primary text-sm px-5 py-2.5 w-full sm:w-auto" disabled={busy}>
              <Send size={15} aria-hidden="true" /> {busy ? 'Mengirim Laporan…' : 'Kirim Aduan Anonim'}
            </button>
          </div>
        </form>
        </MotionCard>
      </div>

      <CopyOnceDialog open={Boolean(ticket)} onClose={() => setTicket('')} ticketCode={ticket} />
    </div>
  );
}
