import type { Notification, Role } from '@/lib/types';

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

/** Isi lonceng untuk satu peran. */
export interface NotificationFeed {
  peran: Role;
  peran_dimiliki: Role[] | null;
  notifikasi: RawNotification[] | null;
  /** Benar bila sebagian sumber data gagal dibaca server. */
  tidak_lengkap: boolean;
}

/** Notifikasi beserta peran yang harus aktif untuk membukanya. */
export interface RoleNotification extends Notification {
  role: Role;
}

export interface NotificationResult {
  items: RoleNotification[];
  /** Kosong bila semuanya berhasil dimuat. */
  problem: string;
  failed: boolean;
}

type Loaded = PromiseSettledResult<{ data: NotificationFeed }>;

export const NOTIFICATION_READ_KEY = 'simpro_notif_dibaca';
const MAX_REMEMBERED = 500;
const FAILED = 'Notifikasi belum dapat dimuat. Periksa koneksi, lalu coba lagi.';
const INCOMPLETE = 'Sebagian notifikasi belum dapat dimuat, jadi daftar ini bisa kurang.';

const readKey = (n: Pick<Notification, 'id' | 'user_id'>) => `${n.user_id}|${n.id}`;

function rememberedReads(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(NOTIFICATION_READ_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Tanda sudah dibaca disimpan di peramban ini; notifikasinya sendiri selalu dihitung ulang oleh server. */
export function rememberRead(rows: Pick<Notification, 'id' | 'user_id'>[]): void {
  const keys = new Set(rows.map(readKey));
  const next = [...rememberedReads().filter((k) => !keys.has(k)), ...keys].slice(-MAX_REMEMBERED);
  try {
    localStorage.setItem(NOTIFICATION_READ_KEY, JSON.stringify(next));
  } catch {
    // Penyimpanan peramban penuh atau diblokir: tanda baca hanya berlaku sampai halaman dimuat ulang.
  }
}

/** Jenis pekerjaan (awalan ID dari server) yang dihitung pada tiap menu. */
const MENU_OF_KIND: Record<string, string> = {
  'trip-approve': '/dashboard/perjalanan-dinas/persetujuan',
  'complaint-new': '/dashboard/kelola/aduan',
  'complaint-sensitive': '/dashboard/kelola/aduan/sensitif',
  'complaint-task': '/dashboard/kelola/aduan/tugas-saya',
  'rps-review': '/dashboard/rps/review-saya',
  'pub-review': '/dashboard/publikasi/review-saya',
  'pub-verify': '/dashboard/publikasi/verifikasi',
};

/** Jumlah pekerjaan yang masih menunggu per alamat menu, termasuk yang notifikasinya sudah dibaca. */
export function countByMenu(rows: Pick<Notification, 'id'>[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { id } of rows) {
    const href = MENU_OF_KIND[id.split(':')[0]];
    if (href) counts[href] = (counts[href] ?? 0) + 1;
  }
  return counts;
}

/** Memperbarui tanda baca, misalnya setelah tab lain menandainya. */
export function applyReads<T extends Notification>(rows: T[]): T[] {
  const read = new Set(rememberedReads());
  return rows.map((n) => ({ ...n, is_dibaca: n.is_dibaca || read.has(readKey(n)) }));
}

/** Menggabungkan isi lonceng semua peran; yang sama pada dua peran tampil sekali, peran pertama didahulukan. */
export function combineNotifications(roles: { role: Role; parts: Loaded[] }[]): NotificationResult {
  const seen = new Set<string>();
  const items: RoleNotification[] = [];
  let incomplete = false;
  let refusal = '';
  let anyLoaded = false;
  for (const { role, parts } of roles) {
    for (const part of parts) {
      if (part.status === 'rejected') {
        incomplete = true;
        const reason = part.reason as { status?: number; message?: string } | undefined;
        if (reason?.status === 403) refusal ||= reason.message || '';
        continue;
      }
      anyLoaded = true;
      incomplete ||= Boolean(part.value.data?.tidak_lengkap);
      for (const r of part.value.data?.notifikasi ?? []) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        items.push({
          id: r.id,
          user_id: r.user_id,
          jenis: r.tipe,
          judul: r.judul,
          isi: r.pesan,
          tautan: r.link_terkait || undefined,
          is_dibaca: false,
          created_at: r.created_at,
          role,
        });
      }
    }
  }
  items.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return {
    items: applyReads(items),
    failed: !anyLoaded,
    problem: refusal || (!anyLoaded ? FAILED : incomplete ? INCOMPLETE : ''),
  };
}
