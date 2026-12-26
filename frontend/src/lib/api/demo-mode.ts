// ============================================================
// SIMPRO - Mode Demo (Modul 1-6)
// ------------------------------------------------------------
// Tanpa token login, aplikasi berjalan dalam mode demo: data dibaca & ditulis
// ke localStorage (mock) dan tidak menyentuh backend.
// Dengan token login, semua data lewat backend Go. Kegagalan API WAJIB
// diteruskan ke halaman (tidak boleh disamarkan dengan data lokal), supaya
// pengguna tahu bahwa perubahan tidak tersimpan.
// ============================================================

import { ApiError, tokenStorage } from './client';
import type { ApiResponse } from '@/lib/types/api';

/** True bila tidak ada token login (pengguna demo / role switcher). */
export function isDemoMode(): boolean {
  return !tokenStorage.getAccessToken();
}

/** Bungkus data lokal dalam bentuk ApiResponse. */
export function localResponse<T>(data: T, message = 'Mode demo: data lokal'): ApiResponse<T> {
  return { success: true, message, data };
}

/** Pesan error yang ramah pengguna dari error apa pun. */
export function getErrorMessage(err: unknown, fallback = 'Terjadi kesalahan. Silakan coba lagi.'): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return 'Server backend tidak dapat dihubungi. Perubahan tidak tersimpan.';
    if (err.status === 401) return 'Sesi login berakhir. Silakan login ulang.';
    if (err.status === 403) return err.message || 'Anda tidak memiliki akses untuk tindakan ini.';
    if (err.status === 408) return 'Server terlalu lama merespons. Perubahan tidak tersimpan.';
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/** Ambil `data` dari respons API; lempar error bila server tidak mengembalikan data. */
export function requireData<T>(res: ApiResponse<T>, what = 'data'): T {
  if (res.data === null || res.data === undefined) {
    throw new ApiError(500, `Server tidak mengembalikan ${what}.`);
  }
  return res.data;
}

/** Pembulatan jam ke bilangan bulat (kolom DB bertipe integer). */
export function toWholeHours(value: unknown, min = 1): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= min ? n : min;
}
