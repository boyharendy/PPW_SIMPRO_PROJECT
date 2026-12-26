import type { ComponentType } from 'react';
import {
  Award,
  BookCheck,
  BookOpen,
  Building2,
  CheckCircle2,
  Coins,
  Compass,
  ExternalLink,
  FileBadge,
  FileCheck,
  FileText,
  MessageSquareHeart,
  Plane,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { NAV_ITEMS, isRoleAuthorized } from '@/lib/navigation';
import type { Role } from '@/lib/types';

export interface ShortcutItem {
  title: string;
  desc: string;
  href: string;
  icon: ComponentType<{ size?: number; className?: string }>;
}

const CATEGORY_ICONS: Record<string, ShortcutItem['icon']> = {
  'Laporan Perwalian': Users,
  'Beasiswa & Jam Karya': Award,
  'Pelanggaran & Sanksi': ShieldCheck,
  'Unit Kegiatan Mahasiswa': Compass,
  'Program Kerja Himpunan': FileCheck,
  'Sertifikat Mahasiswa': FileBadge,
  Publikasi: BookOpen,
};

/** Kalimat sambutan beranda: hanya menyebut pekerjaan yang memang ada di menu peran itu. */
export function dashboardSubtitle(role: Role): string {
  if (role.startsWith('KOORDINATOR_')) return 'Pantau indeks kepuasan mitra, undangan pengisian, dan instrumen kuesioner program Anda.';
  const map: Partial<Record<Role, string>> = {
    KAPRODI: 'Pantau tata kelola akademik, penjaminan mutu, anggaran RKA, dan layanan program studi.',
    GKM: 'Pantau review RPS dan hasil evaluasi perkuliahan untuk menjaga mutu pembelajaran.',
    ADMIN_PRODI: 'Kelola administrasi perjalanan dinas, dokumen RKA, dan realisasi anggaran program studi.',
    DOSEN: 'Kelola publikasi, perjalanan dinas, RPS, dan evaluasi kelas yang Anda ampu.',
    DOSEN_VERIFIKATOR: 'Periksa dan sahkan karya serta kegiatan mahasiswa yang ditugaskan kepada Anda.',
    DOSEN_WALI: 'Dampingi kelas perwalian Anda dan tindak lanjuti laporannya.',
    DOSEN_PEMBINA: 'Dampingi UKM yang Anda bina dan verifikasi pendaftaran anggotanya.',
    PENGELOLA_ADUAN: 'Tindak lanjuti aduan mahasiswa dan jaga penyelesaiannya tepat waktu.',
    PETUGAS_KEKERASAN: 'Tangani aduan sensitif secara rahasia dan teruskan ke Satgas bila diperlukan.',
    MAHASISWA: 'Catat publikasi ilmiah Anda, pantau verifikasinya, dan sampaikan aduan secara anonim.',
    KETUA_KELAS: 'Susun laporan perwalian kelas Anda dan pantau tindak lanjutnya.',
    PENGURUS_HIMPUNAN: 'Kelola program kerja, proposal, dan laporan kegiatan himpunan.',
  };
  return map[role] || 'Pantau pekerjaan Anda di program studi.';
}

export function getRoleShortcuts(currentRole: Role, isPglK: boolean): ShortcutItem[] {
  if (currentRole === 'MAHASISWA') {
    return [
      { title: 'Publikasi Ilmiah', desc: 'Catat karya & pantau verifikasi', href: '/dashboard/publikasi', icon: BookOpen },
      { title: 'Kirim Aduan Anonim', desc: 'Saluran aspirasi & laporan aman', href: '/dashboard/aduan', icon: MessageSquareHeart },
      { title: 'Lacak Tiket Aduan', desc: 'Cek balasan petugas dengan kode tiket', href: '/aduan/lacak', icon: ExternalLink },
      { title: 'Beasiswa & Jam Karya', desc: 'Pencatatan kewajiban penerima beasiswa', href: '/dashboard/beasiswa/jam-karya', icon: Award },
      { title: 'Kegiatan UKM', desc: 'Keanggotaan & aktivitas kemahasiswaan', href: '/dashboard/ukm', icon: Compass },
      { title: 'Sertifikat Mahasiswa', desc: 'Unggah & kelola portofolio prestasi', href: '/dashboard/sertifikat', icon: FileBadge },
    ];
  }
  if (currentRole === 'ADMIN_PRODI') {
    return [
      { title: 'Perjalanan Dinas', desc: 'Administrasi surat tugas & berkas bukti', href: '/dashboard/perjalanan-dinas', icon: Plane },
      { title: 'Rekap Perjalanan Dinas', desc: 'Estimasi, realisasi & ekspor laporan', href: '/dashboard/perjalanan-dinas/rekap', icon: FileCheck },
      { title: 'Dokumen RKA Prodi', desc: 'Daftar rencana kerja & anggaran', href: '/dashboard/rka', icon: Coins },
      { title: 'Realisasi Anggaran', desc: 'Catat belanja & bukti pengeluaran', href: `/dashboard/rka/${new Date().getFullYear()}/realisasi`, icon: TrendingUp },
      { title: 'Monitoring Serapan', desc: 'Evaluasi serapan per kegiatan & triwulan', href: `/dashboard/rka/${new Date().getFullYear()}/serapan`, icon: FileText },
      { title: 'Tindak Lanjut Aduan', desc: 'Disposisi aduan unit administrasi', href: '/dashboard/kelola/aduan/tugas-saya', icon: MessageSquareHeart },
    ];
  }
  if (currentRole === 'PENGELOLA_ADUAN' || currentRole === 'PETUGAS_KEKERASAN') {
    return [
      { title: 'Antrean Aduan Masuk', desc: 'Verifikasi & disposisi tiket mahasiswa', href: '/dashboard/kelola/aduan', icon: MessageSquareHeart },
      { title: 'Aduan Sensitif', desc: isPglK ? 'Penanganan khusus & rujukan Satgas' : 'Akses terbatas petugas khusus', href: '/dashboard/kelola/aduan/sensitif', icon: ShieldCheck },
      { title: 'Tugas Tindak Lanjut', desc: 'Daftar disposisi aktif saya', href: '/dashboard/kelola/aduan/tugas-saya', icon: CheckCircle2 },
      { title: 'Rekap Statistik Aduan', desc: 'Agregasi penyelesaian & kepuasan', href: '/dashboard/kelola/aduan/rekap', icon: TrendingUp },
      { title: 'Portal Lacak Tiket', desc: 'Halaman publik pelacakan tiket anonim', href: '/aduan/lacak', icon: ExternalLink },
    ];
  }
  if (currentRole === 'GKM') {
    return [
      { title: 'Pengajuan & Review RPS', desc: 'Penugasan & evaluasi 5 komponen mutu', href: '/dashboard/rps', icon: BookCheck },
      { title: 'Tugas Review RPS Saya', desc: 'Daftar dokumen RPS ditugaskan', href: '/dashboard/rps/review-saya', icon: FileCheck },
      { title: 'Rekap Status RPS', desc: 'Kepatuhan pengumpulan & pengesahan', href: '/dashboard/rps/rekap', icon: TrendingUp },
      { title: 'Evaluasi Perkuliahan', desc: 'Tinjauan ketercapaian CPMK kelas', href: '/dashboard/evaluasi-perkuliahan', icon: FileText },
      { title: 'Rekap CPMK & Evaluasi', desc: 'Analisis mutu pembelajaran semester', href: '/dashboard/evaluasi-perkuliahan/rekap', icon: Users },
      { title: 'Tindak Lanjut Aduan', desc: 'Disposisi aduan terkait akademik & mutu', href: '/dashboard/kelola/aduan/tugas-saya', icon: MessageSquareHeart },
    ];
  }
  if (currentRole.startsWith('KOORDINATOR_')) {
    return [
      { title: 'Kepuasan Mitra', desc: 'Ringkasan indeks kepuasan KP, PSI & PDLK', href: '/dashboard/kepuasan-mitra', icon: Building2 },
      { title: 'Instrumen Kuesioner', desc: 'Kelola template aspek penilaian mitra', href: '/dashboard/kepuasan-mitra/instrumen', icon: FileText },
      { title: 'Pengiriman & Input Mitra', desc: 'Undangan tautan mitra & input manual', href: '/dashboard/kepuasan-mitra/pengiriman', icon: ExternalLink },
    ];
  }
  if (currentRole === 'KAPRODI') {
    return [
      { title: 'Kepuasan Mitra', desc: 'Evaluasi kinerja mahasiswa di industri', href: '/dashboard/kepuasan-mitra', icon: Building2 },
      { title: 'Publikasi Ilmiah', desc: 'Rekapitulasi karya dosen & mahasiswa', href: '/dashboard/publikasi/rekap', icon: BookOpen },
      { title: 'Persetujuan Dinas', desc: 'Keputusan usulan & penerbitan surat tugas', href: '/dashboard/perjalanan-dinas/persetujuan', icon: Plane },
      { title: 'RKA & Serapan Anggaran', desc: 'Pengesahan pagu & monitoring serapan', href: '/dashboard/rka', icon: Coins },
      { title: 'Review & Pengesahan RPS', desc: 'Standar kurikulum & kesiapan kuliah', href: '/dashboard/rps', icon: BookCheck },
      { title: 'Pemantauan Aduan', desc: 'Kepatuhan penyelesaian & eskalasi tiket', href: '/dashboard/kelola/aduan', icon: MessageSquareHeart },
    ];
  }
  if (currentRole === 'DOSEN') {
    return [
      { title: 'Publikasi Ilmiah', desc: 'Kelola naskah & verifikasi bimbingan', href: '/dashboard/publikasi', icon: BookOpen },
      { title: 'Perjalanan Dinas', desc: 'Pengajuan surat tugas & laporan realisasi', href: '/dashboard/perjalanan-dinas', icon: Plane },
      { title: 'Dokumen RPS', desc: 'Pengajuan & pembaruan rencana pembelajaran', href: '/dashboard/rps', icon: BookCheck },
      { title: 'Evaluasi Perkuliahan', desc: 'Pelaporan nilai, CPMK & rencana perbaikan', href: '/dashboard/evaluasi-perkuliahan', icon: FileText },
      { title: 'Tindak Lanjut Aduan', desc: 'Penanganan disposisi tiket aduan', href: '/dashboard/kelola/aduan/tugas-saya', icon: MessageSquareHeart },
      { title: 'Rekap Publikasi Saya', desc: 'Ringkasan karya & unduhan laporan', href: '/dashboard/publikasi/rekap', icon: TrendingUp },
    ];
  }
  // Peran lain mengambil pintasan dari menunya sendiri, jadi tidak pernah kosong atau menunjuk halaman yang ditolak.
  return NAV_ITEMS.filter((item) => item.href !== '/dashboard' && isRoleAuthorized(item.roles, currentRole)).map((item) => ({
    title: item.title,
    desc: item.category || '',
    href: item.href,
    icon: CATEGORY_ICONS[item.category || ''] || FileText,
  }));
}
