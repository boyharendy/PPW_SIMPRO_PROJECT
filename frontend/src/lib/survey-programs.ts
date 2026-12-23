import type { SurveyProgram } from '@/lib/types';

export const SURVEY_PROGRAM_OPTIONS: { value: SurveyProgram; label: string }[] = [
  { value: 'KP', label: 'Kerja Praktik (KP)' },
  { value: 'PSI', label: 'Proyek Sistem Informasi (PSI)' },
  { value: 'PDLK', label: 'Pembelajaran di Luar Kampus (PDLK)' },
];

const PROGRAM_BY_ROLE: Record<string, SurveyProgram> = {
  KOORDINATOR_KP: 'KP',
  KOORDINATOR_PSI: 'PSI',
  KOORDINATOR_PDLK: 'PDLK',
};

/** Program yang dikelola peran aktif; koordinator gabungan dan Kaprodi melihat semuanya. */
export function surveyProgramOptions(role: string) {
  const own = PROGRAM_BY_ROLE[role];
  return own ? SURVEY_PROGRAM_OPTIONS.filter((o) => o.value === own) : SURVEY_PROGRAM_OPTIONS;
}

/** Tahun akademik berjalan, mis. "2026/2027"; tahun baru dimulai bulan Agustus. */
export function currentAcademicYear(now = new Date()): string {
  const start = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}/${start + 1}`;
}

/** Tahun akademik harus berurutan, mis. "2026/2027". */
export function isAcademicYear(value: string): boolean {
  const match = /^(\d{4})\/(\d{4})$/.exec(value.trim());
  return Boolean(match && Number(match[2]) === Number(match[1]) + 1);
}
