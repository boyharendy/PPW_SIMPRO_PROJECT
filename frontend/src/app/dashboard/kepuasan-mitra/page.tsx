'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Eye, FileText, Send, Star, ShieldAlert, Search } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ExportMenu } from '@/components/ui/ExportMenu';
import Modal from '@/components/ui/Modal';
import LoadErrorNotice, { errorText, loadOk } from '@/components/ui/LoadErrorNotice';
import { formatDateShort } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { referenceService, surveyService } from '@/lib/api';
import type { SurveyRecap } from '@/lib/types/api';
import type { Partner, PartnerSurveyResponse, PartnerSurveyInvitation, PartnerSurveyTemplate, SurveyProgram } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';
import SurveyRecapPanel from '@/components/kepuasan-mitra/SurveyRecapPanel';
import VoidManualResponseButton from '@/components/kepuasan-mitra/VoidManualResponseButton';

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
  const [searchQuery, setSearchQuery] = useState('');
  const [detailRow, setDetailRow] = useState<OverviewRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [srvRes, invRes, respRes] = await Promise.all([loadOk(surveyService.getSurveys()), loadOk(surveyService.getInvitations()), loadOk(surveyService.getResponses())]);
        if (!active) return;
        const srvList = Array.isArray(srvRes.data) ? srvRes.data : [];
        const invList = Array.isArray(invRes.data) ? invRes.data : [];
        setTemplates(srvList);
        setInvitations(invList);
        setResponses(respRes.data);
        const preferred = srvList.find((t) => t.status === 'AKTIF') || srvList[0];
        setSelectedId((prev) => (prev && srvList.some((t) => t.id === prev) ? prev : preferred?.id || ''));
        setLoadError(null);
      } catch (err) {
        if (!active) return;
        setResponses([]);
        setLoadError(errorText(err, 'Data kepuasan mitra gagal dimuat.'));
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [user.activeRole, reloadKey]);

  const [recapLoading, setRecapLoading] = useState(false);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setRecapLoading(true);
    });
    surveyService
      .getRecap(selectedId)
      .then((res) => {
        if (active) setRecap(res.success && res.data ? res.data : null);
        if (active && !res.success) setLoadError(res.message || 'Rekap kepuasan mitra gagal dimuat.');
      })
      .catch((err) => {
        if (!active) return;
        setRecap(null);
        setLoadError(errorText(err, 'Rekap kepuasan mitra gagal dimuat.'));
      })
      .finally(() => {
        if (active) setRecapLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId, user.activeRole, reloadKey]);

  // Data induk mitra (referensi) untuk menamai indeks per mitra pada rekap.
  const [refPartners, setRefPartners] = useState<Partner[]>([]);
  useEffect(() => {
    let active = true;
    referenceService
      .getPartners()
      .then((res) => {
        if (active && Array.isArray(res.data)) setRefPartners(res.data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // partner_id → nama mitra untuk indeks per mitra pada rekap.
  const partnerNames = useMemo(() => {
    const map = new Map<string, string>();
    refPartners.forEach((p) => {
      if (p.id && p.nama_mitra) map.set(p.id, p.nama_mitra);
    });
    invitations.forEach((inv) => {
      const partner = inv.placement?.partner;
      const id = inv.placement?.partner_id || partner?.id;
      const name = inv.nama_mitra || partner?.nama_mitra;
      if (id && name) map.set(id, name);
    });
    responses.forEach((r) => {
      const partner = r.placement?.partner;
      if (partner?.id && partner.nama_mitra) map.set(partner.id, partner.nama_mitra);
    });
    return map;
  }, [invitations, responses, refPartners]);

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

  const filteredRows = useMemo(() => {
    const byProgram = selectedProgram === 'SEMUA' ? overviewRows : overviewRows.filter((r) => r.program === selectedProgram);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byProgram;
    return byProgram.filter(
      (r) =>
        r.mitra.toLowerCase().includes(q) ||
        r.mahasiswa.toLowerCase().includes(q) ||
        r.penilai.toLowerCase().includes(q)
    );
  }, [overviewRows, selectedProgram, searchQuery]);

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
        description={
          isKoordinator
            ? 'Kelola instrumen kuesioner, distribusi tautan evaluasi, dan pencatatan respons mitra KP, PSI, serta PDLK.'
            : 'Pemantauan indeks kepuasan, tingkat respons, dan hasil evaluasi mitra industri lintas program prodi.'
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isKoordinator ? (
              <>
                <Link href="/dashboard/kepuasan-mitra/instrumen" className="btn-secondary text-sm">
                  <FileText size={15} /> Instrumen
                </Link>
                <Link href="/dashboard/kepuasan-mitra/pengiriman" className="btn-primary text-sm">
                  <Send size={15} /> Pengiriman &amp; Input
                </Link>
              </>
            ) : null}
            <ExportMenu exportEndpoint={selectedId ? `/surveys/${selectedId}/recap` : undefined} filename="rekap-kepuasan-mitra" />
          </div>
        }
      />

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />}

      <SurveyRecapPanel
        recap={recap}
        loading={recapLoading}
        templates={templates}
        selectedId={selectedId}
        onSelect={setSelectedId}
        partnerNames={partnerNames}
      />

      <MotionCard index={1} interactive={false} className="card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <WordRevealHeading as="h2" text="Ikhtisar Undangan & Respons Mitra" className="text-base font-semibold text-slate-900" />
            <p className="text-xs text-slate-500 mt-0.5">Klik baris untuk melihat rincian evaluasi kinerja mahasiswa</p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative w-full sm:w-60">
              <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Cari mitra, mahasiswa, atau pembimbing"
                placeholder="Cari mitra atau mahasiswa…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="input-field pl-9 py-1.5 text-sm"
              />
            </div>
            <MorphingTabBar
              layoutId="kepuasan-mitra-program"
              value={selectedProgram}
              onChange={setSelectedProgram}
              options={PROGRAM_KEYS.map((prog) => ({ value: prog, label: prog === 'SEMUA' ? 'Semua Program' : prog }))}
            />
          </div>
        </div>

        <MorphingTabContent activeKey={selectedProgram} orderedKeys={PROGRAM_KEYS}>
          <DataTable
            columns={columns}
            data={filteredRows}
            onRowClick={(row) => setDetailRow(row)}
            emptyMessage={loadError ? 'Data belum dapat ditampilkan.' : 'Belum ada data undangan atau respons evaluasi untuk filter ini.'}
          />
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
                <h4 className="text-xs font-semibold text-slate-700">Rincian Skor Aspek</h4>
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
              <VoidManualResponseButton
                onVoid={async () => {
                  await surveyService.voidResponse(detailRow.responseId || '', 'Koreksi input koordinator');
                  setResponses((await surveyService.getResponses()).data);
                  setDetailRow(null);
                }}
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
