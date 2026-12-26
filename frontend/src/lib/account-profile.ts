import { accountTypeLabel } from '@/lib/role-catalog';
import type { UserSession } from '@/lib/types/api';

export interface ProfileField {
  label: string;
  value: string;
}

const STUDENT_STATUS: Record<string, string> = {
  AKTIF: 'Aktif',
  CUTI: 'Cuti',
  LULUS: 'Lulus',
  MENGUNDURKAN_DIRI: 'Mengundurkan diri',
  DIKELUARKAN: 'Dikeluarkan',
};

/** Nomor sementara buatan sistem (USR-/DSN-) bukan NIP atau NIM yang sebenarnya. */
function officialNumber(value: string | undefined): string {
  return value && !/^(USR|DSN)-/.test(value) ? value : 'Belum diisi';
}

/** Informasi akun untuk halaman profil, sesuai jenis akunnya. */
export function profileFields(profile: UserSession): ProfileField[] {
  const isStudent = profile.tipe_pengguna === 'MAHASISWA';
  const fields: ProfileField[] = [
    ...(profile.username ? [{ label: 'Username (tetap)', value: profile.username }] : []),
    { label: 'Nama lengkap', value: profile.nama_lengkap },
    { label: 'Email', value: profile.email },
    { label: isStudent ? 'NIM' : 'NIP / NIDN', value: officialNumber(profile.nomor_induk) },
    { label: 'Jenis akun', value: accountTypeLabel(profile.tipe_pengguna) || '-' },
  ];
  if (isStudent) {
    const status = profile.status_akademik ?? '';
    fields.push(
      { label: 'Angkatan', value: profile.angkatan ? String(profile.angkatan) : 'Belum diisi' },
      { label: 'Status akademik', value: STUDENT_STATUS[status] ?? '-' }
    );
  }
  return fields;
}
