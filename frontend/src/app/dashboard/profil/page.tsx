'use client';

import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { useApp } from '@/lib/context';
import { userService } from '@/lib/api';
import { profileFields } from '@/lib/account-profile';
import type { UserSession } from '@/lib/types/api';
import PageHeader from '@/components/ui/PageHeader';
import InlineAlert from '@/components/ui/InlineAlert';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import ChangePasswordForm from '@/components/profil/ChangePasswordForm';
import LinkGmailForm from '@/components/profil/LinkGmailForm';

export default function ProfilePage() {
  const { user } = useApp();
  const [profile, setProfile] = useState<UserSession | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    userService.getMyProfile().then((res) => {
      if (!active) return;
      setProfile(res.data);
      setErrorMsg(null);
    }).catch((err) => {
      if (!active) return;
      setProfile(null);
      setErrorMsg(err instanceof Error ? `Profil belum dapat dimuat: ${err.message}` : 'Profil belum dapat dimuat.');
    });
    return () => {
      active = false;
    };
  }, [user.id, user.activeRole]);

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <PageHeader title="Profil Saya" description="Informasi akun, Gmail, dan kata sandi Anda." />
      <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />

      {!profile && !errorMsg && <div className="card h-64 animate-pulse" aria-busy="true" aria-label="Memuat profil" />}

      {profile && (
        <>
          <MotionCard index={0} interactive={false} className="card space-y-4">
            <div className="flex items-center gap-2">
              <UserRound size={16} className="text-blue-600" aria-hidden="true" />
              <WordRevealHeading as="h3" text="Informasi Akun" className="text-base font-semibold text-slate-900" />
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
              {profileFields(profile).map((field) => (
                <div key={field.label} className="min-w-0">
                  <dt className="text-xs text-slate-500">{field.label}</dt>
                  <dd className="text-sm font-medium text-slate-900 mt-0.5 break-words">{field.value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-slate-500">Hubungi Admin Prodi bila ada data yang keliru.</p>
          </MotionCard>

          {profile.username && (
            <LinkGmailForm
              key={`gmail-${profile.id}`}
              gmail={profile.gmail ?? ''}
              onLinked={(gmail) => setProfile((prev) => prev && { ...prev, gmail })}
            />
          )}
          <ChangePasswordForm key={profile.id} hasPassword={Boolean(profile.punya_kata_sandi)} gmail={profile.gmail ?? ''} />
        </>
      )}
    </div>
  );
}
