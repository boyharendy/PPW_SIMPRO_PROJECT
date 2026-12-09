'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Eye, FileText, Send, Star, CheckCircle2, Building2, Layers, ShieldAlert } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { SrmsStatCard } from '@/components/srms/SrmsComponents';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ExportMenu } from '@/components/ui/ExportMenu';
import Modal from '@/components/ui/Modal';
import { formatDateShort } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { surveyService } from '@/lib/api';
import type { SurveyRecap } from '@/lib/types/api';
import type { PartnerSurveyResponse, PartnerSurveyInvitation, PartnerSurveyTemplate, SurveyProgram } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

type EnrichedInvitation = PartnerSurveyInvitation & {
  nama_mitra?: string;
  nama_mahasiswa?: string;
  nama_pembimbing?: string;
  program?: SurveyProgram;
};

interface OverviewRow {
  id: string;
  responseId?: string;
  mitra: string;
  program: SurveyProgram;
  mahasiswa: string;
  penilai: string;
  jabatan: string;
  status: string;
  skor: number | null;
  skalaMaks: number;
  tanggal: string;
  sumber: string;
  catatan?: string;
  aspekScores: { aspek: string; skor: number; bobot: number }[];
}

const PROGRAM_KEYS = ['SEMUA', 'KP', 'PSI', 'PDLK'] as const;
type ProgramFilter = (typeof PROGRAM_KEYS)[number];
const KOORDINATOR_ROLES = new Set(['KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK']);

export default function Page() {
  const { user } = useApp();
  const isKoordinator = KOORDINATOR_ROLES.has(user.activeRole);
  const isKaprodi = user.activeRole === 'KAPRODI';
  const canAccess = isKoordinator || isKaprodi;

  const [templates, setTemplates] = useState<PartnerSurveyTemplate[]>([]);
  const [invitations, setInvitations] = useState<EnrichedInvitation[]>([]);
  const [responses, setResponses] = useState<PartnerSurveyResponse[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [recap, setRecap] = useState<SurveyRecap | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<ProgramFilter>('SEMUA');
  const [detailRow, setDetailRow] = useState<OverviewRow | null>(null);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [srvRes, invRes] = await Promise.all([surveyService.getSurveys(), surveyService.getInvitations()]);
        if (!active) return;
        const srvList = Array.isArray(srvRes.data) ? srvRes.data : [];
        const invList = Array.isArray(invRes.data) ? invRes.data : [];
        setTemplates(srvList);
        setInvitations(invList);
        setResponses(surveyService.getResponses());
        const preferred = srvList.find((t) => t.status === 'AKTIF') || srvList[0];
        setSelectedId((prev) => (prev && srvList.some((t) => t.id === prev) ? prev : preferred?.id || ''));
      } catch {
        if (active) setResponses(surveyService.getResponses());
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    surveyService
      .getRecap(selectedId)
      .then((res) => {
        if (active && res.data) setRecap(res.data);
      })
      .catch(() => {
        if (active) setRecap(null);
      });
    return () => {
      active = false;
    };
  }, [selectedId, user.activeRole]);

  const overviewRows: OverviewRow[] = useMemo(() => {
    const validResponses = responses.filter((r) => r.status !== 'VOID');
    const respByInv = new Map<string, PartnerSurveyResponse>();
    validResponses.forEach((r) => {
      if (r.invitation_id) respByInv.set(r.invitation_id, r);
    });

    const computeRow = (
      id: string,
      tmpl: PartnerSurveyTemplate | undefined,
      mitra: string,
      program: SurveyProgram,
      mahasiswa: string,
      penilai: string,
      jabatan: string,
      status: string,
      tanggal: string,
      sumber: string,
      resp?: PartnerSurveyResponse
    ): OverviewRow => {
      const skalaMaks = tmpl?.skala_maks || 5;
      const aspekMap = new Map((tmpl?.aspek || []).map((a) => [a.id, a]));
      const aspekScores = (resp?.answers || []).map((ans) => {
        const asp = aspekMap.get(ans.aspect_id);
        return {
          aspek: asp?.nama_aspek || ans.aspect?.nama_aspek || 'Aspek Penilaian',
          skor: ans.skor,
          bobot: asp?.bobot || 25,
        };
      });
      const weighted = aspekScores.reduce((s, a) => s + a.skor * a.bobot, 0);
      const totalB = aspekScores.reduce((s, a) => s + a.bobot, 0);
      return {
        id,
        responseId: resp?.id,
        mitra,
        program,
        mahasiswa,
        penilai,
        jabatan,
        status,
        skor: totalB > 0 ? Number((weighted / totalB).toFixed(2)) : null,
        skalaMaks,
        tanggal: tanggal.split('T')[0],
        sumber,
        catatan: resp?.komentar,
        aspekScores,
      };
    };

    const rowsFromInv = invitations.map((inv) => {
      const tmpl = templates.find((t) => t.id === inv.template_id);
      const matched = respByInv.get(inv.id);
      return computeRow(
        inv.id,
        tmpl,
        inv.nama_mitra || inv.placement?.partner?.nama_mitra || 'Mitra Industri',
        inv.program || inv.placement?.program || tmpl?.program || 'KP',
        inv.nama_mahasiswa || inv.placement?.student?.nama_lengkap || 'Mahasiswa',
        matched?.nama_pengisi || inv.nama_pembimbing || inv.placement?.partner?.nama_kontak || 'Pembimbing Mitra',
        matched?.jabatan_pengisi || 'Pembimbing Lapangan',
        matched ? 'DIISI' : inv.status,
        matched?.submitted_at || inv.dikirim_at || inv.created_at || '',
        matched?.sumber || inv.dikirim_via || 'EMAIL',
        matched
      );
    });

    const standalone = validResponses
      .filter((r) => !r.invitation_id || !invitations.some((i) => i.id === r.invitation_id))
      .map((r) => {
        const tmpl = templates.find((t) => t.id === r.template_id);
        return computeRow(
          r.id,
          tmpl,
          r.placement?.partner?.nama_mitra || 'Mitra Industri',
          r.placement?.program || tmpl?.program || 'KP',
          r.placement?.student?.nama_lengkap || 'Mahasiswa',
          r.nama_pengisi,
          r.jabatan_pengisi || 'Pembimbing Lapangan',
          'DIISI',
          r.submitted_at || '',
          r.sumber,
          r
        );
      });

    return [...standalone, ...rowsFromInv];
  }, [invitations, responses, templates]);

  const filteredRows = selectedProgram === 'SEMUA' ? overviewRows : overviewRows.filter((r) => r.program === selectedProgram);
  const activeTemplatesCount = templates.filter((t) => t.status === 'AKTIF').length;
  const maxScale = recap?.skala_maks || templates.find((t) => t.id === selectedId)?.skala_maks || 5;
  const avgScore = recap?.rata_rata_skor || 0;
  const filledInvCount = invitations.filter((i) => i.status === 'DIISI').length;
  const totalRespondents = recap?.total_responden || Math.max(filledInvCount, responses.filter((r) => r.status !== 'VOID').length);
  const totalInvitations = recap?.total_undangan || invitations.length;
  const responseRate = recap?.response_rate
    ? Math.round(recap.response_rate)
    : totalInvitations > 0
      ? Math.round((filledInvCount / totalInvitations) * 100)
      : 0;

  const columns: DataTableColumn<OverviewRow>[] = [
    {
      key: 'mitra',
      header: 'Mitra & Mahasiswa',
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-900 text-sm flex items-center gap-2">
            <span>{r.mitra}</span>
            <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">{r.program}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">{r.mahasiswa}</div>
        </div>
      ),
    },
    {
      key: 'penilai',
      header: 'Pembimbing Lapangan',
      render: (r) => (
        <div>
          <div className="text-sm text-slate-800 font-medium">{r.penilai}</div>
          <div className="text-xs text-slate-500">{r.jabatan}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status & Skor',
      render: (r) => (
        <div className="flex items-center gap-2 flex-wrap">
          <StatusBadge status={r.status} size="sm" />
          {r.skor !== null && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
              <Star size={12} className="fill-blue-600 text-blue-600" />
              {r.skor.toFixed(2)} / {r.skalaMaks}.0
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'tanggal',
      header: 'Tanggal',
      render: (r) => <span className="text-xs text-slate-500">{formatDateShort(r.tanggal)}</span>,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) => (
        <button type="button" onClick={() => setDetailRow(r)} className="btn-secondary text-xs px-3 py-1.5">
          <Eye size={13} /> Detail
        </button>
      ),
    },
  ];

  if (!canAccess) {
    return (
      <div className="space-y-6">
        <PageHeader title="Kepuasan Mitra" description="Pemantauan indeks kepuasan dan evaluasi mitra industri terhadap mahasiswa." />
        <div className="card flex items-start gap-3 p-6">
          <ShieldAlert size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Akses Terbatas</h2>
            <p className="text-sm text-slate-600 mt-1">Halaman ini hanya tersedia bagi Koordinator KP/PSI/PDLK dan Ketua Program Studi.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kepuasan Mitra"
        description="Pemantauan indeks kepuasan dan hasil evaluasi mitra industri untuk program KP, PSI, dan PDLK."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {!isKaprodi && (
              <>
                <Link href="/dashboard/kepuasan-mitra/instrumen" className="btn-secondary text-sm">
                  <FileText size={15} /> Instrumen
                </Link>
                <Link href="/dashboard/kepuasan-mitra/pengiriman" className="btn-primary text-sm">
                  <Send size={15} /> Pengiriman &amp; Input
                </Link>
              </>
            )}
            <ExportMenu exportEndpoint={selectedId ? `/surveys/${selectedId}/recap` : undefined} filename="rekap-kepuasan-mitra" />
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Rata-Rata Kepuasan" value={`${avgScore.toFixed(2)} / ${maxScale}.0`} sublabel="Indeks instrumen terpilih" tone="amber" icon={<Star size={21} />} />
        <SrmsStatCard index={1} label="Total Responden" value={`${totalRespondents} Mitra`} sublabel="Evaluasi mitra masuk" tone="blue" icon={<Building2 size={21} />} />
        <SrmsStatCard index={2} label="Tingkat Respons" value={`${responseRate}%`} sublabel={`${filledInvCount} dari ${totalInvitations} undangan`} tone="emerald" icon={<CheckCircle2 size={21} />} />
        <SrmsStatCard index={3} label="Instrumen Aktif" value={`${activeTemplatesCount} Template`} sublabel={`Total ${templates.length} kuesioner`} tone="violet" icon={<Layers size={21} />} />
      </div>

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <WordRevealHeading as="h2" text="Ikhtisar Undangan & Respons Mitra" className="text-base font-semibold text-slate-900" />
            <p className="text-xs text-slate-500 mt-0.5">Daftar status pengisian dan evaluasi kinerja mahasiswa per program penempatan</p>
          </div>
          <MorphingTabBar
            layoutId="kepuasan-mitra-program"
            value={selectedProgram}
            onChange={setSelectedProgram}
            options={PROGRAM_KEYS.map((prog) => ({ value: prog, label: prog === 'SEMUA' ? 'Semua Program' : prog }))}
          />
        </div>

        <MorphingTabContent activeKey={selectedProgram} orderedKeys={PROGRAM_KEYS}>
          <DataTable columns={columns} data={filteredRows} emptyMessage="Belum ada data undangan atau respons evaluasi untuk program ini." />
        </MorphingTabContent>
      </MotionCard>

      <Modal open={Boolean(detailRow)} onClose={() => setDetailRow(null)} title="Detail Evaluasi & Undangan Mitra" size="md">
        {detailRow && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between gap-2"><span>Mitra Industri:</span><span className="font-semibold text-slate-900">{detailRow.mitra}</span></div>
              <div className="flex justify-between gap-2"><span>Mahasiswa &amp; Program:</span><span className="font-semibold text-slate-900">{detailRow.mahasiswa} ({detailRow.program})</span></div>
              <div className="flex justify-between gap-2"><span>Penilai:</span><span className="font-semibold text-slate-900">{detailRow.penilai} — {detailRow.jabatan}</span></div>
              <div className="flex justify-between gap-2"><span>Status &amp; Sumber:</span><span className="font-semibold text-slate-900">{detailRow.status} ({detailRow.sumber})</span></div>
            </div>
            {detailRow.aspekScores.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Rincian Skor Aspek</h4>
                {detailRow.aspekScores.map((a, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-white text-sm">
                    <div>
                      <div className="font-medium text-slate-800">{a.aspek}</div>
                      <div className="text-xs text-slate-500">Bobot {a.bobot}%</div>
                    </div>
                    <span className="font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md text-xs border border-blue-200">
                      {a.skor.toFixed(1)} / {detailRow.skalaMaks}.0
                    </span>
                  </div>
                ))}
              </div>
            )}
            {detailRow.catatan && (
              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <div className="text-xs font-semibold text-slate-700 mb-1">Masukan Pembimbing Mitra</div>
                <p className="text-sm text-slate-600 leading-relaxed">&ldquo;{detailRow.catatan}&rdquo;</p>
              </div>
            )}
            {isKoordinator && detailRow.sumber === 'INPUT_KOORDINATOR' && detailRow.responseId && (
              <div className="flex justify-end pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    if (!detailRow.responseId) return;
                    void surveyService.voidResponse(detailRow.responseId, 'Koreksi input koordinator').then(() => {
                      setResponses(surveyService.getResponses());
                      setDetailRow(null);
                    }).catch(() => undefined);
                  }}
                  className="btn-secondary text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                >
                  Batalkan Input Manual (VOID)
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
