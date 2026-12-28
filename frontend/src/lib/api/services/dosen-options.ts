import { apiRequest } from '../client';
import { isDemoMode, localResponse } from '../demo-mode';
import type { ApiResponse } from '@/lib/types/api';

// Pilihan dosen untuk form penunjukan (Dosen Wali, Dosen Verifikator, Dosen Pembina).
// Backend hanya mengembalikan akun aktif yang sudah memegang peran tersebut dan
// menolak penunjukan dosen tanpa peran. Mode demo tidak punya akun: daftar kosong,
// halaman memakai nama dosen dari data contoh.
export type DosenOption = { id: string; nama: string };

export async function fetchDosenOptions(
  endpoint: string,
  params?: Record<string, unknown>,
): Promise<ApiResponse<DosenOption[]>> {
  if (isDemoMode()) return localResponse<DosenOption[]>([]);
  const res = await apiRequest<DosenOption[]>(endpoint, { params });
  const list = Array.isArray(res.data) ? res.data : [];
  return { ...res, data: [...list].sort((a, b) => a.nama.localeCompare(b.nama)) };
}
