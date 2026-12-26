interface Props {
  id: string;
  sentTo: string;
  code: string;
  onChange: (code: string) => void;
  onResend: () => void;
  onCancel: () => void;
}

const LINK_CLASS = 'text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-4 cursor-pointer';

/** Langkah kedua: mengetik kode enam angka yang dikirim ke email. */
export default function EmailCodeStep({ id, sentTo, code, onChange, onResend, onCancel }: Props) {
  return (
    <div className="space-y-3">
      <p role="status" className="text-sm text-slate-700 bg-blue-50 border border-blue-200 rounded-xl p-3">
        Kode sudah dikirim ke <span className="font-semibold">{sentTo}</span> dan berlaku 10 menit. Periksa juga folder Spam.
      </p>
      <div>
        <label className="label" htmlFor={id}>Kode dari email</label>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          value={code}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
          className="input-field max-w-44 text-lg font-semibold tracking-[0.3em]"
        />
      </div>
      <div className="flex gap-4">
        <button type="button" onClick={onResend} className={LINK_CLASS}>Kirim ulang kode</button>
        <button type="button" onClick={onCancel} className={LINK_CLASS}>Batal</button>
      </div>
    </div>
  );
}
