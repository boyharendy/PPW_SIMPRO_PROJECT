'use client';

import { useMemo } from 'react';
import { currentAcademicYear, currentSemester, semesterLabel } from '@/lib/academic-period';
import { useToday } from '@/lib/hooks/useToday';

// Periode akademik berjalan untuk Modul 1–6, memakai aturan yang sama dengan
// header aplikasi (lib/academic-period): Agustus–Januari Ganjil, Februari–Juli Genap.

export type SemesterCode = 'GANJIL' | 'GENAP';

export interface ActivePeriod {
  semester: SemesterCode;
  /** Mis. "2026/2027". */
  tahun_akademik: string;
  /** Mis. "Semester Ganjil 2026/2027". */
  label: string;
  /** Mis. "2026/2027 Ganjil" (format kolom periode beasiswa). */
  shortLabel: string;
}

export function periodAt(now: Date): ActivePeriod {
  const semester = currentSemester(now);
  const tahun = currentAcademicYear(now);
  return {
    semester,
    tahun_akademik: tahun,
    label: `Semester ${semesterLabel(semester)} ${tahun}`,
    shortLabel: `${tahun} ${semesterLabel(semester)}`,
  };
}

/** Periode berjalan di peramban; null saat dirender di server (hindari tanggal build). */
export function useActivePeriod(): ActivePeriod | null {
  const today = useToday();
  return useMemo(() => (today ? periodAt(today) : null), [today]);
}

type PeriodLike = { semester?: string; tahun_akademik?: string };

export function isInPeriod(item: PeriodLike, period: PeriodLike | null | undefined): boolean {
  if (!period) return false;
  return (
    (item.semester || '').toUpperCase() === (period.semester || '').toUpperCase() &&
    (item.tahun_akademik || '').trim() === (period.tahun_akademik || '').trim()
  );
}

/** Kunci periode untuk pilihan filter, mis. "2026/2027 GANJIL". */
export function periodKey(item: PeriodLike): string {
  return `${(item.tahun_akademik || '').trim()} ${(item.semester || '').toUpperCase()}`.trim();
}

export function periodKeyLabel(key: string): string {
  const [tahun, semester] = key.split(' ');
  return `${tahun} ${semesterLabel(semester || '')}`;
}

/** Tanggal lokal YYYY-MM-DD (bukan UTC) untuk nilai bawaan input tanggal. */
export function toISODate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

/**
 * Tenggat bawaan laporan perwalian tengah semester (belum ada pengaturan di
 * server): 15 November untuk Ganjil, 15 April untuk Genap.
 */
export function perwalianDeadline(period: { semester: string; tahun_akademik: string }): string {
  const start = Number(period.tahun_akademik.slice(0, 4));
  return period.semester === 'GENAP' ? `${start + 1}-04-15` : `${start}-11-15`;
}

/** Selisih hari kalender dari `fromISO` ke `toISO` (positif bila `toISO` lebih akhir). */
export function daysBetween(fromISO: string, toISO: string): number {
  const toUtc = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(toISO) - toUtc(fromISO)) / 86_400_000);
}

/** Tanggal ISO ditambah `days` hari kalender (tanpa pengaruh zona waktu). */
export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Periode berjalan saat dipanggil (untuk nilai awal formulir di modal / event handler). */
export function currentPeriod(): ActivePeriod {
  return periodAt(new Date());
}
