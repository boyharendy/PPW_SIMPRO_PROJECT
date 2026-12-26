'use client';

import React, { useState, useRef } from 'react';
import { Download, FileSpreadsheet, FileText, ChevronDown, Check } from 'lucide-react';
import AnimatedDropdown from '@/components/ui/AnimatedDropdown';
import { ensureRoleSessionToken, resolveApiBaseUrl, tokenStorage } from '@/lib/api/client';

export interface ExportMenuProps {
  onExport?: (format: 'xlsx' | 'pdf') => void;
  exportEndpoint?: string;
  /**
   * Untuk rekap yang disusun di halaman (mis. lingkup milik Dosen): tabel yang sedang tampil
   * dikirim ke POST /exports/render agar menjadi berkas .xlsx / .pdf asli.
   */
  serverRender?: boolean;
  title?: string;
  filename?: string;
  className?: string;
}

export function ExportMenu({
  onExport,
  exportEndpoint,
  serverRender = false,
  title = 'Ekspor Laporan',
  filename = 'rekap-laporan-simpro',
  className = '',
}: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState<'xlsx' | 'pdf' | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Baris laporan dari tabel yang sedang tampil. Baris kepala (<th>) dikapitalkan supaya
  // pembuat berkas server mengenalinya sebagai kepala tabel.
  // Teks sel dengan spasi antar-elemen, supaya mis. kode dan nama mata kuliah tidak menempel.
  const cellText = (cell: Element): string => {
    const copy = cell.cloneNode(true) as Element;
    copy.querySelectorAll('*').forEach((el) => el.after(' '));
    return (copy.textContent || '').replace(/\s+/g, ' ').replace(/ ([,.;:%)])/g, '$1').trim();
  };

  const collectTableRows = (): string[][] => {
    const rows: string[][] = [];
    const pageTitle = document.querySelector('h1')?.textContent?.trim() || 'Laporan Rekapitulasi SIMPRO';
    rows.push([pageTitle]);
    rows.push([`Diekspor pada: ${new Date().toLocaleString('id-ID')}`]);
    rows.push([]);

    const tables = document.querySelectorAll('table');
    if (tables.length > 0) {
      tables.forEach((table) => {
        // Kolom Aksi hanya berisi tombol, jadi tidak ikut ke berkas laporan.
        const actionIndex = Array.from(table.querySelectorAll('thead th')).findIndex(
          (th) => th.textContent?.trim().toLowerCase() === 'aksi'
        );
        table.querySelectorAll('tr').forEach((tr) => {
          const isHead = tr.querySelectorAll('td').length === 0;
          const cells = Array.from(tr.querySelectorAll('th, td')).filter((_, i) => i !== actionIndex).map((cell) => {
            const text = cellText(cell);
            return isHead ? text.toUpperCase() : text;
          });
          if (cells.length > 0) rows.push(cells);
        });
        rows.push([]);
      });
    } else {
      document.querySelectorAll('.card').forEach((card) => {
        const text = (card.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) rows.push([text]);
      });
    }
    return rows;
  };

  const triggerTableCsvDownload = (baseFilename: string) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const rows = collectTableRows().map((r) => r.map((text) => `"${text.replace(/"/g, '""')}"`));
    const csvContent = '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${baseFilename}-${new Date().toLocaleDateString('en-CA')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const saveBlob = (blob: Blob, contentType: string) => {
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    const ext = contentType.includes('pdf') ? 'pdf' : contentType.includes('spreadsheetml') ? 'xlsx' : 'csv';
    link.setAttribute('download', `${filename}-${new Date().toLocaleDateString('en-CA')}.${ext}`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(downloadUrl);
  };

  const downloadFromBackend = async (format: 'xlsx' | 'pdf'): Promise<boolean> => {
    if (!exportEndpoint || typeof window === 'undefined') return false;
    try {
      const activeRole = tokenStorage.getActiveRole() || 'KAPRODI';
      const token = await ensureRoleSessionToken(activeRole);
      const separator = exportEndpoint.includes('?') ? '&' : '?';
      const url = `${resolveApiBaseUrl()}${exportEndpoint.startsWith('/') ? exportEndpoint : `/${exportEndpoint}`}${separator}format=${format}`;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return false;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) return false;

      saveBlob(await res.blob(), contentType);
      return true;
    } catch {
      return false;
    }
  };

  const renderOnServer = async (format: 'xlsx' | 'pdf'): Promise<boolean> => {
    if (typeof window === 'undefined') return false;
    try {
      const activeRole = tokenStorage.getActiveRole() || 'KAPRODI';
      const token = await ensureRoleSessionToken(activeRole);
      const res = await fetch(`${resolveApiBaseUrl()}/exports/render`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ format, filename, rows: collectTableRows() }),
      });
      if (!res.ok) return false;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) return false;
      saveBlob(await res.blob(), contentType);
      return true;
    } catch {
      return false;
    }
  };

  const [exportError, setExportError] = useState<string | null>(null);

  const handleExport = async (format: 'xlsx' | 'pdf') => {
    setDownloading(format);
    setExportError(null);
    if (onExport) {
      onExport(format);
    } else if (exportEndpoint) {
      // Berkas .xlsx / .pdf dibuat server dari data rekap yang sama dengan tampilan.
      const downloaded = await downloadFromBackend(format);
      if (!downloaded) {
        setExportError('Berkas belum dapat dibuat. Periksa koneksi lalu coba lagi.');
        setDownloading(null);
        return;
      }
    } else if (serverRender) {
      // Tabel yang sedang tampil (sudah dibatasi sesuai peran) diubah server menjadi .xlsx/.pdf.
      const rendered = await renderOnServer(format);
      if (!rendered) {
        setExportError('Berkas belum dapat dibuat. Periksa koneksi lalu coba lagi.');
        setDownloading(null);
        return;
      }
    } else if (format === 'pdf') {
      if (typeof window !== 'undefined') {
        window.print();
      }
    } else {
      triggerTableCsvDownload(filename);
    }
    setTimeout(() => {
      setDownloading(null);
      setOpen(false);
    }, 600);
  };

  const realFiles = Boolean(exportEndpoint || serverRender);
  const spreadsheetLabel = realFiles ? 'Excel (.xlsx)' : 'Spreadsheet (.csv)';
  const pdfLabel = realFiles ? 'PDF (.pdf)' : 'Cetak / simpan PDF';

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!open)}
        className="btn-secondary text-sm px-3.5 py-2 flex items-center gap-2 cursor-pointer"
        aria-haspopup="true"
        aria-expanded={open}
      >
        <Download size={14} className="text-slate-500" />
        <span className="font-semibold">{title}</span>
        <ChevronDown
          size={14}
          className={`text-slate-400 transition-transform duration-200 ease-out ${
            open ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>

      <AnimatedDropdown
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        className="w-56 py-1.5"
      >
        <button
          type="button"
          onClick={() => void handleExport('xlsx')}
          className="anime-dropdown-item w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center justify-between transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet size={16} className="text-emerald-700" />
            <span>{spreadsheetLabel}</span>
          </div>
          {downloading === 'xlsx' && <Check size={14} className="text-emerald-700" />}
        </button>

        <button
          type="button"
          onClick={() => void handleExport('pdf')}
          className="anime-dropdown-item w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center justify-between transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <FileText size={16} className="text-rose-700" />
            <span>{pdfLabel}</span>
          </div>
          {downloading === 'pdf' && <Check size={14} className="text-rose-700" />}
        </button>
        {exportError && (
          <p role="alert" className="mx-3.5 mt-1 mb-0.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
            {exportError}
          </p>
        )}
      </AnimatedDropdown>
    </div>
  );
}

export default ExportMenu;
