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

export function surveyProgramOf(role: string): SurveyProgram | undefined {
  return PROGRAM_BY_ROLE[role];
}

/** Program yang dikelola akun ini; koordinator gabungan dan Kaprodi melihat semuanya. */
export function surveyProgramOptions({ activeRole, roles }: { activeRole: string; roles: string[] }) {
  if (!PROGRAM_BY_ROLE[activeRole]) return SURVEY_PROGRAM_OPTIONS;
  const own = new Set(roles.map(surveyProgramOf));
  return SURVEY_PROGRAM_OPTIONS.filter((o) => own.has(o.value));
}
