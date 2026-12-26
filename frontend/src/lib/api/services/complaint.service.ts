import { apiClient, tokenStorage } from '../client';
import type { ApiResponse } from '../../types/api';
import type { ComplaintStatus } from '../../types';

export interface PublicCase {
  nomor_aduan: string;
  kategori: string;
  status: ComplaintStatus;
  tanggal_diterima: string;
  solusi_tindak_lanjut?: string;
  alasan_penutupan?: string;
  rating_kepuasan?: number;
  lampiran_id?: string;
  messages: { pengirim: string; isi: string; tanggal: string; lampiran_id?: string }[];
}

type Action = 'create' | 'track' | 'messages' | 'rating' | 'attachment';

async function anonymous<T>(action: Action, body: FormData | Record<string, unknown>): Promise<T> {
  const multipart = body instanceof FormData;
  if (multipart && body.get('file') instanceof File && !(body.get('file') as File).name) body.delete('file');
  const response = await fetch('/api/aduan/' + action, {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
    headers: multipart ? undefined : { 'Content-Type': 'application/json' },
    body: multipart ? body : JSON.stringify(body),
  });
  const result: ApiResponse<T> = await response.json();
  if (!response.ok || !result.success) throw new Error(result.message || 'Permintaan aduan gagal.');
  return result.data as T;
}

/**
 * Izin kirim yang belum terpakai. Setiap izin memotong jatah aduan harian, jadi pengiriman yang
 * gagal (mis. lampiran ditolak) mengulang dengan izin yang sama. Hanya disimpan di memori tab.
 */
let unusedPermit: { token: string; expiresAt: number; session: string | null } | null = null;

async function takePermit(): Promise<string> {
  const session = tokenStorage.getAccessToken();
  if (unusedPermit && unusedPermit.session === session && unusedPermit.expiresAt > Date.now() + 60_000) {
    return unusedPermit.token;
  }
  const { data } = await apiClient.post<{ permit_token: string; expires_at?: string }>('/aduan/permit');
  if (!data?.permit_token) throw new Error('Izin pengiriman aduan gagal diterbitkan. Silakan coba lagi.');
  unusedPermit = {
    token: data.permit_token,
    expiresAt: data.expires_at ? new Date(data.expires_at).getTime() : 0,
    session: tokenStorage.getAccessToken(),
  };
  return data.permit_token;
}

export const complaintService = {
  async create(form: FormData) {
    form.set('permit_token', await takePermit());
    try {
      const receipt = await anonymous<{ kode_tiket: string }>('create', form);
      unusedPermit = null;
      return receipt;
    } catch (err) {
      // Server menolak izinnya sendiri: minta izin baru pada percobaan berikutnya.
      if (err instanceof Error && /permit/i.test(err.message)) unusedPermit = null;
      throw err;
    }
  },
  track: (ticket: string) => anonymous<PublicCase>('track', { ticket }),
  reply: (form: FormData) => anonymous<void>('messages', form),
  rate: (ticket: string, rating: number, komentar: string) => anonymous<void>('rating', { ticket, rating, komentar }),
  attachment: (ticket: string, id: string) => anonymous<{ url: string }>('attachment', { ticket, id }),
};

export default complaintService;
