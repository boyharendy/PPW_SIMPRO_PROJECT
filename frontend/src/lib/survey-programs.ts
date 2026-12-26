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
