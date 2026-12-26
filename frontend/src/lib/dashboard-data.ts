'use client';

// ============================================================
// SIMPRO - Data Dashboard Utama (Modul 1-6)
// ------------------------------------------------------------
// Dashboard memakai service yang sama dengan halaman modul: mode demo
// membaca data lokal, saat login membaca backend (yang sudah membatasi data
// per aktor). Hanya modul yang boleh diakses peran aktif yang dimuat, supaya
// tidak memicu 403 dan tidak menampilkan data di luar wewenang.
// ============================================================

import { useEffect, useState } from 'react';
import {
  perwalianService,
  beasiswaService,
  pelanggaranService,
  ukmService,
  himpunanService,
  sertifikatService,
} from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import type {
  Role,
  ClassPerwalianReport,
  ScholarshipRecipient,
  ScholarshipWorkLog,
  StudentViolation,
  SanctionActivityLog,
  UkmDirectory,
  UkmMembership,
  HimpunanProker,
  HimpunanProposal,
  HimpunanLpj,
  StudentCertificate,
} from '@/lib/types';

export interface DashboardData {
  perwalian: ClassPerwalianReport[];
  recipients: ScholarshipRecipient[];
  workLogs: ScholarshipWorkLog[];
  violations: StudentViolation[];
  sanctions: SanctionActivityLog[];
  ukms: UkmDirectory[];
  memberships: UkmMembership[];
  prokers: HimpunanProker[];
  proposals: HimpunanProposal[];
  lpjs: HimpunanLpj[];
  certificates: StudentCertificate[];
}

const EMPTY: DashboardData = {
  perwalian: [],
  recipients: [],
  workLogs: [],
  violations: [],
  sanctions: [],
  ukms: [],
  memberships: [],
  prokers: [],
  proposals: [],
  lpjs: [],
  certificates: [],
};

const has = (role: Role, roles: Role[]) => roles.includes(role);

/** Modul yang boleh dibuka peran aktif (selaras menu sidebar & izin backend). */
export function dashboardAccess(role: Role) {
  return {
    perwalian: has(role, ['KETUA_KELAS', 'DOSEN_WALI', 'KAPRODI', 'ADMIN_PRODI']),
    beasiswa: has(role, ['ADMIN_PRODI', 'KAPRODI', 'DOSEN_VERIFIKATOR', 'MAHASISWA']),
    pelanggaran: has(role, ['KAPRODI', 'DOSEN', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR', 'DOSEN_PENCATAT_PELANGGARAN', 'MAHASISWA']),
    ukm: has(role, ['ADMIN_PRODI', 'DOSEN_PEMBINA', 'DOSEN_PEMBINA_UKM', 'DOSEN', 'MAHASISWA', 'KAPRODI']),
    himpunan: has(role, ['PENGURUS_HIMPUNAN', 'HIMPUNAN', 'KAPRODI']),
    sertifikat: has(role, ['MAHASISWA', 'DOSEN', 'KAPRODI', 'ADMIN_PRODI', 'DOSEN_VERIFIKATOR', 'DOSEN_WALI']),
  };
}

/** Antrean yang boleh diputus peran aktif. */
export function dashboardVerifier(role: Role) {
  return {
    perwalian: role === 'DOSEN_WALI',
    workLogs: has(role, ['DOSEN_VERIFIKATOR', 'KAPRODI']),
    sanctions: has(role, ['DOSEN_VERIFIKATOR', 'DOSEN_WALI', 'KAPRODI']),
    memberships: has(role, ['DOSEN_PEMBINA', 'DOSEN_PEMBINA_UKM', 'KAPRODI']),
    himpunan: role === 'KAPRODI',
    certificates: has(role, ['DOSEN_VERIFIKATOR', 'DOSEN_WALI', 'DOSEN', 'KAPRODI']),
  };
}

const STUDENT_ROLES: Role[] = ['MAHASISWA'];

/** Mode demo: batasi data seperti yang dilakukan backend saat login. */
function scopeDemo(data: DashboardData, role: Role, userId: string): DashboardData {
  if (STUDENT_ROLES.includes(role)) {
    const own = <T extends { mahasiswa_nim: string }>(list: T[]) => list.filter((x) => x.mahasiswa_nim === DEMO_STUDENT.nim);
    return {
      ...data,
      recipients: own(data.recipients),
      workLogs: own(data.workLogs),
      violations: own(data.violations),
      sanctions: own(data.sanctions),
      memberships: own(data.memberships),
      certificates: own(data.certificates),
    };
  }
  if (role === 'KETUA_KELAS') {
    return { ...data, perwalian: data.perwalian.filter((r) => r.ketua_kelas_nim === DEMO_STUDENT.nim) };
  }
  if (role === 'DOSEN_WALI') {
    return {
      ...data,
      perwalian: data.perwalian.filter(
        (r) => r.status !== 'DRAF' && r.status !== 'BELUM' && (!r.dosen_wali_id || r.dosen_wali_id === userId)
      ),
    };
  }
  if (role === 'DOSEN_PEMBINA' || role === 'DOSEN_PEMBINA_UKM') {
    const ownUkm = new Set(data.ukms.filter((u) => u.dosen_pembina_id === userId).map((u) => u.id));
    return { ...data, memberships: data.memberships.filter((m) => ownUkm.has(m.ukm_id)) };
  }
  return data;
}

type Loader<K extends keyof DashboardData> = [K, Promise<{ data: DashboardData[K] }>];

export function useDashboardData(role: Role, isAuthenticated: boolean, userId: string) {
  const [data, setData] = useState<DashboardData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const access = dashboardAccess(role);
    const loaders: Loader<keyof DashboardData>[] = [];
    const add = <K extends keyof DashboardData>(key: K, promise: Promise<{ data: DashboardData[K] }>) =>
      loaders.push([key, promise] as Loader<keyof DashboardData>);

    if (access.perwalian) add('perwalian', perwalianService.getClassReports());
    if (access.beasiswa) {
      add('recipients', beasiswaService.getRecipients());
      add('workLogs', beasiswaService.getWorkLogs());
    }
    if (access.pelanggaran) {
      add('violations', pelanggaranService.getViolations());
      add('sanctions', pelanggaranService.getSanctionLogs());
    }
    if (access.ukm) {
      add('ukms', ukmService.getDirectories());
      add('memberships', ukmService.getMemberships());
    }
    if (access.himpunan) {
      add('prokers', himpunanService.getProkers());
      add('proposals', himpunanService.getProposals());
      add('lpjs', himpunanService.getLpjs());
    }
    if (access.sertifikat) add('certificates', sertifikatService.getCertificates());

    Promise.allSettled(loaders.map(([, p]) => p)).then((results) => {
      if (!active) return;
      const next: DashboardData = { ...EMPTY };
      const failures: string[] = [];
      results.forEach((res, i) => {
        const key = loaders[i][0];
        if (res.status === 'fulfilled') {
          (next as unknown as Record<string, unknown>)[key] = Array.isArray(res.value.data) ? res.value.data : [];
        } else {
          failures.push(getErrorMessage(res.reason));
        }
      });
      setData(isAuthenticated ? next : scopeDemo(next, role, userId));
      setError(failures.length ? `Sebagian data dashboard gagal dimuat: ${failures[0]}` : null);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [role, isAuthenticated, userId]);

  return { data, loading, error, dismissError: () => setError(null) };
}
