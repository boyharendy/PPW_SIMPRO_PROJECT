'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useApp } from '@/lib/context';
import { forgetLogin, rememberLogin, savedUsername } from '@/lib/saved-login';
import InlineAlert from '@/components/ui/InlineAlert';
import LogoImage from '@/components/Logo/LogoLogin.png';
import LoginBackdrop from './LoginBackdrop';

const FIELD_CLASS =
  'input-field h-11 rounded-lg border-slate-400 bg-white pl-11 font-medium text-slate-900 focus:border-[#0244B0] focus:shadow-[0_0_0_3px_rgba(2,68,176,0.15)]';

/** Pesan kegagalan masuk; gangguan jaringan tidak ditampilkan sebagai pesan teknis peramban. */
function loginError(err: unknown): string {
  if (err instanceof ApiError && err.status >= 400 && err.status !== 408 && err.status !== 500) return err.message;
  return 'Server belum dapat dihubungi. Coba lagi beberapa saat.';
}

export default function LoginPage() {
  const router = useRouter();
  const { isSignedOut, isLoadingSession, sessionMessage, login } = useApp();
  // Isian dibaca dari formulirnya, supaya kata sandi yang diisikan peramban tidak tertimpa saat halaman digambar ulang.
  const formRef = useRef<HTMLFormElement>(null);
  const [visible, setVisible] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sudah punya sesi (atau baru saja masuk): langsung ke dasbor.
  useEffect(() => {
    if (!isLoadingSession && !isSignedOut) router.replace('/dashboard');
  }, [isLoadingSession, isSignedOut, router]);

  useEffect(() => {
    const form = formRef.current;
    const saved = savedUsername();
    if (!form || !saved) return;
    const field = form.elements.namedItem('username') as HTMLInputElement;
    if (!field.value) field.value = saved;
    (form.elements.namedItem('simpan') as HTMLInputElement).checked = true;
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isBusy) return;
    const fields = new FormData(e.currentTarget);
    const username = String(fields.get('username') ?? '').trim();
    const password = String(fields.get('password') ?? '');
    const remember = fields.has('simpan');
    if (!username || !password) {
      setErrorMsg('Isi username dan kata sandi terlebih dahulu.');
      return;
    }
    setIsBusy(true);
    setErrorMsg(null);
    try {
      await login({ username, password }, remember);
      if (remember) rememberLogin(username, password);
      else forgetLogin();
    } catch (err) {
      setErrorMsg(loginError(err));
      setIsBusy(false);
    }
  };

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-[#DCE7F8] flex items-center justify-center px-4 py-4 font-[Inter,var(--font-sans)]">
      <div className="absolute inset-0 -z-10">
        <LoginBackdrop />
      </div>

      <div className="w-full max-w-[440px] rounded-2xl border border-[#B9CBEA] bg-white px-6 py-6 sm:px-8 sm:py-6 shadow-[0_24px_60px_-18px_rgba(20,60,120,0.45)]">
        <div className="flex items-center justify-center gap-3">
          <Image src={LogoImage} alt="" priority className="h-[52px] w-auto" />
          <span aria-hidden="true" className="h-9 w-px bg-[#5B6F95]" />
          <p className="text-[28px] leading-none font-extrabold tracking-tight text-[#071B40]">SIMPRO</p>
        </div>
        <p className="mt-2 text-center text-[13px] font-medium text-slate-700">Sistem Informasi Manajemen Program Studi</p>

        <div className="mt-4 flex items-center gap-4">
          <span aria-hidden="true" className="h-px flex-1 bg-[#5B6F95]" />
          <h1 className="text-2xl font-extrabold tracking-wide text-[#071B40]">LOGIN</h1>
          <span aria-hidden="true" className="h-px flex-1 bg-[#5B6F95]" />
        </div>
        <p className="mt-1 mb-4 text-center text-[13px] font-medium text-slate-700">Gunakan username dan kata sandi akun prodi Anda.</p>

        <InlineAlert message={errorMsg ?? sessionMessage} className="mb-4" />

        <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} noValidate>
          <fieldset disabled={isBusy} className="space-y-3.5">
            <div>
              <label className="label text-[13px] font-bold text-[#071B40]" htmlFor="login-username">Username</label>
              <div className="relative">
                <UserRound size={18} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600" />
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="username"
                  className={FIELD_CLASS}
                />
              </div>
            </div>
            <div>
              <label className="label text-[13px] font-bold text-[#071B40]" htmlFor="login-password">Kata sandi</label>
              <div className="relative">
                <LockKeyhole size={18} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600" />
                <input
                  id="login-password"
                  name="password"
                  type={visible ? 'text' : 'password'}
                  autoComplete="current-password"
                  className={`${FIELD_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setVisible((prev) => !prev)}
                  aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute inset-y-0 right-0 w-11 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>
            <label className="flex w-fit cursor-pointer items-center gap-2.5 text-[13px] font-medium text-slate-700">
              <input type="checkbox" name="simpan" className="h-4 w-4 cursor-pointer rounded accent-[#0244B0]" />
              Simpan login
            </label>
            <button
              type="submit"
              className="relative flex h-11 w-full items-center justify-center rounded-lg bg-[#0244B0] text-[15px] font-bold text-white transition-colors hover:bg-[#02388F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0244B0] disabled:cursor-wait disabled:opacity-70 cursor-pointer"
            >
              {isBusy ? 'Memproses...' : 'Masuk'}
              <ArrowRight size={20} aria-hidden="true" className="absolute right-4" />
            </button>
          </fieldset>
        </form>

        <p className="mt-4 text-center text-[13px] font-medium text-slate-700">Belum punya akun atau lupa sandi? Hubungi Admin Prodi.</p>
        <p className="mt-4 border-t border-[#A9BAD6] pt-3.5 text-center text-[13px] font-medium text-slate-700">
          Ingin memeriksa aduan?{' '}
          <Link href="/aduan/lacak" className="font-bold text-[#0244B0] underline underline-offset-4 hover:text-[#02388F]">Lacak tiket aduan</Link>
        </p>
      </div>
    </main>
  );
}
