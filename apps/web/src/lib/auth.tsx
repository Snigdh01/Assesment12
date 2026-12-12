"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { authApi, clearSession, readTokens, readUser, saveSession } from "./api";
import type { Role, User } from "./types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { email: string; password: string; fullName: string; phone?: string }) => Promise<User>;
  logout: () => Promise<void>;
  hasRole: (...roles: Role[]) => boolean;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const existing = readUser();
    if (!existing || !readTokens()) {
      setLoading(false);
      return;
    }
    setUser(existing);
    authApi
      .me()
      .then((fresh) => {
        setUser(fresh);
        const tokens = readTokens();
        if (tokens) saveSession(fresh, tokens);
      })
      .catch(() => {
        clearSession();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await authApi.login(email, password);
    saveSession(result.user, result.tokens);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (input: { email: string; password: string; fullName: string; phone?: string }) => {
    const result = await authApi.register(input);
    saveSession(result.user, result.tokens);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    const tokens = readTokens();
    try {
      if (tokens?.refreshToken) await authApi.logout(tokens.refreshToken);
    } catch {
      /* clear locally regardless */
    }
    clearSession();
    setUser(null);
    router.push("/login");
  }, [router]);

  const refreshUser = useCallback(async () => {
    const fresh = await authApi.me();
    setUser(fresh);
    const tokens = readTokens();
    if (tokens) saveSession(fresh, tokens);
  }, []);

  const hasRole = useCallback((...roles: Role[]) => Boolean(user && roles.includes(user.role)), [user]);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, hasRole, refreshUser }),
    [user, loading, login, register, logout, hasRole, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

export const ROLE_LABELS: Record<Role, string> = {
  policyholder: "Policyholder",
  agent: "Insurance Agent",
  underwriter: "Underwriter",
  claims_officer: "Claims Officer",
  finance_officer: "Finance Officer",
  admin: "Administrator"
};
