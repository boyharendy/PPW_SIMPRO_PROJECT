'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, FileText, Eye, AlertCircle, CheckCircle2, Receipt, BarChart3 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import LoadErrorNotice, { ensureOk, errorText } from '@/components/ui/LoadErrorNotice';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import { rkaService } from '@/lib/api';
import { useUser } from '@/lib/context';
import type { RkaDocument } from '@/lib/types';
import { formatRupiah } from '@/lib/utils';
import MotionCard from '@/components/motion/MotionCard';

const TITLE_PREFIX = 'RKA Program Studi Sistem Informasi TA ';

export default function Page() {
  const router = useRouter();
  const { user, currentRole } = useUser();
  const isKaprodi = currentRole === 'KAPRODI';
  const isAdminProdi = currentRole === 'ADMIN_PRODI';
  const canManageRka = isKaprodi || isAdminProdi;

  const [docs, setDocs] = useState<RkaDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [tahunBaru, setTahunBaru] = useState(String(new Date().getFullYear() + 1));
  const [judulBaru, setJudulBaru] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = ensureOk(await rkaService.getRkaList());
      if (res.data) setDocs(res.data);
      setLoadError(null);
    } catch (err) {
      setDocs([]);
      setLoadError(errorText(err, 'Daftar dokumen RKA gagal dimuat.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => { void loadData(); });
    const handleSync = () => { void loadData(); };
    window.addEventListener('storage', handleSync);
    window.addEventListener('simpro_storage_change', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('simpro_storage_change', handleSync);
    };
  }, [loadData]);

  const yearChoices = [new Date().getFullYear(), new Date().getFullYear() + 1];
  const pickYear = (year: number | string) => {
    setTahunBaru(String(year));
    setJudulBaru((prev) => (!prev || prev.startsWith(TITLE_PREFIX) ? `${TITLE_PREFIX}${year}` : prev));
  };

  const handleOpenCreateModal = () => {
    // Tahun ini lebih dulu; bila RKA-nya sudah ada, tawarkan tahun kosong berikutnya.
    let year = yearChoices[0];
    while (docs.some((d) => Number(d.tahun_anggaran) === year)) year += 1;
    pickYear(year);
    setFormError(null);
    setShowModal(true);
  };

  const handleCreateRka = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRka) return;
    setFormError(null);

    const tahunNum = Number(tahunBaru);
    if (!tahunNum || tahunNum < 2020 || tahunNum > 2100) {
      setFormError('Masukkan tahun anggaran yang valid (2020–2100).');
      return;
    }
    if (!judulBaru.trim()) {
      setFormError('Judul dokumen RKA wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await rkaService.createRka({
        tahun_anggaran: tahunNum,
        judul: judulBaru.trim(),
        dibuat_oleh: user.id,
        actorName: user.name,
      });
      if (!res.success) {
        setFormError(res.message);
        return;
      }
      setShowModal(false);
      await loadData();
      router.push(`/dashboard/rka/${tahunNum}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat dokumen RKA.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: DataTableColumn<RkaDocument>[] = [
    {
      key: 'tahun_anggaran',
      header: 'Tahun Anggaran',
      render: (row) => (
        <span className="font-semibold text-slate-800">{row.tahun_anggaran}</span>
      ),
    },
    {
      key: 'judul',
      header: 'Judul',
      render: (row) => (
        <div className="flex items-center gap-2">
          <FileText size={15} className="text-blue-500 shrink-0" />
          <div>
            <span className="text-sm text-slate-700 font-medium block">{row.judul}</span>
            <span className="text-[11px] text-slate-400">
              {(row.activities || []).length} Butir Kegiatan
              {row.total_realisasi ? ` • Serapan ${row.persentase_serapan ?? 0}%` : ''}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'total_anggaran',
      header: 'Total Pagu',
      className: 'text-right',
      render: (row) => (
        <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
          {formatRupiah(row.total_anggaran)}
        </span>
      ),
    },
    {
      key: 'versi_aktif',
      header: 'Versi Aktif',
      render: (row) => {
        const activeVer =
          (row.versions || []).find((v) => v.id === row.versi_aktif_id) ||
          (row.versions || []).find((v) => v.status === 'DISETUJUI') ||
          (row.versions || [])[0];
        const workingVer = (row.versions || []).find(
          (v) => v.status === 'DRAF' && v.id !== activeVer?.id
        );
        return (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-mono text-xs font-semibold border border-blue-200 tabular-nums">
              v{activeVer?.nomor_versi ?? 1}
            </span>
            {workingVer && (
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 tabular-nums">
                Revisi v{workingVer.nomor_versi}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (row) => {
        // Draf RKA baru, atau revisi RKA aktif yang sudah diajukan Admin Prodi.
        const needsApproval =
          row.status === 'DRAF' || (row.versions || []).some((v) => v.status === 'DIAJUKAN');
        return (
          <div className="flex items-center justify-end gap-1.5 flex-wrap xl:flex-nowrap">
            {isAdminProdi && row.status === 'AKTIF' && (
              <button
                type="button"
                onClick={() => router.push(`/dashboard/rka/${row.tahun_anggaran}/realisasi`)}
                className="btn-secondary text-xs px-3 py-1.5"
              >
                <Receipt size={13} aria-hidden="true" /> Catat Realisasi
              </button>
            )}
            {isKaprodi && row.status === 'AKTIF' && (
              <button
                type="button"
                onClick={() => router.push(`/dashboard/rka/${row.tahun_anggaran}/serapan`)}
                className="btn-secondary text-xs px-3 py-1.5"
              >
                <BarChart3 size={13} aria-hidden="true" /> Monitoring Serapan
              </button>
            )}
            {isKaprodi && needsApproval && (
              <button
                type="button"
                onClick={() => router.push(`/dashboard/rka/${row.tahun_anggaran}`)}
                className="btn-primary text-xs px-3 py-1.5"
              >
                <CheckCircle2 size={13} aria-hidden="true" /> Tinjau &amp; Sahkan
              </button>
            )}
            <button
              type="button"
              onClick={() => router.push(`/dashboard/rka/${row.tahun_anggaran}`)}
              className="btn-secondary text-xs px-3 py-1.5"
            >
              <Eye size={14} aria-hidden="true" /> Buka Rincian
            </button>
          </div>
        );
      },
    },
  ];


  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Rencana Kerja & Anggaran (RKA)"
        description={
          isKaprodi
            ? 'Tinjau, sahkan draf/revisi RKA, serta pantau tingkat serapan anggaran program studi per tahun anggaran.'
            : 'Susun draf RKA tahunan, kelola rincian pos kegiatan, dan catat pembukuan realisasi belanja program studi.'
        }
        actions={
          canManageRka ? (
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="btn-primary text-sm w-full sm:w-auto"
            >
              <Plus size={16} aria-hidden="true" /> Buat RKA Tahun Baru
            </button>
          ) : undefined
        }
      />

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => void loadData()} />}

      <MotionCard index={0} interactive={false} className="card">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-400">Memuat daftar dokumen RKA…</div>
        ) : (
          <DataTable
            columns={columns}
            data={docs}
            onRowClick={(row) => router.push(`/dashboard/rka/${row.tahun_anggaran}`)}
            emptyMessage={loadError ? 'Data belum dapat ditampilkan.' : 'Belum ada dokumen RKA'}
          />
        )}
      </MotionCard>

      {canManageRka && (
        <Modal
          open={showModal}
          onClose={() => setShowModal(false)}
          title="Buat RKA Tahun Baru (Draf)"
        >
          <form onSubmit={handleCreateRka} className="space-y-4">
            {formError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="label">
                Tahun Anggaran <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={2020}
                max={2100}
                value={tahunBaru}
                onChange={(e) => pickYear(e.target.value)}
                placeholder={`Contoh: ${yearChoices[0]}`}
                className="input-field tabular-nums"
                required
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {yearChoices.map((y, i) => {
                  const taken = docs.some((d) => Number(d.tahun_anggaran) === y);
                  return (
                    <button
                      key={y}
                      type="button"
                      disabled={taken}
                      onClick={() => pickYear(y)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                        tahunBaru === String(y) ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {i === 0 ? 'Tahun ini' : 'Tahun depan'} ({y}){taken ? ' sudah ada' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="label">
                Judul RKA <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={judulBaru}
                onChange={(e) => setJudulBaru(e.target.value)}
                placeholder={`Contoh: ${TITLE_PREFIX}${yearChoices[0]}`}
                className="input-field"
                required
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="btn-secondary text-sm"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-primary text-sm"
              >
                {isSubmitting ? 'Menyimpan…' : 'Buat Draf & Susun Kegiatan'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
