'use client';

import { useState } from 'react';
import { Mail } from 'lucide-react';
import { authService } from '@/lib/api';
import { isEmailCode } from '@/lib/password-rules';
import InlineAlert from '@/components/ui/InlineAlert';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import EmailCodeStep from './EmailCodeStep';

interface Props {
  gmail: string;
  onLinked: (gmail: string) => void;
}

export default function LinkGmailForm({ gmail, onLinked }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const close = () => {
    setIsOpen(false);
    setAddress('');
    setPassword('');
    setSentTo(null);
    setCode('');
    setErrorMsg(null);
  };

  /** Tanpa kode, server mengirim kode ke alamat baru; dengan kode yang benar, alamatnya disimpan. */
  const submit = async (kode?: string) => {
    if (isSaving) return;
    const target = address.trim().toLowerCase();
    if (!target || !password) return setErrorMsg('Isi alamat Gmail dan kata sandi Anda.');
    if (kode !== undefined && !isEmailCode(kode)) return setErrorMsg('Isi enam angka kode dari email Anda.');
    setErrorMsg(null);
    setNotice(null);
    setIsSaving(true);
    try {
      const { data } = await authService.linkGmail({ gmail: target, password_lama: password, kode });
      if (data?.perlu_kode) {
        setSentTo(data.gmail);
        setCode('');
        return;
      }
      onLinked(target);
      close();
      setNotice('Gmail berhasil dikaitkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gmail gagal dikaitkan.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <MotionCard index={1} interactive={false} className="card space-y-4">
      <div className="flex items-center gap-2">
        <Mail size={16} className="text-blue-600" aria-hidden="true" />
        <WordRevealHeading as="h3" text="Gmail" className="text-base font-semibold text-slate-900" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 break-words">{gmail || 'Belum dikaitkan'}</p>
          <p className="text-xs text-slate-500 mt-0.5">Menerima kode dan pemberitahuan saat kata sandi diganti. Username Anda tetap.</p>
        </div>
        {!isOpen && (
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setIsOpen(true);
            }}
            className="btn-secondary text-sm"
          >
            {gmail ? 'Ganti Gmail' : 'Kaitkan Gmail'}
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3">{notice}</p>
      )}

      {isOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(sentTo ? code : undefined);
          }}
          noValidate
          className="space-y-4 border-t border-slate-200 pt-4"
        >
          <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />
          <fieldset disabled={isSaving} className="space-y-4 disabled:opacity-60">
            {sentTo ? (
              <EmailCodeStep id="gmail-kode" sentTo={sentTo} code={code} onChange={setCode} onResend={() => void submit()} onCancel={close} />
            ) : (
              <>
                <div>
                  <label className="label" htmlFor="gmail-alamat">Alamat Gmail</label>
                  <input
                    id="gmail-alamat"
                    type="email"
                    autoComplete="email"
                    placeholder="nama@gmail.com"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="gmail-sandi">Kata sandi SIMPRO Anda</label>
                  <input
                    id="gmail-sandi"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input-field"
                    aria-describedby="gmail-sandi-hint"
                  />
                  <p id="gmail-sandi-hint" className="text-xs text-slate-500 mt-1">Bukan kata sandi Gmail.</p>
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              {!sentTo && <button type="button" onClick={close} className="btn-secondary text-sm">Batal</button>}
              <button type="submit" className="btn-primary text-sm">
                {isSaving ? 'Memproses...' : sentTo ? 'Simpan Gmail' : 'Kirim Kode'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </MotionCard>
  );
}
