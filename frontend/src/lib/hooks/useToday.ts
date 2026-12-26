'use client';

import { useMemo, useSyncExternalStore } from 'react';

const dayKey = () => new Date().toDateString();

/** Periksa pergantian hari tiap menit, agar halaman yang dibiarkan terbuka ikut berganti tanggal. */
function subscribe(notify: () => void) {
  const timer = window.setInterval(notify, 60_000);
  return () => window.clearInterval(timer);
}

/** Tanggal hari ini di peramban; null saat dirender di server agar tidak memakai tanggal build. */
export function useToday(): Date | null {
  const key = useSyncExternalStore(subscribe, dayKey, () => '');
  return useMemo(() => (key ? new Date(key) : null), [key]);
}
