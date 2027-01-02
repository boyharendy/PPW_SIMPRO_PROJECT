import { prefetchGet } from './client';
import { API_ENDPOINTS } from './endpoints';
import { canAccess } from '@/lib/navigation';
import type { Role } from '@/lib/types';

/**
 * Daftar endpoint GET utama per rute dasbor yang aman dihangatkan saat pengguna
 * mengarahkan kursor/fokus ke menu sidebar sehingga isi halaman tampil instan saat diklik.
 */
const ROUTE_PREFETCH_ENDPOINTS: Record<string, string[]> = {
  '/dashboard/publikasi': [API_ENDPOINTS.PUBLICATIONS.LIST],
  '/dashboard/publikasi/verifikasi': [API_ENDPOINTS.PUBLICATIONS.VERIFICATION_QUEUE, API_ENDPOINTS.PUBLICATIONS.LIST],
  '/dashboard/publikasi/review-saya': [API_ENDPOINTS.PUBLICATIONS.REVIEWS_LIST, API_ENDPOINTS.PUBLICATIONS.LIST],
  '/dashboard/publikasi/rekap': [API_ENDPOINTS.PUBLICATIONS.RECAP, API_ENDPOINTS.PUBLICATIONS.LIST],
  '/dashboard/perjalanan-dinas': [API_ENDPOINTS.TRIPS.LIST],
  '/dashboard/perjalanan-dinas/persetujuan': [API_ENDPOINTS.TRIPS.LIST],
  '/dashboard/perjalanan-dinas/rekap': [API_ENDPOINTS.TRIPS.RECAP, API_ENDPOINTS.TRIPS.LIST],
  '/dashboard/rka': [API_ENDPOINTS.RKA.LIST],
  '/dashboard/rps': [API_ENDPOINTS.RPS.LIST, API_ENDPOINTS.REF.COURSES, API_ENDPOINTS.REF.ACADEMIC_PERIODS],
  '/dashboard/rps/review-saya': [API_ENDPOINTS.RPS.LIST, API_ENDPOINTS.REF.COURSES],
  '/dashboard/rps/rekap': [API_ENDPOINTS.RPS.RECAP, API_ENDPOINTS.RPS.LIST],
  '/dashboard/evaluasi-perkuliahan': [API_ENDPOINTS.EVALUATIONS.LIST, API_ENDPOINTS.REF.COURSE_CLASSES, API_ENDPOINTS.REF.COURSES],
  '/dashboard/evaluasi-perkuliahan/rekap': [API_ENDPOINTS.EVALUATIONS.RECAP, API_ENDPOINTS.EVALUATIONS.LIST],
  '/dashboard/kepuasan-mitra': [API_ENDPOINTS.SURVEYS.LIST, API_ENDPOINTS.SURVEYS.INVITATIONS, API_ENDPOINTS.SURVEYS.RESPONSES],
  '/dashboard/kepuasan-mitra/instrumen': [API_ENDPOINTS.SURVEYS.LIST],
  '/dashboard/kepuasan-mitra/pengiriman': [API_ENDPOINTS.SURVEYS.LIST, API_ENDPOINTS.SURVEYS.INVITATIONS],
  '/dashboard/kelola/aduan': [API_ENDPOINTS.COMPLAINTS.LIST],
  '/dashboard/kelola/aduan/tugas-saya': [API_ENDPOINTS.COMPLAINTS.MY_DISPOSITIONS],
  '/dashboard/kelola/aduan/rekap': [API_ENDPOINTS.COMPLAINTS.RECAP],
  '/dashboard/perwalian': [API_ENDPOINTS.PERWALIAN.CLASS_LIST],
  '/dashboard/beasiswa': [API_ENDPOINTS.BEASISWA.RECIPIENTS, API_ENDPOINTS.BEASISWA.LOGS],
  '/dashboard/pelanggaran': [API_ENDPOINTS.PELANGGARAN.LIST, API_ENDPOINTS.PELANGGARAN.SANCTIONS],
  '/dashboard/ukm': [API_ENDPOINTS.UKM.DIRECTORIES, API_ENDPOINTS.UKM.MEMBERSHIPS],
  '/dashboard/himpunan': [API_ENDPOINTS.HIMPUNAN.PROKERS, API_ENDPOINTS.HIMPUNAN.PROPOSALS],
  '/dashboard/sertifikat': [API_ENDPOINTS.SERTIFIKAT.LIST],
};

export function prefetchRouteData(href: string, activeRole?: Role): void {
  if (!href) return;
  // Hanya prefetch bila peran aktif saat ini memang berhak membuka rute tersebut,
  // agar tidak memicu permintaan 403 sebelum RoleGuard memindahkan peran.
  if (activeRole && !canAccess(href, activeRole)) return;
  const endpoints = ROUTE_PREFETCH_ENDPOINTS[href];
  if (!endpoints) return;
  for (const endpoint of endpoints) {
    prefetchGet(endpoint);
  }
}
