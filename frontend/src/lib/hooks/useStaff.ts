'use client';

import { useEffect, useState } from 'react';
import { referenceService, type StaffOption } from '@/lib/api/services/reference.service';

/** Dosen dan staf prodi yang bisa menjadi penanggung jawab. Kosong selama memuat atau bila gagal. Matikan untuk peran tanpa akses. */
export function useStaff(enabled = true) {
  const [rows, setRows] = useState<StaffOption[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = () =>
      referenceService
        .getStaff()
        .then((res) => {
          if (active) setRows(res.data);
        })
        .catch(() => undefined);
    void load();
    window.addEventListener('simpro_storage_change', load);
    return () => {
      active = false;
      window.removeEventListener('simpro_storage_change', load);
    };
  }, [enabled]);

  return rows;
}
