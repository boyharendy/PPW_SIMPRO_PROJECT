'use client';

import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import MotionCard from '@/components/motion/MotionCard';
import { computeActivityTotal, RKA_CATEGORY_OPTIONS, RKA_SOURCE_OPTIONS } from '@/lib/rka-utils';
import type { RkaActivity, RkaBudgetCategory, RkaBudgetItem, RkaBudgetSource } from '@/lib/types';
import { formatRupiah } from '@/lib/utils';

export default function RkaWorkingActivityCard({
  activity,
  index,
  onUpdateActivity,
  onDeleteActivity,
  onAddPos,
  onUpdatePos,
  onDeletePos,
  lecturers,
}: {
  activity: RkaActivity;
  index: number;
  onUpdateActivity: (patch: Partial<RkaActivity>) => void;
  onDeleteActivity: () => void;
  onAddPos: () => void;
  onUpdatePos: (posId: string, patch: Partial<RkaBudgetItem>) => void;
  onDeletePos: (posId: string) => void;
  lecturers: { id: string; nama_lengkap: string }[];
}) {
  const picId = activity.penanggung_jawab_id || '';
  // Penanggung jawab tersimpan yang bukan dosen (mis. Admin Prodi) tetap menjadi pilihan.
  const picOptions =
    picId && !lecturers.some((l) => l.id === picId)
      ? [...lecturers, { id: picId, nama_lengkap: activity.penanggung_jawab_nama || 'Penanggung jawab saat ini' }]
      : lecturers;
  const subtotal = computeActivityTotal(activity);

  return (
    <MotionCard index={index} interactive={false} className="card p-5 space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pb-3 border-b border-slate-100 items-center">
        <div className="lg:col-span-2">
          <input
            type="text"
            value={activity.kode_kegiatan}
            onChange={(e) => onUpdateActivity({ kode_kegiatan: e.target.value })}
            placeholder="KEG-01"
            className="input-field py-1.5 px-2.5 text-xs font-mono font-bold text-blue-700"
          />
        </div>
        <div className="lg:col-span-4">
          <input
            type="text"
            value={activity.nama_kegiatan}
            onChange={(e) => onUpdateActivity({ nama_kegiatan: e.target.value })}
            placeholder="Nama butir kegiatan..."
            className="input-field py-1.5 px-2.5 text-xs font-semibold"
          />
        </div>
        <div className="lg:col-span-4">
          <input
            type="text"
            value={activity.indikator_kinerja || ''}
            onChange={(e) => onUpdateActivity({ indikator_kinerja: e.target.value })}
            placeholder="Indikator kinerja kegiatan..."
            className="input-field py-1.5 px-2.5 text-xs"
          />
        </div>
        <div className="lg:col-span-2 flex items-center justify-end gap-2">
          <div className="text-right">
            <span className="text-[11px] text-slate-400 block">Subtotal</span>
            <span className="text-sm font-bold text-slate-900 font-mono">{formatRupiah(subtotal)}</span>
          </div>
          <button
            type="button"
            onClick={onDeleteActivity}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
            title="Hapus Butir Kegiatan"
            aria-label="Hapus Butir Kegiatan"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="text-[11px] font-semibold text-slate-500 space-y-1">
          <span>Jadwal Mulai</span>
          <input
            type="date"
            value={activity.jadwal_mulai || ''}
            // Triwulan dihitung ulang dari tanggal yang baru.
            onChange={(e) => onUpdateActivity({ jadwal_mulai: e.target.value, jadwal_triwulan: undefined })}
            className="input-field py-1.5 px-2.5 text-xs"
          />
        </label>
        <label className="text-[11px] font-semibold text-slate-500 space-y-1">
          <span>Jadwal Selesai</span>
          <input
            type="date"
            value={activity.jadwal_selesai || ''}
            min={activity.jadwal_mulai || undefined}
            onChange={(e) => onUpdateActivity({ jadwal_selesai: e.target.value, jadwal_triwulan: undefined })}
            className="input-field py-1.5 px-2.5 text-xs"
          />
        </label>
        <label className="text-[11px] font-semibold text-slate-500 space-y-1">
          <span>Penanggung Jawab (PIC)</span>
          <select
            value={picId}
            onChange={(e) =>
              onUpdateActivity({
                penanggung_jawab_id: e.target.value,
                penanggung_jawab_nama: picOptions.find((l) => l.id === e.target.value)?.nama_lengkap,
              })
            }
            className="select-field py-1.5 px-2.5 text-xs"
          >
            <option value="">Pilih penanggung jawab</option>
            {picOptions.map((l) => (
              <option key={l.id} value={l.id}>{l.nama_lengkap}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="dt-responsive dt-form w-full text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-left text-slate-400 font-semibold uppercase">
              <th className="py-2 px-2">Kode Pos</th>
              <th className="py-2 px-2">Nama Pos</th>
              <th className="py-2 px-2">Kategori</th>
              <th className="py-2 px-2">Sumber Dana</th>
              <th className="py-2 px-2 w-16">Vol</th>
              <th className="py-2 px-2 w-20">Satuan</th>
              <th className="py-2 px-2 w-28">Harga (Rp)</th>
              <th className="py-2 px-2 text-right">Nominal</th>
              <th className="py-2 px-2 w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(activity.budget_items || []).map((p) => (
              <tr key={p.id}>
                <td data-label="Kode Pos" className="dt-wide py-2 px-2">
                  <input
                    type="text"
                    value={p.kode_pos}
                    onChange={(e) => onUpdatePos(p.id, { kode_pos: e.target.value })}
                    className="input-field py-1 px-2 text-xs font-mono"
                  />
                </td>
                <td data-label="Nama Pos" className="dt-wide py-2 px-2">
                  <input
                    type="text"
                    value={p.nama_pos}
                    onChange={(e) => onUpdatePos(p.id, { nama_pos: e.target.value })}
                    className="input-field py-1 px-2 text-xs"
                  />
                </td>
                <td data-label="Kategori" className="py-2 px-2">
                  <select
                    value={p.kategori_pos}
                    onChange={(e) => onUpdatePos(p.id, { kategori_pos: e.target.value as RkaBudgetCategory })}
                    className="select-field py-1 px-2 text-xs"
                  >
                    {RKA_CATEGORY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </td>
                <td data-label="Sumber Dana" className="py-2 px-2">
                  <select
                    value={p.sumber_dana}
                    onChange={(e) => onUpdatePos(p.id, { sumber_dana: e.target.value as RkaBudgetSource })}
                    className="select-field py-1 px-2 text-xs"
                  >
                    {RKA_SOURCE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </td>
                <td data-label="Volume" className="py-2 px-2">
                  <input
                    type="number"
                    min={1}
                    value={p.volume}
                    onChange={(e) => onUpdatePos(p.id, { volume: Number(e.target.value) })}
                    className="input-field py-1 px-2 text-xs text-center"
                  />
                </td>
                <td data-label="Satuan" className="py-2 px-2">
                  <input
                    type="text"
                    value={p.satuan}
                    onChange={(e) => onUpdatePos(p.id, { satuan: e.target.value })}
                    className="input-field py-1 px-2 text-xs"
                  />
                </td>
                <td data-label="Harga Satuan (Rp)" className="py-2 px-2">
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={p.harga_satuan}
                    onChange={(e) => onUpdatePos(p.id, { harga_satuan: Number(e.target.value) })}
                    className="input-field py-1 px-2 text-xs font-mono text-right"
                  />
                </td>
                <td data-label="Nominal" className="py-2 px-2 text-right font-mono font-bold text-slate-800">
                  {formatRupiah(p.nominal_anggaran)}
                </td>
                <td className="py-2 px-2 text-center">
                  <button
                    type="button"
                    onClick={() => onDeletePos(p.id)}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Hapus Pos Anggaran"
                    aria-label={`Hapus pos anggaran ${p.kode_pos || p.nama_pos}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button type="button" onClick={onAddPos} className="btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5">
        <Plus size={13} /> Tambah Pos Anggaran
      </button>
    </MotionCard>
  );
}
