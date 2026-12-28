'use client';

import * as React from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { AuthView } from '@/components/auth-view';
import { DashboardShell } from '@/components/dashboard-shell';
import { api, getStoredToken, setStoredToken } from '@/lib/api';
import type { Organization, User } from '@/types/sst';

export default function HomePage() {
  const [user, setUser] = React.useState<User | null>(null);
  const [organizations, setOrganizations] = React.useState<Organization[]>([]);
  const [bootstrapping, setBootstrapping] = React.useState(true);

  React.useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setBootstrapping(false);
      return;
    }

    api
      .me()
      .then((profile) => {
        setUser({
          id: profile.id,
          email: profile.email,
          fullName: profile.fullName,
          role: profile.role,
        });
        setOrganizations(profile.organizations);
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => {
        setBootstrapping(false);
      });
  }, []);

  if (bootstrapping) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[#f4f8fa]">
        <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[#344852] text-white">
          <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-[#446574]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6798aa]" />
          Cargando Copiloto SG-SST...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        onAuthenticated={(data) => {
          setUser(data.user);
          setOrganizations(data.organizations);
        }}
      />
    );
  }

  return (
    <DashboardShell
      user={user}
      initialOrganizations={organizations}
      onLogout={() => {
        setStoredToken(null);
        setUser(null);
        setOrganizations([]);
      }}
    />
  );
}
