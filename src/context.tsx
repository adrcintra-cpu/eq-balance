import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './data';
import { DEFAULT_SETTINGS } from './data/defaults';
import type { CompanySettings, Profile } from './types';

interface AppCtx {
  profile: Profile | null;
  ready: boolean;
  isAdmin: boolean;
  settings: CompanySettings;
  logoUrl: string;
  refreshSettings: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AppCtx>(null!);

export function AppProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_SETTINGS);
  const [logoUrl, setLogoUrl] = useState('/logo.svg');

  const refreshSettings = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s);
      setLogoUrl((await api.brandingUrl(s.logo)) || '/logo.svg');
    } catch {
      /* sem sessão ainda */
    }
  }, []);

  useEffect(() => {
    api.getSessionProfile().then(async (p) => {
      setProfile(p);
      if (p) await refreshSettings();
      setReady(true);
    });
    return api.onAuthChange((p) => {
      setProfile(p);
      if (p) refreshSettings();
    });
  }, [refreshSettings]);

  const value: AppCtx = {
    profile,
    ready,
    isAdmin: profile?.role === 'admin',
    settings,
    logoUrl,
    refreshSettings,
    signIn: async (e, p) => {
      const prof = await api.signIn(e, p);
      setProfile(prof);
      await refreshSettings();
    },
    signOut: async () => {
      await api.signOut();
      setProfile(null);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);
