import { useCallback, useEffect, useState } from 'react';
import { dashboardService } from '@/lib/api';
import { otherRoles } from '@/lib/held-roles';
import type { Role } from '@/lib/types';
import { combineOverview, type RoleOverview } from '@/components/dashboard/dashboard-summary';

interface Loaded {
  key: string;
  overviews: RoleOverview[];
  failed: boolean;
}

interface Load {
  active: Promise<{ overview: RoleOverview; failed: boolean }>;
  others: Promise<RoleOverview[]>;
}

const requestRole = (asRole: Role) => [
  dashboardService.getOverview(asRole),
  dashboardService.getStudentAffairsOverview(asRole),
];

const loadRole = async (role: Role) => combineOverview(role, await Promise.allSettled(requestRole(role)));

function startLoad(mainRole: Role): Load {
  const parts = requestRole(mainRole);
  return {
    active: Promise.allSettled(parts).then((settled) => ({
      overview: combineOverview(mainRole, settled),
      failed: settled.every((p) => p.status === 'rejected'),
    })),
    // Kedua jawaban memuat daftar peran akun, jadi peran lain dimulai begitu yang tercepat tiba.
    others: Promise.any(parts).then(
      (first) => Promise.all(otherRoles(first.data?.peran_dimiliki ?? [], mainRole).map(loadRole)),
      () => []
    ),
  };
}

/** Pemuatan yang sedang berjalan dipakai bersama, supaya data yang sama tidak diminta dua kali. */
const running = new Map<string, Load>();

function shareLoad(key: string, mainRole: Role): Load {
  const existing = running.get(key);
  if (existing) return existing;
  const load = startLoad(mainRole);
  running.set(key, load);
  void Promise.allSettled([load.active, load.others]).then(() => running.delete(key));
  return load;
}

/**
 * Beranda peran utama ditampilkan lebih dulu, lalu peran lain yang dipegang akun menurut server.
 */
export function useDashboardOverview(userId: string, mainRole: Role) {
  const [attempt, setAttempt] = useState(0);
  const key = `${userId}|${mainRole}|${attempt}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let mounted = true;
    async function show() {
      const load = shareLoad(key, mainRole);
      const { overview, failed } = await load.active;
      if (!mounted) return;
      setLoaded({ key, overviews: [overview], failed });
      const others = await load.others;
      if (mounted && others.length > 0) setLoaded({ key, overviews: [overview, ...others], failed });
    }
    void show();
    return () => {
      mounted = false;
    };
  }, [key, mainRole]);

  const current = loaded?.key === key ? loaded : null;
  return {
    overviews: current?.overviews ?? [],
    failed: current?.failed ?? false,
    loading: !current,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
