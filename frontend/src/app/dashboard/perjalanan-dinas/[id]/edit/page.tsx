'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertCircle, AlertTriangle, Save, Send } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import TripInfoSection from '@/components/perjalanan-dinas/TripInfoSection';
import TripCostEstimateSection from '@/components/perjalanan-dinas/TripCostEstimateSection';
import TripDocumentUploadSection from '@/components/perjalanan-dinas/TripDocumentUploadSection';
import { useTripForm } from '@/components/perjalanan-dinas/useTripForm';

export default function EditPerjalananDinasPage() {
  const { id } = useParams<{ id: string }>();
  const form = useTripForm(id);

  if (!form.editingTrip && form.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!form.editingTrip) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Perjalanan Dinas Tidak Ditemukan"
          backHref="/dashboard/perjalanan-dinas"
          backLabel="Kembali ke Daftar Perjalanan Dinas"
        />
        <div className="card text-center py-12">
          <p className="text-sm font-semibold text-slate-800">
            Data pengajuan perjalanan dinas tidak ditemukan.
          </p>
        </div>
      </div>
    );
  }

  if (!form.canEditTrip) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Edit Pengajuan Tidak Tersedia"
          description={`Perjalanan dinas ke ${form.editingTrip.tujuan}`}
          backHref={`/dashboard/perjalanan-dinas/${form.editingTrip.id}`}
          backLabel="Kembali ke Detail Perjalanan Dinas"
          badge={<StatusBadge status={form.editingTrip.status} size="sm" />}
        />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Pengajuan ini tidak dapat diedit.</p>
              <p className="text-xs text-amber-800 mt-1">
                Edit pengajuan hanya diizinkan saat status masih Draf, Diajukan, atau Perlu Revisi.
              </p>
            </div>
          </div>
          <div>
            <Link
              href={`/dashboard/perjalanan-dinas/${form.editingTrip.id}`}
              className="btn-secondary text-xs px-4 py-2 inline-flex items-center"
            >
              Kembali ke Detail Perjalanan Dinas
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const inputCls =
    'w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title="Edit Pengajuan Perjalanan Dinas"
        description={`Perbarui rincian pengajuan perjalanan dinas ke ${form.editingTrip.tujuan}.`}
        backHref={`/dashboard/perjalanan-dinas/${form.editingTrip.id}`}
        backLabel="Kembali ke Detail Perjalanan Dinas"
        badge={<StatusBadge status={form.editingTrip.status} size="sm" />}
      />

      {form.editingTrip.status === 'PERLU_REVISI' && form.editingTrip.catatan_keputusan && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="block">Catatan Revisi dari Kaprodi:</strong>
            <p className="mt-0.5">{form.editingTrip.catatan_keputusan}</p>
          </div>
        </div>
      )}

      {form.errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-start gap-2">
          <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
          <span>{form.errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-5">
          <TripInfoSection
            inputCls={inputCls}
            dosenProfiles={form.dosenProfiles}
            pelaksanaId={form.pelaksanaId}
            anggotaIds={form.anggotaIds}
            tujuan={form.tujuan}
            nomorSuratTugas={form.nomorSuratTugas}
            maksud={form.maksud}
            tglBerangkat={form.tglBerangkat}
            tglKembali={form.tglKembali}
            sumberDana={form.sumberDana}
            keteranganDana={form.keteranganDana}
            onChangeKeteranganDana={form.setKeteranganDana}
            showPosRka={form.showPosRka}
            posRkaId={form.posRkaId}
            rkaBudgetItems={form.rkaBudgetItems}
            onChangePelaksana={form.setPelaksanaId}
            onToggleAnggota={form.toggleAnggota}
            onChangeTujuan={form.setTujuan}
            onChangeNomorSuratTugas={form.setNomorSuratTugas}
            onChangeMaksud={form.setMaksud}
            onChangeTglBerangkat={form.setTglBerangkat}
            onChangeTglKembali={form.setTglKembali}
            onChangeSumberDana={form.setSumberDana}
            onChangePosRka={form.setPosRkaId}
            onAddLecturer={() => form.setAddLecturerOpen(true)}
          />

          <TripDocumentUploadSection
            pendingDocs={form.pendingDocs}
            existingProofs={form.editingTrip.proofs}
            onAddDocs={(docs) => form.setPendingDocs((prev) => [...prev, ...docs])}
            onRemoveDoc={(docId) =>
              form.setPendingDocs((prev) => prev.filter((d) => d.id !== docId))
            }
            onChangeDocCategory={(docId, kategori) =>
              form.setPendingDocs((prev) =>
                prev.map((d) => (d.id === docId ? { ...d, kategori } : d))
              )
            }
          />
        </div>

        <div className="xl:col-span-5 space-y-5">
          <TripCostEstimateSection
            biaya={form.biaya}
            keteranganBiaya={form.keteranganBiaya}
            onChangeBiaya={(key, val) => form.setBiaya((prev) => ({ ...prev, [key]: val }))}
            onChangeKeterangan={(key, val) =>
              form.setKeteranganBiaya((prev) => ({ ...prev, [key]: val }))
            }
            totalBiaya={form.totalBiaya}
            showPosRka={form.showPosRka}
            selectedBudgetItem={form.selectedBudgetItem}
            sisaAnggaran={form.sisaAnggaran}
            overBudget={form.overBudget}
            tooSoon={form.tooSoon}
          />

          {/* Actions */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-end gap-2.5">
            <Link
              href={`/dashboard/perjalanan-dinas/${form.editingTrip.id}`}
              className="btn-secondary text-sm px-4 py-2"
            >
              Batal
            </Link>

            {form.isEditingSubmitted ? (
              <button
                type="button"
                disabled={form.isSubmitting}
                onClick={() => form.handleSave('DIAJUKAN')}
                className="btn-primary text-sm px-5 py-2 inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Save size={14} /> {form.isSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={form.isSubmitting}
                  onClick={() => form.handleSave('DRAF')}
                  className="btn-secondary text-sm px-4 py-2 inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Save size={14} /> Simpan Draf
                </button>
                <button
                  type="button"
                  disabled={form.isSubmitting}
                  onClick={() => form.handleSave('DIAJUKAN')}
                  className="btn-primary text-sm px-5 py-2 inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Send size={14} />{' '}
                  {form.editingTrip.status === 'PERLU_REVISI'
                    ? 'Simpan & Ajukan Ulang'
                    : 'Ajukan ke Kaprodi'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <AddLecturerModal
        open={form.addLecturerOpen}
        onClose={() => form.setAddLecturerOpen(false)}
        title="Tambah Dosen / Pelaksana Perjalanan Dinas"
        onCreated={(lec) => {
          if (!form.pelaksanaId) form.setPelaksanaId(lec.id);
        }}
      />
    </div>
  );
}
