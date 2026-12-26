'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/lib/context';
import InlineAlert from '@/components/ui/InlineAlert';

/** Halaman dasbor hanya tampil bila ada sesi; tanpa sesi pengguna diarahkan ke halaman login. */
export default function RequireSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { isSignedOut, isLoadingSession, sessionMessage, dismissSessionMessage } = useApp();

  useEffect(() => {
    if (isSignedOut) router.replace('/login');
  }, [isSignedOut, router]);

  // Selama sesi diperiksa, kerangka dasbor belum ditampilkan supaya nama akun lain tidak sempat terlihat.
  if (isSignedOut || isLoadingSession) {
    return (
      <div className="h-dvh bg-[#F5F7FB] flex items-center justify-center" role="status" aria-label="Memuat SIMPRO">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <>
      {children}
      {sessionMessage && (
        <div className="fixed bottom-4 inset-x-4 sm:left-auto sm:w-96 z-50">
          <InlineAlert message={sessionMessage} onDismiss={dismissSessionMessage} />
        </div>
      )}
    </>
  );
}
