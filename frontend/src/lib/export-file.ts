// Ekspor laporan di sisi browser: CSV (dibuka Excel) dan dokumen Word
// sederhana. PDF memakai dialog cetak browser (Simpan sebagai PDF).

type Cell = string | number | boolean | null | undefined;

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const csvCell = (value: Cell) => `"${String(value ?? '').replace(/"/g, '""')}"`;

/** Unduh tabel sebagai CSV (UTF-8 dengan BOM agar karakter Indonesia terbaca di Excel). */
export function downloadCsv(fileName: string, header: string[], rows: Cell[][]): void {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  triggerDownload(new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' }), fileName);
}

const htmlCell = (value: Cell) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Unduh tabel sebagai dokumen Word (.doc berbasis HTML, dapat dibuka & disunting di Word). */
export function downloadWordTable(fileName: string, title: string, header: string[], rows: Cell[][]): void {
  const head = header.map((h) => `<th>${htmlCell(h)}</th>`).join('');
  const body = rows.map((r) => `<tr>${r.map((c) => `<td>${htmlCell(c)}</td>`).join('')}</tr>`).join('');
  const html =
    `<html><head><meta charset="utf-8"><title>${htmlCell(title)}</title>` +
    '<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt}table{border-collapse:collapse;width:100%}' +
    'th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}</style></head>' +
    `<body><h2>${htmlCell(title)}</h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  triggerDownload(new Blob([`\uFEFF${html}`], { type: 'application/msword' }), fileName);
}

/** Buka dialog cetak browser; pengguna memilih "Simpan sebagai PDF". */
export function printAsPdf(): void {
  window.print();
}
