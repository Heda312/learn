import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiError, apiClient, setUnauthorizedHandler } from "../api/client";

export type AuthState = "checking" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  status: AuthState;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  recheckAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState>("checking");

  const recheckAuth = useCallback(async () => {
    try {
      const res = await apiClient.getAuthStatus();
      setStatus(res.authenticated ? "authenticated" : "unauthenticated");
    } catch {
      setStatus("unauthenticated");
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setStatus("unauthenticated");
    });
    void recheckAuth();
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [recheckAuth]);

  const login = useCallback(async (token: string) => {
    const trimmed = token.trim();
    if (!trimmed) {
      throw new ApiError("Please enter your access token or PIN.", 400);
    }
    const res = await apiClient.login({ token: trimmed });
    setStatus(res.authenticated ? "authenticated" : "unauthenticated");
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.logout();
    } finally {
      setStatus("unauthenticated");
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, login, logout, recheckAuth }),
    [status, login, logout, recheckAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
