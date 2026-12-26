import { AlertTriangle } from 'lucide-react';

export interface InlineAlertProps {
  message: string | null;
  onDismiss?: () => void;
  className?: string;
}

/** Banner error sederhana untuk kegagalan memuat/menyimpan data. */
export function InlineAlert({ message, onDismiss, className = '' }: InlineAlertProps) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className={`p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs sm:text-sm flex items-start justify-between gap-2 shadow-xs ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-red-600 flex-shrink-0 mt-0.5" />
        <span className="font-medium">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pesan"
          className="text-red-500 hover:text-red-800 font-bold ml-2 text-base leading-none"
        >
          ×
        </button>
      )}
    </div>
  );
}

export default InlineAlert;
