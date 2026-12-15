export type PublicationDistributionDimension = 'STATUS' | 'JENIS' | 'PERINGKAT';
export type PublicationRecapView = 'TAHUN' | PublicationDistributionDimension;

export interface PublicationRecapViewOption {
  value: PublicationRecapView;
  label: string;
  tableTitle: string;
  columnHeader: string;
}

export interface PublicationDistributionItem {
  label: string;
  count: number;
  pct: number;
  melibatkanMhs: number;
  terbit: number;
}

export interface PublicationYearRow {
  tahun: number;
  jurnal: number;
  prosiding: number;
  buku: number;
  hki: number;
  melibatkanMhs: number;
  total: number;
}

export interface PublicationRecapInput {
  tahun?: number;
  jenis?: string;
  peringkat?: string;
  status?: string;
  tipe_pencatat?: string;
  authors?: ReadonlyArray<{ tipe_penulis?: string }>;
}

export const PUBLICATION_RECAP_VIEW_OPTIONS: readonly PublicationRecapViewOption[] = [
  {
    value: 'TAHUN',
    label: 'Rekap per Tahun',
    tableTitle: 'Rekapitulasi Capaian per Tahun',
    columnHeader: 'Tahun',
  },
  {
    value: 'STATUS',
    label: 'Status Tahapan',
    tableTitle: 'Rekapitulasi per Status Tahapan',
    columnHeader: 'Status Tahapan',
  },
  {
    value: 'JENIS',
    label: 'Jenis Luaran',
    tableTitle: 'Rekapitulasi per Jenis Luaran',
    columnHeader: 'Jenis Luaran',
  },
  {
    value: 'PERINGKAT',
    label: 'Peringkat & Indeksasi',
    tableTitle: 'Rekapitulasi per Peringkat & Indeksasi',
    columnHeader: 'Peringkat & Indeksasi',
  },
];

function involvesStudent(pub: PublicationRecapInput): boolean {
  return (
    pub.tipe_pencatat === 'MAHASISWA' ||
    Boolean(pub.authors?.some((a) => a.tipe_penulis === 'MAHASISWA'))
  );
}

export function buildPublicationDistribution(
  pubs: ReadonlyArray<PublicationRecapInput>,
  dimension: PublicationDistributionDimension
): PublicationDistributionItem[] {
  const denom = Math.max(pubs.length, 1);

  let groups: Array<{ label: string; items: PublicationRecapInput[] }>;

  if (dimension === 'JENIS') {
    groups = [
      { label: 'Jurnal Ilmiah', items: pubs.filter((p) => p.jenis === 'JURNAL') },
      { label: 'Prosiding Konferensi', items: pubs.filter((p) => p.jenis === 'PROSIDING') },
      { label: 'Hak Kekayaan Intelektual (HKI)', items: pubs.filter((p) => p.jenis === 'HKI') },
      { label: 'Buku Ajar & Monograf', items: pubs.filter((p) => p.jenis === 'BUKU') },
    ];
  } else if (dimension === 'PERINGKAT') {
    const isScopus = (p: PublicationRecapInput) =>
      Boolean(p.peringkat?.startsWith('SCOPUS') || p.peringkat === 'WOS');
    const isSinta12 = (p: PublicationRecapInput) =>
      p.peringkat === 'SINTA_1' || p.peringkat === 'SINTA_2';
    const isSinta36 = (p: PublicationRecapInput) =>
      Boolean(p.peringkat && ['SINTA_3', 'SINTA_4', 'SINTA_5', 'SINTA_6'].includes(p.peringkat));

    groups = [
      { label: 'Scopus / Web of Science', items: pubs.filter(isScopus) },
      { label: 'SINTA 1 & SINTA 2', items: pubs.filter(isSinta12) },
      { label: 'SINTA 3 – SINTA 6', items: pubs.filter(isSinta36) },
      {
        label: 'Non-Peringkat / Prosiding / HKI',
        items: pubs.filter((p) => !isScopus(p) && !isSinta12(p) && !isSinta36(p)),
      },
    ];
  } else {
    const stages: Array<{ key: string; label: string; match?: string[] }> = [
      { key: 'TERBIT', label: 'Terbit' },
      { key: 'DITERIMA', label: 'Diterima (LoA)' },
      { key: 'DALAM_REVIEW', label: 'Dalam Review / Diajukan', match: ['DALAM_REVIEW', 'DIAJUKAN', 'REVISI'] },
      { key: 'DRAF', label: 'Draf & Review Internal', match: ['DRAF', 'REVIEW_INTERNAL'] },
    ];
    groups = stages.map((st) => ({
      label: st.label,
      items: pubs.filter((p) =>
        st.match ? Boolean(p.status && st.match.includes(p.status)) : p.status === st.key
      ),
    }));
  }

  return groups
    .map((group) => ({
      label: group.label,
      count: group.items.length,
      pct: Math.round((group.items.length / denom) * 100),
      melibatkanMhs: group.items.filter(involvesStudent).length,
      terbit: group.items.filter((p) => p.status === 'TERBIT').length,
    }))
    .sort((a, b) => b.count - a.count);
}

export function buildPublicationYearRows(
  pubs: ReadonlyArray<PublicationRecapInput>,
  availableYears: ReadonlyArray<number>,
  selectedYear: string
): PublicationYearRow[] {
  const targetYears =
    selectedYear === 'ALL'
      ? [...availableYears]
      : availableYears.filter((yr) => String(yr) === selectedYear);

  return targetYears.map((yr) => {
    const list = pubs.filter((p) => p.tahun === yr);
    return {
      tahun: yr,
      jurnal: list.filter((p) => p.jenis === 'JURNAL').length,
      prosiding: list.filter((p) => p.jenis === 'PROSIDING').length,
      buku: list.filter((p) => p.jenis === 'BUKU').length,
      hki: list.filter((p) => p.jenis === 'HKI').length,
      melibatkanMhs: list.filter(involvesStudent).length,
      total: list.length,
    };
  });
}
