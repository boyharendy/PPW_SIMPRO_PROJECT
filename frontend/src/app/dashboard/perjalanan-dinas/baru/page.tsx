'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import PageHeader from '@/components/ui/PageHeader';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import TripInfoSection from '@/components/perjalanan-dinas/TripInfoSection';
import TripCostEstimateSection from '@/components/perjalanan-dinas/TripCostEstimateSection';
import TripDocumentUploadSection from '@/components/perjalanan-dinas/TripDocumentUploadSection';
import { useTripForm } from '@/components/perjalanan-dinas/useTripForm';
import { AlertCircle, AlertTriangle, Save, Send } from 'lucide-react';

function TripFormContent() {
  const searchParams = useSearchParams();
  const editId = searchParams.get('edit');

  const {
    router,
    currentRole,
    editingTrip,
    canEditTrip,
    isEditingSubmitted,
    dosenProfiles,
    rkaBudgetItems,
    errorMsg,
    pelaksanaId,
    setPelaksanaId,
    anggotaIds,
    toggleAnggota,
    tujuan,
    setTujuan,
    nomorSuratTugas,
    setNomorSuratTugas,
    maksud,
    setMaksud,
    tglBerangkat,
    setTglBerangkat,
    tglKembali,
    setTglKembali,
    sumberDana,
    setSumberDana,
    keteranganDana,
    setKeteranganDana,
    posRkaId,
    setPosRkaId,
    biaya,
    setBiaya,
    keteranganBiaya,
    setKeteranganBiaya,
    totalBiaya,
    showPosRka,
    selectedBudgetItem,
    sisaAnggaran,
    overBudget,
    tooSoon,
    isSubmitting,
    addLecturerOpen,
    setAddLecturerOpen,
    pendingDocs,
    setPendingDocs,
    handleSave,
  } = useTripForm(editId);

  const inputCls =
    'w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title={editingTrip ? 'Perbarui Pengajuan Perjalanan Dinas' : 'Pengajuan Perjalanan Dinas'}
        backHref={editingTrip ? `/dashboard/perjalanan-dinas/${editingTrip.id}` : '/dashboard/perjalanan-dinas'}
        backLabel={editingTrip ? 'Kembali ke Detail Perjalanan Dinas' : 'Kembali ke Daftar Perjalanan Dinas'}
        description={
          currentRole === 'ADMIN_PRODI'
            ? 'Buat atau lengkapi pengajuan perjalanan dinas dosen untuk diajukan ke Kaprodi.'
            : 'Isi formulir rencana perjalanan dinas dan rincian estimasi biaya.'
        }
      />

      {editingTrip && !canEditTrip && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="block">Pengajuan tidak dapat diedit pada status ini.</strong>
            <p className="mt-0.5">
              Edit pengajuan hanya tersedia untuk status Draf, Diajukan, atau Perlu Revisi.
            </p>
          </div>
        </div>
      )}

      {editingTrip?.status === 'PERLU_REVISI' && editingTrip.catatan_keputusan && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="block">Catatan Revisi dari Kaprodi:</strong>
            <p className="mt-0.5">{editingTrip.catatan_keputusan}</p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-start gap-2">
          <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-5">
          <TripInfoSection
            inputCls={inputCls}
            dosenProfiles={dosenProfiles}
            pelaksanaId={pelaksanaId}
            anggotaIds={anggotaIds}
            tujuan={tujuan}
            nomorSuratTugas={nomorSuratTugas}
            maksud={maksud}
            tglBerangkat={tglBerangkat}
            tglKembali={tglKembali}
            sumberDana={sumberDana}
            keteranganDana={keteranganDana}
            onChangeKeteranganDana={setKeteranganDana}
            showPosRka={showPosRka}
            posRkaId={posRkaId}
            rkaBudgetItems={rkaBudgetItems}
            onChangePelaksana={setPelaksanaId}
            onToggleAnggota={toggleAnggota}
            onChangeTujuan={setTujuan}
            onChangeNomorSuratTugas={setNomorSuratTugas}
            onChangeMaksud={setMaksud}
            onChangeTglBerangkat={setTglBerangkat}
            onChangeTglKembali={setTglKembali}
            onChangeSumberDana={setSumberDana}
            onChangePosRka={setPosRkaId}
            onAddLecturer={() => setAddLecturerOpen(true)}
          />

          <TripDocumentUploadSection
            pendingDocs={pendingDocs}
            existingProofs={editingTrip?.proofs}
            onAddDocs={(docs) => setPendingDocs((prev) => [...prev, ...docs])}
            onRemoveDoc={(docId) => setPendingDocs((prev) => prev.filter((d) => d.id !== docId))}
            onChangeDocCategory={(docId, kategori) =>
              setPendingDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, kategori } : d)))
            }
          />
        </div>

        <div className="xl:col-span-5 space-y-5">
          <TripCostEstimateSection
            biaya={biaya}
            keteranganBiaya={keteranganBiaya}
            onChangeBiaya={(key, val) => setBiaya((prev) => ({ ...prev, [key]: val }))}
            onChangeKeterangan={(key, val) =>
              setKeteranganBiaya((prev) => ({ ...prev, [key]: val }))
            }
            totalBiaya={totalBiaya}
            showPosRka={showPosRka}
            selectedBudgetItem={selectedBudgetItem}
            sisaAnggaran={sisaAnggaran}
            overBudget={overBudget}
            tooSoon={tooSoon}
          />

          {/* Actions */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => router.back()}
              className="btn-secondary text-sm px-4 py-2"
            >
              Batal
            </button>

            {canEditTrip && (
              isEditingSubmitted ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleSave('DIAJUKAN')}
                  className="btn-primary text-sm px-5 py-2 inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Save size={14} /> {isSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSave('DRAF')}
                    className="btn-secondary text-sm px-4 py-2 inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <Save size={14} /> Simpan Draf
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSave('DIAJUKAN')}
                    className="btn-primary text-sm px-5 py-2 inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <Send size={14} /> Ajukan ke Kaprodi
                  </button>
                </>
              )
            )}
          </div>
        </div>
      </div>

      <AddLecturerModal
        open={addLecturerOpen}
        onClose={() => setAddLecturerOpen(false)}
        title="Tambah Dosen / Pelaksana Perjalanan Dinas"
        onCreated={(lec) => {
          if (!pelaksanaId) setPelaksanaId(lec.id);
        }}
      />
    </div>
  );
}

export default function PengajuanPerjalananDinasPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-48 items-center justify-center text-sm text-slate-500">
          Memuat formulir perjalanan dinas...
        </div>
      }
    >
      <TripFormContent />
    </Suspense>
  );
}
