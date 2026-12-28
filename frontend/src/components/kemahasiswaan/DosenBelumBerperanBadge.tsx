import { AlertTriangle } from 'lucide-react';

/**
 * Penanda baris di daftar modul kemahasiswaan: dosen yang ditugaskan belum memegang
 * peran yang dibutuhkan (Dosen Wali / Dosen Verifikator / Dosen Pembina), sehingga
 * belum bisa menangani data ini. Diperbaiki dengan mengganti dosennya atau
 * memberikan perannya lewat Pengaturan Peran.
 */
export default function DosenBelumBerperanBadge({ peran }: { peran: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full"
      title={`Dosen ini belum punya peran ${peran}. Ganti dosennya, atau berikan perannya lewat Pengaturan Peran.`}
    >
      <AlertTriangle className="h-3 w-3" />
      Belum berperan {peran}
    </span>
  );
}
