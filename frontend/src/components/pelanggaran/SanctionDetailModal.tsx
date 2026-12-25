'use client';

import React from 'react';
import Modal from '@/components/ui/Modal';
import StatusBadge from '@/components/ui/StatusBadge';
import type { SanctionActivityLog } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import {
  Calendar,
  Clock,
  MapPin,
  FileText,
  Download,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

interface SanctionDetailModalProps {
  log: SanctionActivityLog | null;
  onClose: () => void;
  canVerify?: boolean;
  onApprove?: (log: SanctionActivityLog) => void;
  onReject?: (log: SanctionActivityLog) => void;
}

export default function SanctionDetailModal({
  log,
  onClose,
  canVerify = false,
  onApprove,
  onReject,
}: SanctionDetailModalProps) {
  if (!log) return null;

  const isDataImage = Boolean(log.bukti_url?.startsWith('data:image/'));
  const isDataPdf = Boolean(log.bukti_url?.startsWith('data:application/pdf'));
  const fileLabel = log.bukti_url?.startsWith('data:')
    ? 'Lampiran_Bukti_Pelaksanaan'
    : log.bukti_url?.split('/').pop() || 'Lampiran Bukti';

  return (
    <Modal
      isOpen={!!log}
      onClose={onClose}
      title="Detail & Bukti Pelaksanaan Sanksi"
    >
      <div className="space-y-4 text-xs sm:text-sm">
        {/* Header Mahasiswa & Status */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <p className="font-bold text-slate-900 text-sm">{log.mahasiswa_nama}</p>
            <p className="text-xs text-slate-500 font-mono">NIM: {log.mahasiswa_nim}</p>
          </div>
          <StatusBadge status={log.status} size="md" />
        </div>

        {/* Ringkasan Waktu & Lokasi */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-slate-500 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-500 block">Tanggal</span>
              <span className="font-semibold text-slate-800">{formatDate(log.tanggal)}</span>
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2">
            <Clock className="h-4 w-4 text-blue-600 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-500 block">Durasi</span>
              <span className="font-bold text-blue-700">{log.durasi_jam} Jam</span>
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2">
            <MapPin className="h-4 w-4 text-slate-500 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] text-slate-500 block">Lokasi</span>
              <span className="font-semibold text-slate-800 truncate block">{log.lokasi}</span>
            </div>
          </div>
        </div>

        {/* Uraian Kegiatan */}
        <div className="space-y-1">
          <span className="text-xs font-bold text-slate-700 block">Uraian Pelaksanaan Sanksi</span>
          <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
            {log.uraian_kegiatan}
          </p>
        </div>

        {/* Lampiran Bukti Pelaksanaan */}
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Bukti Pelaksanaan</span>
          {log.bukti_url ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              {isDataImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={log.bukti_url}
                  alt="Bukti pelaksanaan sanksi"
                  className="max-h-56 w-full object-contain rounded-md border border-slate-200 bg-white"
                />
              )}
              {isDataPdf && (
                <iframe
                  src={log.bukti_url}
                  title="Pratinjau Dokumen Bukti"
                  className="w-full h-48 rounded-md border border-slate-200 bg-white"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">{fileLabel}</p>
                    <p className="text-[11px] text-slate-500">
                      {log.bukti_url.startsWith('data:')
                        ? 'Berkas terunggah siap diperiksa'
                        : `Berkas referensi: ${log.bukti_url}`}
                    </p>
                  </div>
                </div>
                {log.bukti_url.startsWith('data:') && (
                  <a
                    href={log.bukti_url}
                    download={fileLabel}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-blue-700 hover:bg-blue-50 shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh</span>
                  </a>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">Tidak ada lampiran bukti.</p>
          )}
        </div>

        {/* Catatan Verifikator (jika ada) */}
        {log.catatan_verifikator && (
          <div
            className={`p-3 rounded-lg border text-xs space-y-0.5 ${
              log.status === 'DITOLAK'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <span className="font-bold block">Catatan Verifikator</span>
            <p>{log.catatan_verifikator}</p>
            {log.diverifikasi_oleh && (
              <p className="text-[11px] opacity-80 pt-0.5">Oleh: {log.diverifikasi_oleh}</p>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 flex-wrap">
          {canVerify && onApprove && onReject ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onApprove(log)}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{log.status === 'MENUNGGU' ? 'Setujui' : 'Ubah ke Terverifikasi'}</span>
              </button>
              <button
                onClick={() => onReject(log)}
                className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 inline-flex items-center gap-1.5"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>{log.status === 'MENUNGGU' ? 'Tolak' : 'Ubah ke Ditolak'}</span>
              </button>
            </div>
          ) : (
            <span />
          )}
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-900 ml-auto"
          >
            Tutup
          </button>
        </div>
      </div>
    </Modal>
  );
}
