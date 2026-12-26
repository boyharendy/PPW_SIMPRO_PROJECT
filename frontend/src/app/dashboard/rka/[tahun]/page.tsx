'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  CheckCircle2,
  Edit3,
  FilePlus,
  Plus,
  Send,
  XCircle,
} from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import ConfirmButton from '@/components/ui/ConfirmButton';
import RkaMetadataModal from '@/components/rka/RkaMetadataModal';
import RkaActivityFormModal from '@/components/rka/RkaActivityFormModal';
import RkaVersionHistoryModal from '@/components/rka/RkaVersionHistoryModal';
import RkaActivityList from '@/components/rka/RkaActivityList';
import RkaDetailStatusSection from '@/components/rka/RkaDetailStatusSection';
import RkaVersionSummarySection, {
  RkaMonitoringLinks,
  RkaNotFoundState,
  RkaVersionToolbar,
} from '@/components/rka/RkaVersionSummarySection';
import { rkaService } from '@/lib/api';
import { useUser } from '@/lib/context';
import {
  canEditRkaMetadata,
  getVersionSnapshot,
  isRkaWorkingVersionEditable,
  validateRkaForApproval,
  withRealizedAmounts,
} from '@/lib/rka-utils';
import type { RkaActivity, RkaDocument } from '@/lib/types';

export default function Page() {
  const { tahun } = useParams<{ tahun: string }>();
  const { user, currentRole } = useUser();
  const isKaprodi = currentRole === 'KAPRODI';
  const canEditRka = isKaprodi || currentRole === 'ADMIN_PRODI';

  const [doc, setDoc] = useState<RkaDocument | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<RkaActivity | null>(null);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [metadataModalOpen, setMetadataModalOpen] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await rkaService.getRkaByYear(tahun);
      if (res.data) {
        setDoc(res.data);
        setSelectedVersionNum((prev) => {
          if (prev !== null && (res.data?.versions || []).some((v) => v.nomor_versi === prev)) {
            return prev;
          }
          const working = (res.data?.versions || []).find(
            (v) => v.id === res.data?.versi_kerja_id || isRkaWorkingVersionEditable(v)
          );
          if (working) return working.nomor_versi;
          const active = (res.data?.versions || []).find(
            (v) => v.id === res.data?.versi_aktif_id || v.status === 'DISETUJUI'
          );
          return active?.nomor_versi ?? (res.data?.versions?.[0]?.nomor_versi ?? 1);
        });
      } else {
        setDoc(null);
      }
    } catch {
      setDoc(null);
    } finally {
      setIsLoading(false);
    }
  }, [tahun]);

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

  const versions = useMemo(
    () => [...(doc?.versions || [])].sort((a, b) => b.nomor_versi - a.nomor_versi),
    [doc?.versions]
  );

  const workingVersion = useMemo(
    () =>
      versions.find(
        (v) => v.id === doc?.versi_kerja_id || isRkaWorkingVersionEditable(v)
      ),
    [versions, doc?.versi_kerja_id]
  );

  const activeVersion = useMemo(
    () =>
      versions.find((v) => v.id === doc?.versi_aktif_id) ||
      versions.find((v) => v.status === 'DISETUJUI') ||
      versions[0],
    [versions, doc?.versi_aktif_id]
  );

  const selectedVersion = useMemo(
    () => versions.find((v) => v.nomor_versi === selectedVersionNum) || activeVersion || workingVersion,
    [versions, selectedVersionNum, activeVersion, workingVersion]
  );

  const isViewingEditableVersion = useMemo(() => {
    if (!doc || !canEditRka) return false;
    if (doc.status === 'DITUTUP' || doc.status === 'ARSIP') return false;
    if (doc.status === 'DRAF') {
      return !selectedVersion || isRkaWorkingVersionEditable(selectedVersion) || selectedVersion.id === workingVersion?.id;
    }
    return Boolean(
      workingVersion &&
        selectedVersion?.id === workingVersion.id &&
        isRkaWorkingVersionEditable(workingVersion)
    );
  }, [doc, canEditRka, selectedVersion, workingVersion]);

  const canEditMetadata = useMemo(
    () => canEditRkaMetadata(doc, currentRole),
    [doc, currentRole]
  );

  const displayedActivities: RkaActivity[] = useMemo(() => {
    if (!doc) return [];
    if (!selectedVersion) return doc.activities || [];
    if (selectedVersion.id === activeVersion?.id && doc.status === 'AKTIF') {
      return doc.activities || [];
    }
    if (selectedVersion.id === doc.versi_kerja_id || isRkaWorkingVersionEditable(selectedVersion)) {
      const draftActs = selectedVersion.draft_payload?.activities as RkaActivity[] | undefined;
      return withRealizedAmounts(draftActs || [], doc.activities || []);
    }
    return getVersionSnapshot(doc, selectedVersion).activities || [];
  }, [doc, selectedVersion, activeVersion]);

  const validation = useMemo(
    () => validateRkaForApproval(displayedActivities, doc?.tahun_anggaran),
    [displayedActivities, doc?.tahun_anggaran]
  );

  const toggleExpand = (actId: string) => {
    setExpandedIds((prev) => ({ ...prev, [actId]: !prev[actId] }));
  };

  const handleSaveActivity = async (savedActivity: RkaActivity) => {
    if (!doc || !isViewingEditableVersion) return;
    const exists = displayedActivities.some((a) => a.id === savedActivity.id);
    const nextList = exists
      ? displayedActivities.map((a) => (a.id === savedActivity.id ? savedActivity : a))
      : [...displayedActivities, savedActivity];

    const res = await rkaService.saveDraftActivities(doc.tahun_anggaran, nextList, {
      actorName: user.name,
      summary: `${exists ? 'Memperbarui' : 'Menambahkan'} butir kegiatan "${savedActivity.kode_kegiatan} — ${savedActivity.nama_kegiatan}".`,
    });
    if (res.success && res.data) {
      setDoc(res.data);
      setExpandedIds((prev) => ({ ...prev, [savedActivity.id]: true }));
      setBannerMessage({ tone: 'success', text: res.message });
    } else {
      setBannerMessage({ tone: 'error', text: res.message });
    }
  };

  const handleDeleteActivity = async (act: RkaActivity) => {
    if (!doc || !isViewingEditableVersion) return;
    const nextList = displayedActivities.filter((a) => a.id !== act.id);
    const res = await rkaService.saveDraftActivities(doc.tahun_anggaran, nextList, {
      actorName: user.name,
      summary: `Menghapus butir kegiatan "${act.kode_kegiatan} — ${act.nama_kegiatan}".`,
    });
    if (res.success && res.data) {
      setDoc(res.data);
      setBannerMessage({ tone: 'success', text: `Kegiatan ${act.kode_kegiatan} dihapus dari draf.` });
    }
  };

  const handleApproveRka = async () => {
    if (!doc || !isKaprodi) return;
    const check = validateRkaForApproval(displayedActivities, doc.tahun_anggaran);
    if (!check.valid) {
      setBannerMessage({ tone: 'error', text: check.errors.join(' ') });
      return;
    }

    const res = await rkaService.approveRka(doc.tahun_anggaran, user.id, user.name);
    if (res.success && res.data) {
      setDoc(res.data);
      const nextActive = (res.data.versions || []).find((v) => v.id === res.data?.versi_aktif_id);
      if (nextActive) setSelectedVersionNum(nextActive.nomor_versi);
      setBannerMessage({ tone: 'success', text: res.message });
    } else {
      setBannerMessage({ tone: 'error', text: res.message });
    }
  };

  const handleSubmitVersion = async () => {
    if (!doc) return;
    if (!validation.valid) return setBannerMessage({ tone: 'error', text: validation.errors.join(' ') });
    const res = await rkaService.submitWorkingVersion(doc.tahun_anggaran, user.id, user.name);
    if (res.success && res.data) setDoc(res.data);
    setBannerMessage({ tone: res.success ? 'success' : 'error', text: res.message });
  };

  const handleStartRevision = async (alasan: string) => {
    if (!doc || !canEditRka) return;
    const res = await rkaService.startRevision(doc.tahun_anggaran, alasan, user.id, user.name);
    if (res.success && res.data) {
      setDoc(res.data);
      const draftVer = (res.data.versions || []).find((v) => v.id === res.data?.versi_kerja_id);
      if (draftVer) setSelectedVersionNum(draftVer.nomor_versi);
      setRevisionModalOpen(false);
      setBannerMessage({ tone: 'success', text: res.message });
    } else {
      setBannerMessage({ tone: 'error', text: res.message });
    }
  };

  const handleCancelRevision = async () => {
    if (!doc || !canEditRka) return;
    const res = await rkaService.cancelRevision(doc.tahun_anggaran, user.name);
    if (res.success && res.data) {
      setDoc(res.data);
      const actVer = (res.data.versions || []).find((v) => v.id === res.data?.versi_aktif_id);
      if (actVer) setSelectedVersionNum(actVer.nomor_versi);
      setBannerMessage({ tone: 'success', text: res.message });
    }
  };

  const handleCloseRka = async () => {
    if (!doc || !isKaprodi) return;
    const res = await rkaService.closeRka(doc.tahun_anggaran, user.id, user.name);
    if (res.success && res.data) {
      setDoc(res.data);
      setBannerMessage({ tone: 'success', text: res.message });
    } else {
      setBannerMessage({ tone: 'error', text: res.message });
    }
  };

  const handleSaveMetadata = async (payload: { judul: string; catatan_revisi: string }) => {
    if (!doc || !canEditMetadata) return;
    try {
      const res = await rkaService.updateRkaMetadata(doc.tahun_anggaran, { ...payload, actorName: user.name, actorRole: currentRole });
      if (res.success && res.data) {
        setDoc(res.data);
        setMetadataModalOpen(false);
        setBannerMessage({ tone: 'success', text: res.message });
      } else {
        setBannerMessage({ tone: 'error', text: res.message });
      }
    } catch (err) {
      setBannerMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Gagal memperbarui metadata dokumen RKA.' });
    }
  };

  if (isLoading) {
    return <div className="p-8 text-center text-sm text-slate-400">Memuat detail RKA...</div>;
  }

  if (!doc) {
    return <RkaNotFoundState tahun={tahun} />;
  }

  const isViewingArchivedSnapshot =
    Boolean(selectedVersion) && selectedVersion?.status === 'DIGANTIKAN';
  const isLockedActive =
    doc.status === 'AKTIF' && !workingVersion && !isViewingArchivedSnapshot;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${doc.judul}`}
        description={`Tahun Anggaran ${doc.tahun_anggaran} • Total pagu dihitung otomatis dari seluruh pos anggaran kegiatan.`}
        backHref="/dashboard/rka"
        backLabel="Kembali ke Daftar Dokumen RKA"
        actionsBelow
        actions={
          <div className="flex items-center justify-between gap-2 flex-wrap w-full">
            <div className="flex items-center gap-2 flex-wrap">
              {canEditMetadata && (
                <button
                  type="button"
                  onClick={() => setMetadataModalOpen(true)}
                  className="btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5"
                >
                  <Edit3 size={14} /> Edit Judul &amp; Metadata
                </button>
              )}
              {canEditRka && isViewingEditableVersion && (
                <>
                  <button
                    type="button"
                    onClick={() => { setEditingActivity(null); setActivityModalOpen(true); }}
                    className="btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5"
                  >
                    <Plus size={14} /> Tambah Butir Kegiatan
                  </button>
                  {doc.status === 'AKTIF' && workingVersion && (
                    <ConfirmButton title="Batalkan Revisi" confirmLabel="Batalkan Revisi" onConfirm={handleCancelRevision}
                      description="Seluruh perubahan pada draf revisi ini dibuang dan RKA kembali ke versi yang berlaku."
                      className="btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5 text-rose-700 border-rose-200 hover:bg-rose-50">
                      <XCircle size={14} /> Batalkan Revisi
                    </ConfirmButton>
                  )}
                  {!isKaprodi && workingVersion?.status !== 'DIAJUKAN' && (
                    <button
                      type="button"
                      onClick={() => void handleSubmitVersion()}
                      className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5"
                    >
                      <Send size={14} /> Ajukan ke Kaprodi
                    </button>
                  )}
                  {isKaprodi && (
                    <ConfirmButton title="Sahkan RKA" confirmLabel="Sahkan" onConfirm={handleApproveRka}
                      description="Setelah disahkan, kegiatan dan pagu hanya dapat diubah melalui revisi baru."
                      className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5">
                      <CheckCircle2 size={14} />
                      {doc.status === 'DRAF' ? 'Sahkan RKA' : `Sahkan Revisi v${workingVersion?.nomor_versi}`}
                    </ConfirmButton>
                  )}
                </>
              )}

              {canEditRka && isLockedActive && (
                <button
                  type="button"
                  onClick={() => setRevisionModalOpen(true)}
                  className="btn-primary text-xs px-4 py-2 inline-flex items-center gap-1.5"
                >
                  <FilePlus size={14} /> Buat Revisi RKA
                </button>
              )}

              {isKaprodi && isLockedActive && (
                <ConfirmButton title="Tutup RKA" confirmLabel="Tutup RKA" onConfirm={handleCloseRka}
                  description="RKA yang ditutup menjadi baca-saja: tidak bisa direvisi maupun menerima realisasi baru."
                  className="btn-secondary text-xs px-3 py-2 text-rose-700 border-rose-200 hover:bg-rose-50">
                  Tutup RKA
                </ConfirmButton>
              )}

              <RkaMonitoringLinks tahun={doc.tahun_anggaran} />
            </div>
            <RkaVersionToolbar
              versions={versions}
              selectedVersionNumber={selectedVersion?.nomor_versi}
              onSelectVersion={setSelectedVersionNum}
              onOpenHistory={() => setHistoryModalOpen(true)}
            />
          </div>
        }
      />

      <RkaDetailStatusSection
        bannerMessage={bannerMessage}
        onDismissBanner={() => setBannerMessage(null)}
        isViewingArchivedSnapshot={isViewingArchivedSnapshot}
        isLockedActive={isLockedActive}
        isKaprodi={isKaprodi}
        isViewingEditableVersion={isViewingEditableVersion}
        validation={validation}
        selectedVersion={selectedVersion}
        activeVersion={activeVersion}
        onSelectVersion={setSelectedVersionNum}
      />

      <RkaActivityList
        activities={displayedActivities}
        expandedIds={expandedIds}
        onToggleExpand={toggleExpand}
        isViewingEditableVersion={isViewingEditableVersion}
        isViewingArchivedSnapshot={isViewingArchivedSnapshot}
        onAddActivity={() => {
          setEditingActivity(null);
          setActivityModalOpen(true);
        }}
        onEditActivity={(act) => {
          setEditingActivity(act);
          setActivityModalOpen(true);
        }}
        onDeleteActivity={handleDeleteActivity}
      />

      <RkaVersionSummarySection
        versions={versions}
        selectedVersionNumber={selectedVersion?.nomor_versi}
        onSelectVersion={setSelectedVersionNum}
        onOpenHistory={() => setHistoryModalOpen(true)}
        isKaprodi={canEditRka}
        tahunAnggaran={doc.tahun_anggaran}
        revisionModalOpen={revisionModalOpen}
        onCloseRevisionModal={() => setRevisionModalOpen(false)}
        onSubmitRevision={handleStartRevision}
      />

      {canEditRka && (
        <RkaActivityFormModal
          open={activityModalOpen}
          onClose={() => setActivityModalOpen(false)}
          onSave={handleSaveActivity}
          rkaId={doc.id}
          tahun={doc.tahun_anggaran}
          initialActivity={editingActivity}
          nextIndex={displayedActivities.length + 1}
        />
      )}

      <RkaVersionHistoryModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        doc={doc}
        selectedVersionNumber={selectedVersion?.nomor_versi ?? 1}
        onSelectVersion={(num) => setSelectedVersionNum(num)}
      />

      {canEditMetadata && (
        <RkaMetadataModal
          open={metadataModalOpen}
          tahunAnggaran={doc.tahun_anggaran}
          initialJudul={doc.judul || ''}
          initialCatatan={workingVersion?.alasan_revisi || ''}
          onClose={() => setMetadataModalOpen(false)}
          onSubmit={handleSaveMetadata}
        />
      )}
    </div>
  );
}
