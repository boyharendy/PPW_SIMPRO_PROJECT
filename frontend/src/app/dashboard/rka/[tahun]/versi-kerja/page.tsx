'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock, Plus } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import RkaWorkingActivityCard from '@/components/rka/RkaWorkingActivityCard';
import { rkaService } from '@/lib/api';
import { useUser } from '@/lib/context';
import { computeDocumentTotalPagu, validateRkaForApproval } from '@/lib/rka-utils';
import type { RkaActivity, RkaBudgetItem, RkaDocument } from '@/lib/types';
import { formatRupiah } from '@/lib/utils';
import MotionCard from '@/components/motion/MotionCard';

export default function Page() {
  const { tahun } = useParams<{ tahun: string }>();
  const router = useRouter();
  const { user, currentRole } = useUser();
  const isKaprodi = currentRole === 'KAPRODI';
  const canEditRka = isKaprodi || currentRole === 'ADMIN_PRODI';

  const [doc, setDoc] = useState<RkaDocument | null>(null);
  const [kegiatan, setKegiatan] = useState<RkaActivity[]>([]);
  const [alasanRevisi, setAlasanRevisi] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const res = await rkaService.getRkaByYear(tahun || '2025');
      if (res.data) {
        setDoc(res.data);
        const working = (res.data.versions || []).find(
          (v) => v.id === res.data?.versi_kerja_id || v.status === 'DRAF'
        );
        const acts =
          (working?.draft_payload?.activities as RkaActivity[] | undefined) ||
          res.data.activities ||
          [];
        setKegiatan(JSON.parse(JSON.stringify(acts)));
        setAlasanRevisi(working?.alasan_revisi || '');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat versi kerja RKA.');
    } finally {
      setIsLoading(false);
    }
  }, [tahun]);

  useEffect(() => {
    queueMicrotask(() => { void loadData(); });
  }, [loadData]);

  const totalPagu = computeDocumentTotalPagu(kegiatan);

  const handleAddKegiatan = () => {
    const nextIdx = kegiatan.length + 1;
    const actId = `keg-${Date.now()}-${nextIdx}`;
    const newAct: RkaActivity = {
      id: actId,
      rka_id: doc?.id || `rka-${tahun || '2025'}`,
      kode_kegiatan: `KEG-0${nextIdx}`,
      nama_kegiatan: 'Kegiatan Program Studi Baru',
      indikator_kinerja: 'Terlaksananya kegiatan sesuai target mutu',
      target_indikator: '100%',
      jadwal_mulai: `${tahun || '2025'}-03-01`,
      jadwal_selesai: `${tahun || '2025'}-11-30`,
      penanggung_jawab_id: user.id,
      status_pelaksanaan: 'BELUM_DILAKSANAKAN',
      is_active: true,
      budget_items: [
        {
          id: `pos-${Date.now()}-1`,
          activity_id: actId,
          kode_pos: `POS-0${nextIdx}-01`,
          nama_pos: 'Pos Anggaran Utama',
          kategori_pos: 'BELANJA_BARANG',
          volume: 1,
          satuan: 'Paket',
          harga_satuan: 0,
          nominal_anggaran: 0,
          sumber_dana: 'DANA_RUTIN_PRODI',
          is_active: true,
        },
      ],
    };
    setKegiatan((prev) => [...prev, newAct]);
  };

  const handleUpdateKegiatan = (kegId: string, patch: Partial<RkaActivity>) => {
    setKegiatan((prev) => prev.map((k) => (k.id === kegId ? { ...k, ...patch } : k)));
  };

  const handleDeleteKegiatan = (kegId: string) => {
    setKegiatan((prev) => prev.filter((k) => k.id !== kegId));
  };

  const handleAddPos = (kegId: string) => {
    setKegiatan((prev) =>
      prev.map((k) => {
        if (k.id !== kegId) return k;
        const newPos: RkaBudgetItem = {
          id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          activity_id: k.id,
          kode_pos: `POS-${k.kode_kegiatan.replace(/\D/g, '') || '01'}-0${(k.budget_items || []).length + 1}`,
          nama_pos: 'Pos Anggaran Baru',
          kategori_pos: 'BELANJA_BARANG',
          volume: 1,
          satuan: 'Paket',
          harga_satuan: 0,
          nominal_anggaran: 0,
          sumber_dana: 'DANA_RUTIN_PRODI',
          is_active: true,
        };
        return { ...k, budget_items: [...(k.budget_items || []), newPos] };
      })
    );
  };

  const handleUpdatePos = (kegId: string, posId: string, patch: Partial<RkaBudgetItem>) => {
    setKegiatan((prev) =>
      prev.map((k) => {
        if (k.id !== kegId) return k;
        return {
          ...k,
          budget_items: (k.budget_items || []).map((p) => {
            if (p.id !== posId) return p;
            const merged = { ...p, ...patch };
            if ('volume' in patch || 'harga_satuan' in patch) {
              merged.nominal_anggaran =
                (Number(merged.volume) || 0) * (Number(merged.harga_satuan) || 0);
            }
            return merged;
          }),
        };
      })
    );
  };

  const handleDeletePos = (kegId: string, posId: string) => {
    setKegiatan((prev) =>
      prev.map((k) =>
        k.id === kegId
          ? { ...k, budget_items: (k.budget_items || []).filter((p) => p.id !== posId) }
          : k
      )
    );
  };

  const handleSaveAndRatify = async (submitOrApprove: boolean) => {
    if (!doc || !canEditRka) return;
    setErrorMsg(null);

    if (submitOrApprove) {
      const check = validateRkaForApproval(kegiatan);
      if (!check.valid) {
        setErrorMsg(check.errors[0] || 'Rincian pos anggaran wajib lengkap dengan nominal >= 0 sebelum diajukan.');
        return;
      }
    }

    if (doc.status === 'AKTIF' && !doc.versi_kerja_id) {
      const rev = await rkaService.startRevision(
        doc.tahun_anggaran,
        alasanRevisi.trim() || 'Revisi RKA melalui editor versi kerja',
        user.id,
        user.name
      );
      if (!rev.success) {
        setErrorMsg(rev.message);
        return;
      }
    }

    const saveRes = await rkaService.saveDraftActivities(doc.tahun_anggaran, kegiatan, {
      alasanRevisi,
      actorName: user.name,
    });
    if (!saveRes.success) {
      setErrorMsg(saveRes.message);
      return;
    }

    if (submitOrApprove) {
      const actionRes = isKaprodi
        ? await rkaService.approveRka(doc.tahun_anggaran, user.id, user.name)
        : await rkaService.submitWorkingVersion(doc.tahun_anggaran, user.id, user.name);
      if (!actionRes.success) {
        setErrorMsg(actionRes.message);
        return;
      }
    }

    router.push(`/dashboard/rka/${doc.tahun_anggaran}`);
  };

  if (isLoading) {
    return <div className="p-8 text-center text-sm text-slate-400">Memuat editor versi kerja...</div>;
  }

  if (!canEditRka) {
    return (
      <div className="space-y-4">
        <Link
          href={`/dashboard/rka/${tahun || '2025'}`}
          className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium"
        >
          <ArrowLeft size={14} /> Kembali ke RKA {tahun || '2025'}
        </Link>
        <div className="card p-8 text-center space-y-2">
          <Lock className="mx-auto text-slate-400" size={28} />
          <h2 className="text-base font-bold text-slate-800">Akses Terbatas (Admin Prodi &amp; Kaprodi)</h2>
          <p className="text-xs text-slate-500">
            Hanya Admin Prodi dan Kaprodi yang dapat menyusun serta mengajukan versi kerja RKA.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Link
          href={`/dashboard/rka/${tahun || '2025'}`}
          className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium"
        >
          <ArrowLeft size={14} /> Kembali ke RKA {tahun || '2025'}
        </Link>
      </div>

      <PageHeader
        title={`Penyusunan Versi Kerja RKA ${tahun || '2025'}`}
        description="Penyusunan dan pengeditan draf pagu RKA. Total pagu dihitung otomatis dari seluruh pos anggaran."
        actions={
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs text-slate-500">
              Total Pagu Otomatis:{' '}
              <strong className="text-blue-700 font-mono text-sm">{formatRupiah(totalPagu)}</strong>
            </span>
            <button type="button" onClick={handleAddKegiatan} className="btn-primary text-xs px-3.5 py-2">
              <Plus size={14} /> Tambah Butir Kegiatan
            </button>
          </div>
        }
      />

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-start gap-2">
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <MotionCard index={0} interactive={false} className="card space-y-2">
        <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
          Alasan Revisi / Catatan Versi
        </label>
        <textarea
          rows={2}
          value={alasanRevisi}
          onChange={(e) => setAlasanRevisi(e.target.value)}
          placeholder="Tuliskan justifikasi perubahan kegiatan atau pos anggaran..."
          className="input-field text-xs resize-none"
        />
      </MotionCard>

      <div className="space-y-4">
        {kegiatan.length === 0 && (
          <div className="card p-8 text-center space-y-3">
            <p className="text-sm text-slate-500">Belum ada butir kegiatan pada draf RKA ini.</p>
            <button type="button" onClick={handleAddKegiatan} className="btn-primary text-xs px-4 py-2 mx-auto">
              <Plus size={14} /> Tambah Butir Kegiatan Pertama
            </button>
          </div>
        )}

        {kegiatan.map((k, idx) => (
          <RkaWorkingActivityCard
            key={k.id}
            activity={k}
            index={idx}
            onUpdateActivity={(patch) => handleUpdateKegiatan(k.id, patch)}
            onDeleteActivity={() => handleDeleteKegiatan(k.id)}
            onAddPos={() => handleAddPos(k.id)}
            onUpdatePos={(posId, patch) => handleUpdatePos(k.id, posId, patch)}
            onDeletePos={(posId) => handleDeletePos(k.id, posId)}
          />
        ))}
      </div>

      <MotionCard index={1} interactive={false} className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
        <div>
          <div className="text-xs text-slate-500">Total Akumulasi Pagu RKA (Otomatis):</div>
          <div className="text-xl font-bold text-blue-700 font-mono">{formatRupiah(totalPagu)}</div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleSaveAndRatify(false)}
            className="btn-secondary text-xs px-4 py-2"
          >
            Simpan Sebagai Draf
          </button>
          <button
            type="button"
            onClick={() => void handleSaveAndRatify(true)}
            className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5"
          >
            <CheckCircle2 size={14} /> {isKaprodi ? 'Sahkan & Aktifkan Versi' : 'Ajukan ke Kaprodi'}
          </button>
        </div>
      </MotionCard>
    </div>
  );
}
