'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { dashboardService, DATA_CHANGED_EVENT } from '@/lib/api';
import { otherRoles } from '@/lib/held-roles';
import {
  applyReads,
  combineNotifications,
  countByMenu,
  NOTIFICATION_READ_KEY,
  rememberRead,
  type NotificationResult,
  type RoleNotification,
} from '@/lib/notifications';
import type { Role } from '@/lib/types';

const POLL_MS = 60_000;
/** Data semuda ini tidak dimuat ulang hanya karena lonceng dibuka atau halaman berpindah. */
const FRESH_MS = 10_000;
/** Beberapa penyimpanan beruntun cukup dijawab satu kali muat ulang. */
const SETTLE_MS = 800;
/** Tunda sedikit pemuatan awal lonceng agar data halaman utama mendapat prioritas jaringan penuh. */
const INITIAL_DELAY_MS = 600;

// Angka pada menu samping memakai isi lonceng yang sama, supaya server tidak ditanya dua kali.
const NO_COUNTS: Record<string, number> = {};
let menuCounts = NO_COUNTS;
const countListeners = new Set<() => void>();

function publishCounts(next: Record<string, number>): void {
  menuCounts = next;
  countListeners.forEach((notify) => notify());
}

function onCountsChange(notify: () => void): () => void {
  countListeners.add(notify);
  return () => countListeners.delete(notify);
}

/** Jumlah pekerjaan yang menunggu per alamat menu, dari lonceng yang sedang tampil. */
export function useMenuCounts(): Record<string, number> {
  return useSyncExternalStore(onCountsChange, () => menuCounts, () => NO_COUNTS);
}

const requestRole = (asRole?: Role) => [
  dashboardService.getNotifications(asRole),
  dashboardService.getStudentAffairsNotifications(asRole),
];

async function loadAll(activeRole: Role): Promise<NotificationResult> {
  const own = requestRole();
  // Daftar peran diambil dari server supaya perubahan peran langsung ikut terbaca.
  const held = await Promise.any(own).then((first) => first.data?.peran_dimiliki ?? [], () => []);
  const roles = await Promise.all([
    Promise.allSettled(own).then((parts) => ({ role: activeRole, parts })),
    ...otherRoles(held, activeRole).map(async (role) => ({ role, parts: await Promise.allSettled(requestRole(role)) })),
  ]);
  return combineNotifications(roles);
}

interface Loaded {
  userId: string;
  items: RoleNotification[];
  problem: string;
}

/**
 * Isi lonceng untuk semua peran akun. Dimuat ulang tiap menit, saat tab kembali dilihat,
 * dan sesaat setelah pengguna menyimpan sesuatu.
 */
export function useNotifications(userId: string, activeRole: Role) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const refreshRef = useRef<(force: boolean) => void>(() => undefined);

  useEffect(() => {
    if (activeRole === 'MITRA' || activeRole === 'MITRA_EKSTERNAL') return;
    let mounted = true;
    let busy = false;
    let again = false;
    let startedAt = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      do {
        again = false;
        startedAt = Date.now();
        const result = await loadAll(activeRole);
        if (!mounted) return;
        if (!result.failed) publishCounts(countByMenu(result.items));
        // Gagal total: daftar terakhir tetap ditampilkan bersama pemberitahuannya.
        setLoaded((prev) => ({
          userId,
          items: result.failed && prev?.userId === userId ? prev.items : result.items,
          problem: result.problem,
        }));
      } while (again);
      busy = false;
    };
    refreshRef.current = (force) => {
      if (force || Date.now() - startedAt > FRESH_MS) void load();
    };

    const initialTimer = setTimeout(() => {
      if (!document.hidden) void load();
    }, INITIAL_DELAY_MS);
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    const onSeen = () => {
      if (!document.hidden) refreshRef.current(false);
    };
    const onDataChanged = () => {
      clearTimeout(settle);
      settle = setTimeout(() => void load(), SETTLE_MS);
    };
    document.addEventListener('visibilitychange', onSeen);
    window.addEventListener(DATA_CHANGED_EVENT, onDataChanged);
    return () => {
      mounted = false;
      clearTimeout(initialTimer);
      clearInterval(timer);
      clearTimeout(settle);
      document.removeEventListener('visibilitychange', onSeen);
      window.removeEventListener(DATA_CHANGED_EVENT, onDataChanged);
      refreshRef.current = () => undefined;
      publishCounts(NO_COUNTS);
    };
  }, [userId, activeRole]);

  // Tanda baca dari tab lain langsung berlaku di sini.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === NOTIFICATION_READ_KEY) setLoaded((prev) => prev && { ...prev, items: applyReads(prev.items) });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const markRead = useCallback((rows: RoleNotification[]) => {
    rememberRead(rows);
    const ids = new Set(rows.map((n) => n.id));
    setLoaded((prev) => prev && { ...prev, items: prev.items.map((n) => (ids.has(n.id) ? { ...n, is_dibaca: true } : n)) });
  }, []);
  const refresh = useCallback((force = false) => refreshRef.current(force), []);

  // Daftar akun sebelumnya tidak boleh terlihat setelah akun berganti.
  const current = loaded?.userId === userId ? loaded : null;
  return { items: current?.items ?? [], problem: current?.problem ?? '', loading: !current, markRead, refresh };
}
