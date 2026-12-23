'use client';

import { useEffect, useState } from 'react';
import { surveyService } from '@/lib/api';
import { errorText } from '@/components/ui/LoadErrorNotice';
import type { SurveyRecap } from '@/lib/types/api';

const FALLBACK = 'Rekap kepuasan mitra gagal dimuat.';

/** Muat rekap instrumen terpilih; diulang saat peran aktif atau `reloadKey` berubah. */
export function useSurveyRecap(selectedId: string, activeRole: string, reloadKey: number) {
  const [recap, setRecap] = useState<SurveyRecap | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setLoading(true);
    });
    surveyService
      .getRecap(selectedId)
      .then((res) => {
        if (!active) return;
        setRecap(res.success && res.data ? res.data : null);
        setError(res.success ? null : res.message || FALLBACK);
      })
      .catch((err) => {
        if (!active) return;
        setRecap(null);
        setError(errorText(err, FALLBACK));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId, activeRole, reloadKey]);

  return { recap, loading, error };
}
