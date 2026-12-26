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
  username: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  recheckAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState>("checking");
  const [username, setUsername] = useState<string | null>(null);

  const recheckAuth = useCallback(async () => {
    try {
      const res = await apiClient.getAuthStatus();
      setStatus(res.authenticated ? "authenticated" : "unauthenticated");
      setUsername(res.authenticated ? (res.username ?? null) : null);
    } catch {
      setStatus("unauthenticated");
      setUsername(null);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setStatus("unauthenticated");
      setUsername(null);
    });
    void recheckAuth();
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [recheckAuth]);

  const login = useCallback(async (rawUsername: string, password: string) => {
    const trimmedUsername = rawUsername.trim();
    if (!trimmedUsername || password.length === 0) {
      throw new ApiError("Please enter your username and password.", 400);
    }
    const res = await apiClient.login({
      username: trimmedUsername,
      password,
    });
    setStatus(res.authenticated ? "authenticated" : "unauthenticated");
    setUsername(res.authenticated ? (res.username ?? trimmedUsername) : null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.logout();
    } finally {
      setStatus("unauthenticated");
      setUsername(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, username, login, logout, recheckAuth }),
    [status, username, login, logout, recheckAuth],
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
