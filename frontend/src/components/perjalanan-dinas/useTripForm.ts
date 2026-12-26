'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { TRIP_COST_LABELS } from '@/components/perjalanan-dinas/TripCostEstimateSection';
import type { QueuedTripDocument } from '@/components/perjalanan-dinas/TripDocumentUploadSection';
import { tripService } from '@/lib/api';
import { apiClient } from '@/lib/api/client';
import { useUser } from '@/lib/context';
import { useLecturers } from '@/lib/hooks/useLecturers';
import { canUserEditTrip, isTripEditable } from '@/lib/trip-utils';
import { formFundingSource, splitFundingNote, withFundingNote } from '@/lib/trip-funding';
import { useBusinessTrips } from '@/lib/use-business-trips';
import type {
  BusinessTripCost,
  BusinessTripParticipant,
  TripCostComponent,
  TripFundingSource,
} from '@/lib/types';

export interface TripRkaBudgetOption {
  id: string;
  kode_pos: string;
  nama_pos: string;
  sisa_anggaran: number;
}

const EMPTY_COST_NOTES: Record<TripCostComponent, string> = {
  TRANSPORTASI: '',
  AKOMODASI: '',
  UANG_HARIAN: '',
  LAINNYA: '',
};

export function useTripForm(editId?: string | null) {
  const router = useRouter();
  const { user, currentRole } = useUser();
  const { trips, isLoading } = useBusinessTrips(editId);
  const dosenProfiles = useLecturers();

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rkaBudgetItems, setRkaBudgetItems] = useState<TripRkaBudgetOption[]>([]);

  useEffect(() => {
    let active = true;
    apiClient
      .get<TripRkaBudgetOption[]>('/trips/budget-options')
      .then((res) => {
        if (active) setRkaBudgetItems(res.data ?? []);
      })
      .catch(() => {
        if (active) setErrorMsg('Daftar pos RKA belum tersedia.');
      });
    return () => {
      active = false;
    };
  }, []);

  const editingTrip = useMemo(
    () => (editId ? trips.find((t) => t.id === editId) : undefined),
    [editId, trips]
  );

  const [pelaksanaId, setPelaksanaId] = useState('');
  const [anggotaIds, setAnggotaIds] = useState<string[]>([]);
  const [tujuan, setTujuan] = useState('');
  const [nomorSuratTugas, setNomorSuratTugas] = useState('');
  const [maksud, setMaksud] = useState('');
  const [tglBerangkat, setTglBerangkat] = useState('');
  const [tglKembali, setTglKembali] = useState('');
  const [sumberDana, setSumberDana] = useState<TripFundingSource | ''>('');
  const [keteranganDana, setKeteranganDana] = useState('');
  const [posRkaId, setPosRkaId] = useState('');
  const [biaya, setBiaya] = useState<Partial<Record<TripCostComponent, number>>>({});
  const [keteranganBiaya, setKeteranganBiaya] =
    useState<Record<TripCostComponent, string>>(EMPTY_COST_NOTES);

  const [initializedEditId, setInitializedEditId] = useState<string | null>(null);
  const [defaultLeadApplied, setDefaultLeadApplied] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addLecturerOpen, setAddLecturerOpen] = useState(false);
  const [pendingDocs, setPendingDocs] = useState<QueuedTripDocument[]>([]);

  if (!editId && !defaultLeadApplied && !pelaksanaId && currentRole === 'DOSEN' && dosenProfiles.length > 0) {
    const matched = dosenProfiles.find((p) => p.id === user.id) || dosenProfiles[0];
    if (matched) {
      setDefaultLeadApplied(true);
      setPelaksanaId(matched.id);
    }
  }

  if (editingTrip && initializedEditId !== editingTrip.id) {
    setInitializedEditId(editingTrip.id);
    const lead =
      editingTrip.participants?.find((p) => p.peran === 'KETUA_ROMBONGAN') ||
      editingTrip.participants?.[0];
    setPelaksanaId(lead?.user_id || editingTrip.diajukan_oleh || '');
    setAnggotaIds(
      (editingTrip.participants || [])
        .filter((p) => p.peran === 'ANGGOTA')
        .map((p) => p.user_id)
    );
    setTujuan(editingTrip.tujuan || '');
    setNomorSuratTugas(editingTrip.nomor_surat_tugas || '');
    const saved = splitFundingNote(editingTrip.maksud_kegiatan || '');
    setMaksud(saved.maksud);
    setTglBerangkat(editingTrip.tanggal_berangkat || '');
    setTglKembali(editingTrip.tanggal_kembali || '');
    const funding = formFundingSource(editingTrip.sumber_dana, saved.note);
    setSumberDana(funding.source);
    setKeteranganDana(funding.note);
    setPosRkaId(editingTrip.rka_budget_item_id || '');

    const nextBiaya: Partial<Record<TripCostComponent, number>> = {};
    const nextKet: Record<TripCostComponent, string> = { ...EMPTY_COST_NOTES };
    for (const c of editingTrip.costs || []) {
      nextBiaya[c.komponen] = c.estimasi_biaya ?? 0;
      nextKet[c.komponen] = c.keterangan || '';
    }
    setBiaya(nextBiaya);
    setKeteranganBiaya(nextKet);
  }

  const canEditTrip = !editingTrip || canUserEditTrip(editingTrip, user, currentRole);
  const isEditingSubmitted = editingTrip?.status === 'DIAJUKAN';

  const totalBiaya = useMemo(
    () => Object.values(biaya).reduce<number>((sum, value) => sum + (value ?? 0), 0),
    [biaya]
  );

  const showPosRka = sumberDana === 'RKA_PRODI';
  const selectedBudgetItem = useMemo(
    () => rkaBudgetItems.find((b) => b.id === posRkaId),
    [rkaBudgetItems, posRkaId]
  );
  const sisaAnggaran = selectedBudgetItem?.sisa_anggaran ?? 0;
  const overBudget = showPosRka && Boolean(selectedBudgetItem) && totalBiaya > sisaAnggaran;

  const tooSoon = useMemo(() => {
    if (!tglBerangkat) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const depart = new Date(tglBerangkat);
    depart.setHours(0, 0, 0, 0);
    return (depart.getTime() - today.getTime()) / (1000 * 60 * 60 * 24) < 3;
  }, [tglBerangkat]);

  const toggleAnggota = (id: string) => {
    setAnggotaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async (targetStatus: 'DRAF' | 'DIAJUKAN') => {
    setErrorMsg(null);

    if (editingTrip && !canEditTrip) {
      setErrorMsg(
        !isTripEditable(editingTrip)
          ? 'Pengajuan tidak dapat diubah karena statusnya sudah tidak lagi Draf, Diajukan, atau Perlu Revisi.'
          : 'Anda tidak memiliki wewenang untuk mengubah pengajuan perjalanan dinas ini.'
      );
      return;
    }

    if (!tujuan.trim() || !maksud.trim()) {
      setErrorMsg('Tujuan dan maksud kegiatan wajib diisi.');
      return;
    }

    const requireFullValidation = targetStatus === 'DIAJUKAN' || isEditingSubmitted;
    if (requireFullValidation) {
      if (!pelaksanaId) {
        setErrorMsg('Pelaksana utama perjalanan dinas wajib dipilih.');
        return;
      }
      if (!tglBerangkat || !tglKembali) {
        setErrorMsg('Tanggal berangkat dan tanggal kembali wajib diisi.');
        return;
      }
      if (new Date(tglKembali) < new Date(tglBerangkat)) {
        setErrorMsg('Tanggal kembali tidak boleh lebih awal dari tanggal berangkat.');
        return;
      }
      if (!sumberDana) {
        setErrorMsg('Sumber dana wajib dipilih sebelum mengajukan ke Kaprodi.');
        return;
      }
      if (sumberDana === 'LAINNYA' && !keteranganDana.trim()) {
        setErrorMsg('Jelaskan sumber dana lainnya, misalnya nama sponsor atau penyelenggara.');
        return;
      }
      if (sumberDana === 'RKA_PRODI' && !posRkaId) {
        setErrorMsg('Pos RKA wajib dipilih jika sumber dana berasal dari RKA Prodi.');
        return;
      }
      if (TRIP_COST_LABELS.some(({ key }) => biaya[key] === undefined || (biaya[key] ?? -1) < 0)) {
        setErrorMsg(
          'Isi seluruh 4 komponen biaya wajib (Transportasi, Akomodasi, Uang Harian, Lain-lain). Masukkan 0 bila tidak ada biaya.'
        );
        return;
      }
    }

    const tripId = editingTrip?.id || `trip-${Date.now()}`;
    const leadId = pelaksanaId || user.id;

    const participants: BusinessTripParticipant[] = [
      {
        id: `tp-${Date.now()}-lead`,
        trip_id: tripId,
        user_id: leadId,
        peran: 'KETUA_ROMBONGAN',
      },
      ...anggotaIds
        .filter((aid) => aid !== leadId)
        .map((aid, idx) => ({
          id: `tp-${Date.now()}-${idx}`,
          trip_id: tripId,
          user_id: aid,
          peran: 'ANGGOTA' as const,
        })),
    ];

    const costs: BusinessTripCost[] = TRIP_COST_LABELS.filter(
      ({ key }) => biaya[key] !== undefined
    ).map((item, idx) => ({
      id: `tc-${Date.now()}-${idx}`,
      trip_id: tripId,
      komponen: item.key,
      keterangan: keteranganBiaya[item.key]?.trim() || undefined,
      estimasi_biaya: biaya[item.key] || 0,
    }));

    setIsSubmitting(true);
    try {
      const payload = {
        diajukan_oleh: editingTrip?.diajukan_oleh || leadId,
        nomor_surat_tugas: nomorSuratTugas.trim() || undefined,
        tujuan: tujuan.trim(),
        maksud_kegiatan: withFundingNote(maksud, sumberDana === 'LAINNYA' ? keteranganDana : ''),
        tanggal_berangkat: tglBerangkat,
        tanggal_kembali: tglKembali,
        sumber_dana: (sumberDana || 'RKA_PRODI') as TripFundingSource,
        rka_budget_item_id: sumberDana === 'RKA_PRODI' ? posRkaId : undefined,
        status: isEditingSubmitted ? 'DIAJUKAN' : targetStatus,
        participants,
        costs,
        updated_at: new Date().toISOString(),
      };

      const docsToUpload = pendingDocs.map(({ file, kategori }) => ({ file, kategori }));
      if (editingTrip) {
        const submitAfterUpdate = !isEditingSubmitted && targetStatus === 'DIAJUKAN';
        await tripService.updateTrip(editingTrip.id, payload, docsToUpload, {
          submitAfterUpdate,
        });
        router.push(`/dashboard/perjalanan-dinas/${editingTrip.id}`);
        router.refresh();
      } else {
        await tripService.createTrip({ id: tripId, ...payload }, docsToUpload);
        router.push('/dashboard/perjalanan-dinas');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan rencana perjalanan dinas.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    router,
    currentRole,
    isLoading,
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
  };
}
