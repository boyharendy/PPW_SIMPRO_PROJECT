/** Aturan tahun akademik di satu tempat: tahun baru mulai Agustus, Februari–Juli semester genap. */

type Semester = 'GANJIL' | 'GENAP';
interface PeriodLike {
  id: string;
  tahun_ajaran?: string;
  tahun_akademik?: string;
  semester: string;
}

/** Tahun akademik berjalan, mis. "2026/2027". */
export function currentAcademicYear(now = new Date()): string {
  const start = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}/${start + 1}`;
}

/** Tahun akademik setelahnya, mis. "2026/2027" menjadi "2027/2028". */
export function nextAcademicYear(year: string): string {
  const start = Number(year.slice(0, 4)) + 1;
  return `${start}/${start + 1}`;
}

/** Tahun akademik harus berurutan, mis. "2026/2027". */
export function isAcademicYear(value: string): boolean {
  const match = /^(\d{4})\/(\d{4})$/.exec(value.trim());
  return Boolean(match && Number(match[2]) === Number(match[1]) + 1);
}

export function currentSemester(now = new Date()): Semester {
  const month = now.getMonth();
  return month >= 1 && month <= 6 ? 'GENAP' : 'GANJIL';
}

export function semesterLabel(semester: string): string {
  return semester === 'GENAP' ? 'Genap' : 'Ganjil';
}

/** Mis. "Ganjil 2026/2027". */
export function currentPeriodLabel(now = new Date()): string {
  return `${semesterLabel(currentSemester(now))} ${currentAcademicYear(now)}`;
}

/** Tahun ini dan tahun depan, ditambah tahun lain yang sudah dipakai data. */
export function academicYearOptions(extra: Array<string | undefined> = [], now = new Date()): string[] {
  const current = currentAcademicYear(now);
  const upcoming = [current, nextAcademicYear(current)];
  const others = extra.filter((y): y is string => Boolean(y) && !upcoming.includes(y as string));
  return [...upcoming, ...[...new Set(others)].sort().reverse()];
}

/** Rentang bawaan satu semester (YYYY-MM-DD); masih bisa diubah pengguna. */
export function semesterDates(year: string, semester: string): { mulai: string; selesai: string } {
  const start = Number(year.slice(0, 4));
  return semester === 'GENAP'
    ? { mulai: `${start + 1}-02-01`, selesai: `${start + 1}-07-31` }
    : { mulai: `${start}-08-01`, selesai: `${start + 1}-01-31` };
}

const NEW_PERIOD = 'baru:';
const yearOf = (p: PeriodLike) => p.tahun_ajaran || p.tahun_akademik || '';

export interface PeriodOption {
  value: string;
  label: string;
}

/**
 * Pilihan periode: tahun ini, tahun depan, lalu periode lain yang tersimpan.
 * Periode yang belum ada di server diberi nilai "baru:…" dan baru dibuat saat formulir disimpan.
 */
export function periodOptions(periods: PeriodLike[], now = new Date()): PeriodOption[] {
  const upcoming = academicYearOptions([], now);
  const shown = new Set<string>();
  const options = upcoming.flatMap((year) =>
    (['GANJIL', 'GENAP'] as const).map((semester) => {
      const saved = periods.find((p) => yearOf(p) === year && p.semester === semester);
      if (saved) shown.add(saved.id);
      return { value: saved?.id || `${NEW_PERIOD}${year}:${semester}`, label: `${year} — ${semesterLabel(semester)}` };
    })
  );
  const others = periods
    .filter((p) => !shown.has(p.id))
    .sort((a, b) => yearOf(b).localeCompare(yearOf(a)) || a.semester.localeCompare(b.semester))
    .map((p) => ({ value: p.id, label: `${yearOf(p) || '-'} — ${semesterLabel(p.semester)}` }));
  return [...options, ...others];
}

/** Nilai pilihan untuk periode yang sedang berjalan. */
export function currentPeriodValue(periods: PeriodLike[], now = new Date()): string {
  const label = `${currentAcademicYear(now)} — ${semesterLabel(currentSemester(now))}`;
  return periodOptions(periods, now).find((o) => o.label === label)?.value || '';
}

/** Membaca nilai "baru:…"; null berarti periode itu sudah tersimpan di server. */
export function parseNewPeriod(value: string): { year: string; semester: Semester } | null {
  if (!value.startsWith(NEW_PERIOD)) return null;
  const [year, semester] = value.slice(NEW_PERIOD.length).split(':');
  return { year, semester: semester === 'GENAP' ? 'GENAP' : 'GANJIL' };
}

export interface CalendarCell {
  key: string;
  day: number;
  muted: boolean;
  today: boolean;
}

/** Kotak kalender satu bulan, dimulai hari Senin. */
export function monthCells(year: number, month: number, today: Date): CalendarCell[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const date = new Date(year, month, i - lead + 1);
    return {
      key: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
      day: date.getDate(),
      muted: date.getMonth() !== new Date(year, month, 1).getMonth(),
      today: date.toDateString() === today.toDateString(),
    };
  });
}
