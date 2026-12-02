'use client';

import { useCallback, useEffect, useState } from 'react';
import { referenceService } from '@/lib/api/services/reference.service';
import { DUMMY_VERIFIER_LECTURERS } from '@/lib/publication-verifiers';

export function useLecturers() {
  const [rows, setRows] = useState<{ id: string; nama: string; nama_lengkap: string }[]>(
    DUMMY_VERIFIER_LECTURERS.map((d) => ({
      id: d.id,
      nama: d.nama,
      nama_lengkap: d.nama_lengkap || d.nama,
    }))
  );

  const reload = useCallback(() => {
    let active = true;
    referenceService
      .getLecturers()
      .then((res) => {
        if (!active) return;
        const mapped = (res.data || []).map((d) => ({
          id: d.id,
          nama: d.nama || d.nama_lengkap || 'Dosen Prodi',
          nama_lengkap: d.nama_lengkap || d.nama || 'Dosen Prodi',
        }));
        if (mapped.length > 0) {
          setRows(mapped);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const cleanup = reload();
    const onSync = () => {
      void reload();
    };
    window.addEventListener('simpro_storage_change', onSync);
    window.addEventListener('storage', onSync);
    return () => {
      cleanup();
      window.removeEventListener('simpro_storage_change', onSync);
      window.removeEventListener('storage', onSync);
    };
  }, [reload]);

  return rows;
}
