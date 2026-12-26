import { apiClient } from '@/lib/api/client';

/**
 * Dokumen RPS disimpan sebagai salah satu dari:
 * - `attachment:<id>`: berkas yang diunggah ke penyimpanan lampiran (dibuka lewat URL bertanda tangan),
 * - tautan `http(s)://...`: dokumen di layanan lain (mis. Google Drive).
 * Nilai lain (path lama seperti `/uploads/rps/...`) tidak menunjuk berkas nyata.
 */
const ATTACHMENT_PREFIX = 'attachment:';

export type RpsDocumentKind = 'attachment' | 'link' | 'none';

export function rpsDocumentKind(url?: string | null): RpsDocumentKind {
  const value = (url || '').trim();
  if (value.startsWith(ATTACHMENT_PREFIX) && value.length > ATTACHMENT_PREFIX.length) return 'attachment';
  if (/^https?:\/\//i.test(value)) return 'link';
  return 'none';
}

export function isValidRpsLink(url: string): boolean {
  return rpsDocumentKind(url) === 'link';
}

/** Unggah berkas RPS sebagai lampiran milik pengajuan, lalu kembalikan nilai `dokumen_url`-nya. */
export async function uploadRpsDocument(rpsId: string, file: File): Promise<string> {
  return uploadEntityDocument('RPS', rpsId, file);
}

/** Unggah berkas sebagai lampiran milik sebuah data, lalu kembalikan penanda `attachment:<id>`. */
export async function uploadEntityDocument(entityType: 'RPS' | 'PUBLICATION' | 'RKA', entityId: string, file: File): Promise<string> {
  const form = new FormData();
  form.set('file', file);
  form.set('entity_type', entityType);
  form.set('entity_id', entityId);
  const res = await apiClient.upload<{ id?: string }>('/attachments', form);
  const id = res.data?.id;
  if (!id) throw new Error('Server tidak mengembalikan identitas berkas.');
  return ATTACHMENT_PREFIX + id;
}

/** Dapatkan alamat yang bisa dibuka browser untuk dokumen RPS. */
export async function resolveRpsDocumentUrl(url: string): Promise<string> {
  const kind = rpsDocumentKind(url);
  if (kind === 'link') return url.trim();
  if (kind === 'attachment') {
    const id = url.trim().slice(ATTACHMENT_PREFIX.length);
    const res = await apiClient.get<{ url: string }>('/attachments/' + encodeURIComponent(id) + '/url');
    if (!res.data?.url) throw new Error('Tautan berkas tidak tersedia.');
    return new URL(res.data.url, window.location.origin).href;
  }
  throw new Error('Dokumen RPS belum diunggah.');
}
