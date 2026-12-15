import { ReactNode } from 'react';
import { Edit2, Trash2, Inbox } from 'lucide-react';

export interface DataTableColumn<T = any> {
  key: string;
  header: string | ReactNode;
  render?: (row: T) => ReactNode;
  className?: string;
}

export interface DataTableProps<T = any> {
  columns: DataTableColumn<T>[];
  data: T[];
  emptyMessage?: string;
  searchKey?: string;
  searchPlaceholder?: string;
  className?: string;
  onRowClick?: (row: T) => void;
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => void;
}

export function DataTable<T = any>({
  columns,
  data = [],
  emptyMessage = 'Tidak ada data',
  onRowClick,
  onEdit,
  onDelete,
}: DataTableProps<T>) {
  const hasActions = Boolean(onEdit || onDelete);
  const safeData = Array.isArray(data) ? data.filter((row): row is T => row != null) : [];

  return (
    <div className="overflow-x-auto rounded-2xl bg-white">
      <table className="dt-responsive w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-slate-200/80 bg-[#F8FAFC]">
            {columns.map((col, idx) => (
              <th
                key={col.key}
                className={`px-4 py-3 text-left text-xs font-semibold text-slate-600 ${
                  idx === 0 ? 'rounded-tl-xl' : ''
                } ${!hasActions && idx === columns.length - 1 ? 'rounded-tr-xl' : ''} ${
                  col.className || ''
                }`}
              >
                {col.header}
              </th>
            ))}
            {hasActions && (
              <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 rounded-tr-xl w-24">
                Aksi
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {safeData.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + (hasActions ? 1 : 0)}
                className="dt-empty px-4 py-12 text-center text-slate-500"
              >
                <div className="flex flex-col items-center justify-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                    <Inbox size={18} aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-slate-500">{emptyMessage}</p>
                </div>
              </td>
            </tr>
          ) : (
            safeData.map((row, i) => (
              <tr
                key={i}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={(e) => {
                  if (
                    (e.target as HTMLElement).closest(
                      'button, a, input, select, textarea, [role="button"]'
                    )
                  ) {
                    return;
                  }
                  onRowClick?.(row);
                }}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                className={`bg-white hover:bg-slate-50/90 transition-colors duration-150 ${
                  onRowClick
                    ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600'
                    : ''
                }`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    // Label kolom untuk tampilan kartu di layar kecil (CSS .governance-ui .dt-responsive).
                    data-label={typeof col.header === 'string' ? col.header : undefined}
                    className={`px-4 py-3.5 text-slate-700 align-middle ${col.className || ''}`}
                  >
                    {col.render
                      ? col.render(row)
                      : ((row as Record<string, unknown>)?.[col.key] as ReactNode) ?? '-'}
                  </td>
                ))}
                {hasActions && (
                  <td data-label="Aksi" className="px-4 py-3.5 text-right align-middle">
                    <div className="flex items-center justify-end gap-1.5">
                      {onEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit(row);
                          }}
                          className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-blue-50 hover:text-blue-600 transition-colors cursor-pointer"
                          title="Edit Data"
                          aria-label="Edit Data"
                        >
                          <Edit2 size={14} />
                        </button>
                      )}
                      {onDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(row);
                          }}
                          className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                          title="Hapus Data"
                          aria-label="Hapus Data"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default DataTable;
