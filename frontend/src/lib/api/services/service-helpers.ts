// ============================================================
// SIMPRO — Helper bersama untuk service API
// Semua data tersimpan di backend (Supabase). Tidak ada salinan di localStorage:
// bila backend gagal, halaman menerima galat/daftar kosong, bukan data lokal yang
// hanya terlihat di satu browser.
// ============================================================

import type { ApiResponse } from '@/lib/types/api';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function errorMessage(err: unknown, fallback = 'Gagal terhubung ke server SIMPRO'): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/** Hasil baca yang gagal: success=false dengan data kosong, supaya halaman tidak crash. */
export function failedRead<T>(err: unknown, empty: T): ApiResponse<T> {
  return { success: false, message: errorMessage(err), data: empty };
}

/** Ambil daftar dari backend; galat menjadi daftar kosong dengan success=false. */
export async function readList<T>(request: () => Promise<ApiResponse<T[]>>): Promise<ApiResponse<T[]>> {
  try {
    const res = await request();
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  } catch (err) {
    return failedRead(err, [] as T[]);
  }
}
