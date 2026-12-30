"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthUser, RoleCode } from "@/types";
import { api, clearTokens, getAccessToken, getRefreshToken, setTokens } from "./api";

interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  companyCode?: string;
  createNewCompany?: boolean;
  companyName?: string;
  industry?: string;
  roleCode?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<{ pendingApproval?: boolean; message?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: RoleCode[]) => boolean;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (...permissions: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.get<AuthUser>("/auth/me");
      setUser(me);
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const data = await api.post("/auth/login", { email, password });
    setTokens(data.accessToken, data.refreshToken);
    if (typeof window !== "undefined" && data.user) {
      try {
        const key = "nexushrms_recent_accounts";
        const raw = localStorage.getItem(key);
        const existing = raw ? JSON.parse(raw) : [];
        const filtered = (Array.isArray(existing) ? existing : []).filter(
          (a: any) => a.email?.toLowerCase() !== data.user.email?.toLowerCase(),
        );
        const entry = {
          email: data.user.email,
          fullName: data.user.fullName,
          role: data.user.roles?.[0] || "EMPLOYEE",
          company: data.user.company?.code || data.user.company?.name || "",
          status: "ACTIVE",
        };
        localStorage.setItem(key, JSON.stringify([entry, ...filtered].slice(0, 8)));
      } catch {
        // ignore storage errors
      }
    }
    setUser(data.user);
    router.push("/");
  };

  const register = async (payload: RegisterPayload) => {
    const data = await api.post("/auth/register", payload);
    if (data.pendingApproval) {
      return { pendingApproval: true, message: data.message };
    }
    setTokens(data.accessToken, data.refreshToken);
    setUser(data.user);
    router.push("/");
    return { pendingApproval: false };
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout", { refreshToken: getRefreshToken() });
    } catch {
      // ignore
    }
    clearTokens();
    setUser(null);
    router.push("/login");
  };

  const hasRole = useCallback(
    (...roles: RoleCode[]) => {
      if (!user) return false;
      if (user.roles.includes("SUPER_ADMIN")) return true;
      return roles.some((r) => user.roles.includes(r));
    },
    [user],
  );

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      if (user.roles.includes("SUPER_ADMIN")) return true;
      return user.permissions.includes(permission);
    },
    [user],
  );

  const hasAnyPermission = useCallback(
    (...permissions: string[]) => {
      if (!user) return false;
      if (user.roles.includes("SUPER_ADMIN")) return true;
      return permissions.some((p) => user.permissions.includes(p));
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        refreshUser,
        hasRole,
        hasPermission,
        hasAnyPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
