import { canAccess } from '@/lib/navigation';
import type { Role } from '@/lib/types';
import type { DashboardMetric, DashboardOverview, DashboardTask } from '@/lib/types/api';
import { surveyProgramOf } from '@/lib/survey-programs';
import { formatDecimal } from '@/lib/utils';

/** Isi beranda satu peran, gabungan fitur kemahasiswaan dan fitur mutu & tata kelola. */
export interface RoleOverview {
  role: Role;
  tasks: DashboardTask[];
  metrics: DashboardMetric[];
  /** Pesan bila sebagian data peran ini gagal dimuat. */
  problem?: string;
}

export interface RoleTask extends DashboardTask {
  role: Role;
}

export interface SummaryMetric extends DashboardMetric {
  id: string;
  bisaDibuka: boolean;
}

export interface AchievementRow {
  label: string;
  pct: number;
}

type Loaded = PromiseSettledResult<{ data: DashboardOverview }>;

const INCOMPLETE = 'Sebagian data belum dapat dimuat, jadi daftar ini bisa kurang.';
const MAX_CARDS = 4;

/** Kegagalan satu bagian tidak menghapus bagian lain, tetapi selalu diberitahukan. */
export function combineOverview(role: Role, parts: Loaded[]): RoleOverview {
  const loaded = parts.flatMap((p) => (p.status === 'fulfilled' && p.value.data ? [p.value.data] : []));
  const refused = parts.find((p) => p.status === 'rejected' && (p.reason as { status?: number })?.status === 403);
  const refusal = refused?.status === 'rejected' ? (refused.reason as Error).message : undefined;
  const incomplete = loaded.length < parts.length || loaded.some((d) => d.tidak_lengkap);
  return {
    role,
    tasks: loaded.flatMap((d) => d.tugas),
    metrics: loaded.flatMap((d) => d.ringkasan),
    problem: refusal || (incomplete ? INCOMPLETE : undefined),
  };
}

/** Tugas semua peran; yang sama pada dua peran cukup tampil sekali, dengan peran utama didahulukan. */
export function mergeTasks(overviews: RoleOverview[]): RoleTask[] {
  const seen = new Set<string>();
  const tasks: RoleTask[] = [];
  for (const { role, tasks: rows } of overviews) {
    for (const task of rows) {
      if (seen.has(task.id) || !canAccess(task.tautan, role)) continue;
      seen.add(task.id);
      tasks.push({ ...task, role });
    }
  }
  const late = (t: RoleTask) => (t.tipe === 'PERINGATAN' ? 0 : 1);
  return tasks.sort((a, b) => late(a) - late(b) || Date.parse(a.sejak) - Date.parse(b.sejak));
}

/** Kartu besar hanya dari peran utama. */
export function headlineCards(active: RoleOverview | undefined): DashboardMetric[] {
  return (active?.metrics ?? []).filter((m) => m.utama).slice(0, MAX_CARDS);
}

/** Angka selebihnya dari semua peran; angka yang sama persis cukup tampil sekali. */
export function otherMetrics(overviews: RoleOverview[]): SummaryMetric[] {
  const key = (m: DashboardMetric) => `${m.kunci}|${m.nilai}|${m.keterangan}`;
  const shown = new Set(headlineCards(overviews[0]).map(key));
  return overviews.flatMap(({ role, metrics }) => {
    const program = surveyProgramOf(role);
    return metrics.flatMap((m) => {
      if (shown.has(key(m))) return [];
      shown.add(key(m));
      // Koordinator beberapa program mendapat angka berjudul sama, jadi programnya disebut.
      const label = program ? `${m.label} (${program})` : m.label;
      return [{ ...m, label, id: `${role}:${m.kunci}`, bisaDibuka: canAccess(m.tautan, role) }];
    });
  });
}

/** Tiap capaian berdiri sendiri: satuannya berbeda, jadi tidak pernah dirata-ratakan. */
export function achievementRows(active: RoleOverview | undefined): AchievementRow[] {
  return (active?.metrics ?? []).flatMap((m) =>
    typeof m.capaian === 'number' ? [{ label: m.label_capaian || m.label, pct: m.capaian }] : []
  );
}

export function metricText(m: DashboardMetric): string {
  if (typeof m.nilai !== 'number') return '-';
  if (m.satuan === 'PERSEN') return `${formatDecimal(m.nilai, 1, 0)}%`;
  if (m.satuan === 'SKOR') return formatDecimal(m.nilai);
  return m.nilai.toLocaleString('id-ID');
}
