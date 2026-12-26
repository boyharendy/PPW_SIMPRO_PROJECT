'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Award, Calendar, Compass, FileBadge, ShieldAlert, Users } from 'lucide-react';
import Link from '@/components/layout/RoleLink';
import { SrmsStatCard, type SrmsStatCardProps } from '@/components/srms/SrmsComponents';
import {
  beasiswaService,
  himpunanService,
  pelanggaranService,
  perwalianService,
  sertifikatService,
  ukmService,
} from '@/lib/api';
import { canAccess } from '@/lib/navigation';
import type { Role } from '@/lib/types';

type CardNumbers = Pick<SrmsStatCardProps, 'value' | 'sublabel'>;

interface SummaryCard {
  label: string;
  tone: SrmsStatCardProps['tone'];
  icon: React.ReactNode;
  /** Halaman tujuan menurut urutan; dipakai yang pertama boleh dibuka peran aktif. */
  hrefs: string[];
  load: () => Promise<CardNumbers>;
}

const countBy = <T,>(rows: T[], match: (row: T) => boolean) => rows.filter(match).length;

const CARDS: SummaryCard[] = [
  {
    label: 'Laporan Perwalian',
    tone: 'blue',
    icon: <Users size={21} />,
    hrefs: ['/dashboard/perwalian'],
    load: async () => {
      const { data } = await perwalianService.getClassReports();
      return { value: data.length, sublabel: `${countBy(data, (r) => r.status === 'TERKIRIM')} menunggu verifikasi` };
    },
  },
  {
    label: 'Jam Karya Beasiswa',
    tone: 'amber',
    icon: <Award size={21} />,
    hrefs: ['/dashboard/beasiswa', '/dashboard/beasiswa/jam-karya'],
    load: async () => {
      const { data } = await beasiswaService.getWorkLogs();
      return { value: data.length, sublabel: `${countBy(data, (l) => l.status === 'MENUNGGU')} menunggu verifikasi` };
    },
  },
  {
    label: 'Pelanggaran & Sanksi',
    tone: 'rose',
    icon: <ShieldAlert size={21} />,
    hrefs: ['/dashboard/pelanggaran', '/dashboard/pelanggaran/sanksi-saya'],
    load: async () => {
      const { data } = await pelanggaranService.getViolations();
      return { value: data.length, sublabel: `${countBy(data, (v) => v.status_sanksi !== 'SELESAI')} sanksi berjalan` };
    },
  },
  {
    label: 'Unit Kegiatan Mahasiswa',
    tone: 'violet',
    icon: <Compass size={21} />,
    hrefs: ['/dashboard/ukm'],
    load: async () => {
      const [directories, memberships] = await Promise.all([ukmService.getDirectories(), ukmService.getMemberships()]);
      return {
        value: directories.data.length,
        sublabel: `${countBy(memberships.data, (m) => m.status === 'MENUNGGU')} pendaftaran menunggu`,
      };
    },
  },
  {
    label: 'Proker Himpunan',
    tone: 'emerald',
    icon: <Calendar size={21} />,
    hrefs: ['/dashboard/himpunan'],
    load: async () => {
      const [prokers, proposals, lpjs] = await Promise.all([
        himpunanService.getProkers(),
        himpunanService.getProposals(),
        himpunanService.getLpjs(),
      ]);
      const waiting =
        countBy(proposals.data, (p) => p.status === 'DIAJUKAN') + countBy(lpjs.data, (l) => l.status === 'DIAJUKAN');
      return { value: prokers.data.length, sublabel: `${waiting} menunggu keputusan` };
    },
  },
  {
    label: 'Sertifikat Mahasiswa',
    tone: 'blue',
    icon: <FileBadge size={21} />,
    hrefs: ['/dashboard/sertifikat', '/dashboard/sertifikat/verifikasi'],
    load: async () => {
      const { data } = await sertifikatService.getCertificates();
      return { value: data.length, sublabel: `${countBy(data, (c) => c.status === 'MENUNGGU')} menunggu verifikasi` };
    },
  },
];

const LOADING: CardNumbers = { value: '-', sublabel: 'Memuat data' };
const FAILED: CardNumbers = { value: '-', sublabel: 'Data belum dapat dimuat' };

/** Ringkasan fitur kemahasiswaan di beranda, hanya untuk halaman yang boleh dibuka peran aktif. */
export default function StudentAffairsSummary({ role }: { role: Role }) {
  const cards = useMemo(
    () =>
      CARDS.flatMap((card) => {
        const href = card.hrefs.find((path) => canAccess(path, role));
        return href ? [{ ...card, href }] : [];
      }),
    [role]
  );
  const [loaded, setLoaded] = useState<{ role: Role; numbers: Record<string, CardNumbers> } | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.allSettled(cards.map((card) => card.load())).then((results) => {
      if (!active) return;
      setLoaded({
        role,
        numbers: Object.fromEntries(
          cards.map((card, i) => {
            const result = results[i];
            return [card.label, result.status === 'fulfilled' ? result.value : FAILED];
          })
        ),
      });
    });
    return () => {
      active = false;
    };
  }, [cards, role]);

  if (cards.length === 0) return null;
  const numbers = loaded?.role === role ? loaded.numbers : {};

  return (
    <section aria-label="Kemahasiswaan" className="space-y-3">
      <h2 className="text-base font-bold text-slate-900 tracking-tight">Kemahasiswaan</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card, index) => (
          <Link key={card.label} href={card.href} className="block rounded-2xl">
            <SrmsStatCard
              index={index}
              label={card.label}
              tone={card.tone}
              icon={card.icon}
              {...(numbers[card.label] ?? LOADING)}
            />
          </Link>
        ))}
      </div>
    </section>
  );
}
