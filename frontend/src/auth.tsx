import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { auth, setCsrfToken } from "./api";
import type { Admin, PublicSettings } from "./types";

const fallbackSettings: PublicSettings = {
  orgName: "Federation of Indigenous Games South Africa",
  abbreviation: "FIGSA",
  membershipFeeCents: 2000,
  membershipTermMonths: 12,
  playerRegistrationFeeCents: 10000,
  teamRegistrationFeeCents: 100000,
  organisationRegistrationFeeCents: 1000000,
  supportEmail: "",
  supportPhone: "",
};

interface AuthContextValue {
  loading: boolean;
  admin: Admin | null;
  settings: PublicSettings;
  setupRequired: boolean;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<Admin>;
  setup: (name: string, email: string, password: string) => Promise<Admin>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [settings, setSettings] = useState<PublicSettings>(fallbackSettings);
  const [setupRequired, setSetupRequired] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const session = await auth.session();
      setCsrfToken(session.csrfToken);
      setAdmin(session.authenticated ? session.admin : null);
      setSettings(session.settings);
      setSetupRequired(session.setupRequired);
    } catch {
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onUnauthorized = () => setAdmin(null);
    window.addEventListener("figsa:unauthorized", onUnauthorized);
    return () => window.removeEventListener("figsa:unauthorized", onUnauthorized);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await auth.login({ email, password });
      await refresh();
      return result.admin;
    },
    [refresh],
  );

  const setup = useCallback(
    async (name: string, email: string, password: string) => {
      const result = await auth.setup({ name, email, password });
      await refresh();
      return result.admin;
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    try {
      await auth.logout();
    } finally {
      setAdmin(null);
    }
  }, []);

  const value = useMemo(
    () => ({ loading, admin, settings, setupRequired, refresh, login, setup, logout }),
    [loading, admin, settings, setupRequired, refresh, login, setup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
