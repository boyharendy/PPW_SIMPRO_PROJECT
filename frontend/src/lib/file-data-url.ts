// Berkas lampiran disimpan sebagai data URL di kolom TEXT (belum ada object
// storage), jadi ukurannya dibatasi agar payload API tetap wajar.

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

export const ATTACHMENT_LIMIT_LABEL = '2 MB';

export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Berkas gagal dibaca. Silakan pilih ulang berkas.'));
    reader.readAsDataURL(file);
  });
}

/** Berkas yang benar-benar tersimpan (bukan sekadar nama/jalur contoh). */
export function hasStoredFile(url?: string | null): boolean {
  return Boolean(url && (url.startsWith('data:') || /^https?:\/\//.test(url)));
}
