import { Download, FileText } from 'lucide-react';

export interface EvidenceAttachmentProps {
  /** Berkas tersimpan: data URL hasil unggah atau tautan http(s). */
  url?: string | null;
  /** Nama berkas yang dicatat mahasiswa. */
  fileName?: string | null;
  caption?: string;
}

const isOpenable = (url?: string | null): url is string =>
  Boolean(url && (url.startsWith('data:') || /^https?:\/\//i.test(url)));

/**
 * Pratinjau bukti yang dilampirkan mahasiswa. Hanya menawarkan "Buka/Unduh"
 * bila berkasnya benar-benar tersimpan; data lama yang hanya mencatat nama
 * berkas ditandai jujur agar verifikator meminta berkas ulang.
 */
export function EvidenceAttachment({ url, fileName, caption = 'Lampiran mahasiswa' }: EvidenceAttachmentProps) {
  const openable = isOpenable(url);
  const label = fileName || (url && !url.startsWith('data:') ? url.split('/').pop() : '') || 'Lampiran bukti';
  const isImage = Boolean(url?.startsWith('data:image/'));
  const isPdf = Boolean(url?.startsWith('data:application/pdf'));

  if (!url && !fileName) {
    return (
      <div className="p-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
        Tidak ada berkas bukti yang dilampirkan.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
      {openable && isImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={`Bukti: ${label}`}
          className="max-h-56 w-full object-contain rounded-md border border-slate-200 bg-white"
        />
      )}
      {openable && isPdf && (
        <iframe src={url} title={`Pratinjau ${label}`} className="w-full h-48 rounded-md border border-slate-200 bg-white" />
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-5 w-5 text-blue-600 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-slate-800 text-xs truncate">{label}</p>
            <p className="text-[10px] text-slate-500">
              {openable ? caption : 'Hanya nama berkas yang tercatat; minta mahasiswa mengunggah ulang bila perlu diperiksa.'}
            </p>
          </div>
        </div>
        {openable && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            download={url.startsWith('data:') ? label : undefined}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-blue-700 hover:bg-blue-50 shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Buka / Unduh</span>
          </a>
        )}
      </div>
    </div>
  );
}

export default EvidenceAttachment;
