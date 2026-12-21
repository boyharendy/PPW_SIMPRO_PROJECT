'use client';

import { AlertTriangle, RotateCw } from 'lucide-react';
import { ApiError } from '@/lib/api/client';
import type { ApiResponse } from '@/lib/types/api';

const NETWORK_ERROR = /failed to fetch|networkerror|load failed|network request failed/i;
const CONNECTION_MESSAGE = 'Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.';

/**
 * Beberapa layanan mengembalikan `success: false` (bukan melempar error) saat gagal membaca.
 * Ubah hasil itu menjadi error agar halaman tidak menampilkannya sebagai "belum ada data".
 */
export function ensureOk<T>(res: ApiResponse<T>): ApiResponse<T> {
  if (res && res.success === false) {
    throw new Error(res.message || 'Data gagal dimuat dari server.');
  }
  return res;
}

/** Tunggu permintaan baca lalu terapkan {@link ensureOk}. */
export async function loadOk<T>(request: Promise<ApiResponse<T>>): Promise<ApiResponse<T>> {
  return ensureOk(await request);
}

/**
 * Ubah error dari API menjadi pesan berbahasa Indonesia yang aman ditampilkan.
 * Kegagalan jaringan dan sesi berakhir diberi pesan khusus; selebihnya memakai
 * pesan dari server bila ada, atau `fallback`.
 */
export function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 0 || err.status === 408) {
      return CONNECTION_MESSAGE;
    }
    if (err.status === 401) {
      return 'Sesi Anda telah berakhir. Silakan masuk kembali.';
    }
    if (err.status >= 500) {
      return `${fallback} Terjadi gangguan pada server, coba lagi beberapa saat lagi.`;
    }
  }
  if (err instanceof Error && err.message.trim()) {
    return NETWORK_ERROR.test(err.message) ? CONNECTION_MESSAGE : err.message;
  }
  return fallback;
}

interface LoadErrorNoticeProps {
  message: string;
  onRetry?: () => void;
}

/** Pemberitahuan bahwa data gagal dimuat, agar tidak tertukar dengan "belum ada data". */
export default function LoadErrorNotice({ message, onRetry }: LoadErrorNoticeProps) {
  return (
    <div
      role="alert"
      className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-start justify-between gap-3"
    >
      <span className="flex items-start gap-2">
        <AlertTriangle size={15} className="mt-px shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 font-semibold whitespace-nowrap hover:underline"
        >
          <RotateCw size={13} aria-hidden="true" /> Coba lagi
        </button>
      )}
    </div>
  );
}
