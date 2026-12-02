'use client';

import { useCallback, useEffect, useState } from 'react';
import { rkaService } from '@/lib/api/services/rka.service';
import { tripService } from '@/lib/api/services/trip.service';
import { useUser } from '@/lib/context';
import type { BusinessTrip, RkaDocument } from '@/lib/types';

async function loadTripsAndBudgets(tripId: string | null | undefined, currentRole: string) {
  const fetchTrips = tripId
    ? tripService.getTripById(tripId).then((res) => [res.data])
    : tripService.getTrips().then((res) => res.data);
  const fetchBudgets =
    currentRole === 'ADMIN_PRODI' || currentRole === 'KAPRODI'
      ? rkaService.getRkaList().then((res) => res.data ?? [])
      : Promise.resolve([] as RkaDocument[]);

  const [tripResult, budgets] = await Promise.allSettled([fetchTrips, fetchBudgets]);
  return {
    trips: tripResult.status === 'fulfilled' ? tripResult.value : [],
    rkaDocs: budgets.status === 'fulfilled' ? budgets.value : [],
  };
}

export function useBusinessTrips(tripId?: string | null) {
  const { currentRole } = useUser();
  const [trips, setTrips] = useState<BusinessTrip[]>([]);
  const [rkaDocs, setRkaDocs] = useState<RkaDocument[]>([]);
  const [isLoading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const data = await loadTripsAndBudgets(tripId, currentRole);
    setTrips(data.trips);
    setRkaDocs(data.rkaDocs);
    setLoading(false);
  }, [tripId, currentRole]);

  useEffect(() => {
    let active = true;
    loadTripsAndBudgets(tripId, currentRole).then((data) => {
      if (!active) return;
      setTrips(data.trips);
      setRkaDocs(data.rkaDocs);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [tripId, currentRole]);

  return { trips, setTrips, rkaDocs, isLoading, reload };
}
