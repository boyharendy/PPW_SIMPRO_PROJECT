'use client';

import { useState } from 'react';
import { ArrowRight, Landmark, RefreshCw } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import { adminService, type AccountRolesItem } from '@/lib/api';
import { kaprodiCandidates, kaprodiHolders } from '@/lib/role-catalog';

interface KaprodiHandoverSectionProps {
  accounts: AccountRolesItem[];
  onReplaced: (nama: string) => void;
}

/** Pergantian Kaprodi oleh Admin Prodi: jabatannya yang pindah, akun dan data dosennya tetap. */
export default function KaprodiHandoverSection({ accounts, onReplaced }: KaprodiHandoverSectionProps) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const holders = kaprodiHolders(accounts);
  const candidates = kaprodiCandidates(accounts);
  const selected = candidates.find((a) => a.id === selectedId);
  const holderNames = holders.map((a) => a.nama_lengkap).join('; ');

  const openModal = () => {
    setSelectedId('');
    setError(null);
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await adminService.replaceKaprodi(selected.id);
      setOpen(false);
      onReplaced(selected.nama_lengkap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti Kaprodi.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <>
      <MotionCard index={0} interactive={false} className="card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Landmark size={16} aria-hidden="true" className="text-blue-600 shrink-0" />
            <WordRevealHeading as="h3" text="Ketua Program Studi" className="text-base font-semibold text-slate-900" />
          </div>
          <p className="mt-1 text-sm font-medium text-slate-800">{holderNames || 'Belum ada Kaprodi yang ditetapkan'}</p>
          <p className="text-xs text-slate-500">Kaprodi tetap memiliki peran Dosen di akun yang sama.</p>
        </div>
        <button
          type="button"
          onClick={openModal}
          disabled={isBusy || candidates.length === 0}
          className="btn-secondary text-xs px-3.5 py-2 shrink-0 disabled:opacity-45"
        >
          <RefreshCw size={14} aria-hidden="true" /> Ganti Kaprodi
        </button>
      </MotionCard>

      <Modal open={open} onClose={() => setOpen(false)} title="Ganti Kaprodi" size="md">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="kaprodi-baru" className="label">Kaprodi baru</label>
            <select
              id="kaprodi-baru"
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setError(null);
              }}
              className="select-field"
              required
            >
              <option value="">Pilih dosen…</option>
              {candidates.map((a) => (
                <option key={a.id} value={a.id}>{a.nama_lengkap}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">Hanya akun dosen aktif yang dapat dipilih.</p>
          </div>

          {selected && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                <span>{holderNames || 'Belum ada'}</span>
                <ArrowRight size={14} aria-label="diganti oleh" />
                <span>{selected.nama_lengkap}</span>
              </p>
              <ul className="list-disc pl-4 space-y-0.5">
                {holders.length > 0 && <li>{holderNames} kehilangan akses Kaprodi dan tetap menjadi Dosen.</li>}
                <li>{selected.nama_lengkap} mendapat akses Kaprodi di semua fitur dan tetap menjadi Dosen.</li>
                <li>Data dan peran lain kedua akun tidak berubah.</li>
              </ul>
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">{error}</div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={isBusy || !selected} className="btn-primary text-sm">
              {isBusy ? 'Menyimpan…' : 'Ya, Ganti Kaprodi'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
