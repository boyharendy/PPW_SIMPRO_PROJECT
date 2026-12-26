import type { Notification } from '@/lib/types';

/** Bentuk notifikasi dari backend; statusnya dihitung dari pekerjaan yang sedang menunggu pengguna. */
export interface RawNotification {
  id: string;
  user_id: string;
  judul: string;
  pesan: string;
  tipe: string;
  link_terkait?: string;
  created_at: string;
}

const READ_KEY = 'simpro_notif_dibaca';
const MAX_REMEMBERED = 200;

const readKey = (n: Pick<Notification, 'id' | 'user_id'>) => `${n.user_id}|${n.id}`;

function rememberedReads(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(READ_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Tanda sudah dibaca disimpan di peramban ini; notifikasinya sendiri selalu dihitung ulang oleh server. */
export function rememberRead(n: Pick<Notification, 'id' | 'user_id'>): void {
  const key = readKey(n);
  const next = [...rememberedReads().filter((k) => k !== key), key].slice(-MAX_REMEMBERED);
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(next));
  } catch {
    // Penyimpanan peramban penuh atau diblokir: tanda baca hanya berlaku sampai halaman dimuat ulang.
  }
}

export function toNotifications(rows: RawNotification[] | null | undefined): Notification[] {
  const read = new Set(rememberedReads());
  return (rows || []).map((r) => ({
    id: r.id,
    user_id: r.user_id,
    jenis: r.tipe,
    judul: r.judul,
    isi: r.pesan,
    tautan: r.link_terkait || undefined,
    is_dibaca: read.has(readKey(r)),
    created_at: r.created_at,
  }));
}
