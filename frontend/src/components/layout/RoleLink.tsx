'use client';

import React from 'react';
import Link, { type LinkProps } from 'next/link';
import { useApp } from '@/lib/context';
import { accountCanOpen } from '@/lib/role-access';
import type { Role } from '@/lib/types';

interface RoleLinkProps extends LinkProps {
  children: React.ReactNode;
  className?: string;
  target?: string;
  requiredRole?: Role | Role[];
  title?: string;
}

export default function RoleLink({
  href,
  children,
  requiredRole,
  ...props
}: RoleLinkProps) {
  const { user } = useApp();

  const hrefString = typeof href === 'string' ? href : href.pathname || '';

  if (requiredRole) {
    const roles = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    if (!roles.includes(user.activeRole)) return null;
  }

  if (hrefString && !accountCanOpen(hrefString, user)) {
    return null;
  }

  return (
    <Link href={href} {...props}>
      {children}
    </Link>
  );
}

