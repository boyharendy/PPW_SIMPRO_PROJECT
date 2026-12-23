'use client';

import { useCallback, useEffect, useState } from 'react';
import { referenceService } from '@/lib/api/services/reference.service';
import { rkaService } from '@/lib/api/services/rka.service';
import { tripService } from '@/lib/api/services/trip.service';
import { useUser } from '@/lib/context';
import { resolveTripUserName } from '@/lib/trip-utils';
import { errorText } from '@/components/ui/LoadErrorNotice';
import { apiRequest } from '@/lib/api/client';
import { API_ENDPOINTS } from '@/lib/api/endpoints';
import type { BusinessTrip, RkaBudgetItem, RkaDocument } from '@/lib/types';

type TripPos = Pick<RkaBudgetItem, 'id' | 'kode_pos' | 'nama_pos' | 'sisa_anggaran'>;

function enrichTripNames(trips: BusinessTrip[], userNameMap: Record<string, string>): BusinessTrip[] {
  return trips.map((trip) => {
    const pengajuName = resolveTripUserName(
      trip.diajukan_oleh,
      trip.pengaju?.nama_lengkap,
      userNameMap
    );
    const pengaju =
      trip.pengaju?.nama_lengkap
        ? trip.pengaju
        : pengajuName && pengajuName !== '-' && pengajuName !== trip.diajukan_oleh
        ? {
            id: trip.diajukan_oleh,
            nama_lengkap: pengajuName,
            email: '',
            is_active: true,
            created_at: trip.created_at || '',
            updated_at: trip.updated_at || '',
          }
        : trip.pengaju;

    const participants = (trip.participants || []).map((participant) => {
      const explicitName =
        participant.user?.nama_lengkap ||
        (participant.user_id === trip.diajukan_oleh ? pengaju?.nama_lengkap : undefined);
      const resolvedName = resolveTripUserName(participant.user_id, explicitName, userNameMap);
      if (participant.user?.nama_lengkap || !resolvedName || resolvedName === '-' || resolvedName === participant.user_id) {
        return participant;
      }
      return {
        ...participant,
        user: {
          id: participant.user_id,
          nama_lengkap: resolvedName,
          email: '',
          is_active: true,
          created_at: trip.created_at || '',
          updated_at: trip.updated_at || '',
        },
      };
    });

    return {
      ...trip,
      pengaju,
      participants,
    };
  });
}

async function loadTripsAndBudgets(tripId: string | null | undefined, currentRole: string) {
  const fetchTrips = tripId
    ? tripService.getTripById(tripId).then((res) => [res.data])
    : tripService.getTrips().then((res) => res.data);
  const fetchBudgets =
    currentRole === 'ADMIN_PRODI' || currentRole === 'KAPRODI'
      ? rkaService.getRkaList().then((res) => res.data ?? [])
      : Promise.resolve([] as RkaDocument[]);
  const fetchLecturers = referenceService
    .getLecturers()
    .then((res) => res.data ?? []);

  // Pelaksana tidak dapat membuka dokumen RKA, jadi nama pos diambil dari daftar pos perjalanan.
  const fetchOptions =
    currentRole === 'ADMIN_PRODI' || currentRole === 'KAPRODI'
      ? Promise.resolve([] as TripPos[])
      : apiRequest<TripPos[]>(API_ENDPOINTS.TRIPS.BUDGET_OPTIONS).then((res) => res.data ?? []);

  const [tripResult, budgets, lecturerResult, optionResult] = await Promise.allSettled([
    fetchTrips,
    fetchBudgets,
    fetchLecturers,
    fetchOptions,
  ]);
  const posById = new Map((optionResult.status === 'fulfilled' ? optionResult.value : []).map((p) => [p.id, p]));

  const userNameMap: Record<string, string> = {};
  if (lecturerResult.status === 'fulfilled') {
    for (const lecturer of lecturerResult.value) {
      const name = (lecturer.nama_lengkap || lecturer.nama || '').trim();
      if (lecturer.id && name) {
        userNameMap[lecturer.id] = name;
      }
    }
  }

  const rawTrips = tripResult.status === 'fulfilled' ? tripResult.value : [];
  return {
    trips: enrichTripNames(rawTrips, userNameMap).map((trip) => {
      const pos = trip.rka_budget_item_id ? posById.get(trip.rka_budget_item_id) : undefined;
      return pos && !trip.budget_item ? { ...trip, budget_item: pos as RkaBudgetItem } : trip;
    }),
    rkaDocs: budgets.status === 'fulfilled' ? budgets.value : [],
    userNameMap,
    // Hanya kegagalan memuat perjalanan yang dilaporkan; data pendukung boleh kosong.
    error:
      tripResult.status === 'rejected'
        ? errorText(tripResult.reason, tripId ? 'Data perjalanan dinas gagal dimuat.' : 'Daftar perjalanan dinas gagal dimuat.')
        : null,
  };
}

export function useBusinessTrips(tripId?: string | null) {
  const { currentRole } = useUser();
  const [trips, setTrips] = useState<BusinessTrip[]>([]);
  const [rkaDocs, setRkaDocs] = useState<RkaDocument[]>([]);
  const [userNameMap, setUserNameMap] = useState<Record<string, string>>({});
  const [isLoading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const data = await loadTripsAndBudgets(tripId, currentRole);
    setTrips(data.trips);
    setRkaDocs(data.rkaDocs);
    setUserNameMap(data.userNameMap);
    setLoadError(data.error);
    setLoading(false);
  }, [tripId, currentRole]);

  useEffect(() => {
    let active = true;
    loadTripsAndBudgets(tripId, currentRole).then((data) => {
      if (!active) return;
      setTrips(data.trips);
      setRkaDocs(data.rkaDocs);
      setUserNameMap(data.userNameMap);
      setLoadError(data.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [tripId, currentRole]);

  return { trips, setTrips, rkaDocs, userNameMap, isLoading, loadError, reload };
}
