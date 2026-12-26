'use client';

import { useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { authService } from '@/lib/api';
import { isEmailCode, passwordProblem } from '@/lib/password-rules';
import InlineAlert from '@/components/ui/InlineAlert';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import EmailCodeStep from './EmailCodeStep';

const EMPTY = { current: '', next: '', confirm: '' };

const FIELDS = [
  { key: 'current', label: 'Kata sandi saat ini', autoComplete: 'current-password' },
  { key: 'next', label: 'Kata sandi baru', autoComplete: 'new-password' },
  { key: 'confirm', label: 'Ulangi kata sandi baru', autoComplete: 'new-password' },
] as const;

export default function ChangePasswordForm({ hasPassword, gmail }: { hasPassword: boolean; gmail: string }) {
  const [values, setValues] = useState(EMPTY);
  const [visible, setVisible] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cancelCode = () => {
    setSentTo(null);
    setCode('');
    setErrorMsg(null);
  };

  /** Tanpa kode, server mengirim kode ke Gmail yang dikaitkan; tanpa Gmail, kata sandi langsung diganti. */
  const submit = async (kode?: string) => {
    if (!hasPassword || isSaving) return;
    setNotice(null);
    const problem = passwordProblem(values) ?? (kode !== undefined && !isEmailCode(kode) ? 'Isi enam angka kode dari email Anda.' : null);
    setErrorMsg(problem);
    if (problem) return;
    setIsSaving(true);
    try {
      const { data } = await authService.changePassword({ password_lama: values.current, password_baru: values.next, kode });
      if (data?.perlu_kode) {
        setSentTo(data.gmail);
        setCode('');
        return;
      }
      cancelCode();
      setValues(EMPTY);
      setVisible(false);
      setNotice('Kata sandi berhasil diganti.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kata sandi gagal diganti.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <MotionCard index={1} interactive={false} className="card">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(sentTo ? code : undefined);
        }}
        noValidate
        className="space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-blue-600" aria-hidden="true" />
            <WordRevealHeading as="h3" text="Ganti Kata Sandi" className="text-base font-semibold text-slate-900" />
          </div>
          {hasPassword && !sentTo && (
            <button
              type="button"
              onClick={() => setVisible((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {visible ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
              {visible ? 'Sembunyikan' : 'Tampilkan'}
            </button>
          )}
        </div>

        {!hasPassword && (
          <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
            Akun ini belum memakai kata sandi. Formulir ini aktif setelah Anda masuk lewat halaman login.
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
            {notice}
          </p>
        )}
        <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />

        {hasPassword && !sentTo && (
          <p className="text-sm text-slate-600">
            {gmail
              ? `Kode konfirmasi akan dikirim ke ${gmail} sebelum kata sandi diganti.`
              : 'Kaitkan Gmail lebih dulu supaya setiap penggantian kata sandi dikonfirmasi lewat email.'}
          </p>
        )}

        <fieldset disabled={!hasPassword || isSaving} className="space-y-4 disabled:opacity-60">
          {sentTo && (
            <EmailCodeStep id="sandi-kode" sentTo={sentTo} code={code} onChange={setCode} onResend={() => void submit()} onCancel={cancelCode} />
          )}
          {!sentTo && FIELDS.map(({ key, label, autoComplete }) => (
            <div key={key}>
              <label className="label" htmlFor={`sandi-${key}`}>{label}</label>
              <input
                id={`sandi-${key}`}
                type={visible ? 'text' : 'password'}
                autoComplete={autoComplete}
                value={values[key]}
                onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                className="input-field"
                aria-describedby={key === 'next' ? 'sandi-next-hint' : undefined}
              />
              {key === 'next' && <p id="sandi-next-hint" className="text-xs text-slate-500 mt-1">Minimal 8 karakter.</p>}
            </div>
          ))}
          <div className="flex justify-end">
            <button type="submit" className="btn-primary text-sm">{isSaving ? 'Memproses...' : gmail && !sentTo ? 'Kirim Kode' : 'Ganti Kata Sandi'}</button>
          </div>
        </fieldset>
      </form>
    </MotionCard>
  );
}
