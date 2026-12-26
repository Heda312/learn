import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Lock, Terminal } from "lucide-react";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function AuthGate() {
  const { login } = useAuth();
  const { t } = useI18n();
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(token);
      setToken("");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          err.statusCode === 401 ? t.auth.invalidTokenError : err.message,
        );
      } else {
        setError(t.auth.unreachableError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
        <div className="flex items-start justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Terminal className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-100">
                {t.common.appName}
              </h1>
              <p className="text-xs text-slate-400">{t.auth.subtitle}</p>
            </div>
          </div>

          <LanguageSwitcher />
        </div>

        <p className="text-sm text-slate-300 mb-6 leading-relaxed">
          {t.auth.descriptionPrefix}{" "}
          <code className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 text-xs font-mono">
            APP_AUTH_TOKEN
          </code>{" "}
          {t.auth.descriptionSuffix}
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="auth-token-input"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-2"
            >
              {t.auth.tokenLabel}
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="auth-token-input"
                type={showToken ? "text" : "password"}
                autoComplete="current-password"
                autoFocus
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={t.auth.tokenPlaceholder}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-10 pr-10 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? t.auth.hideToken : t.auth.showToken}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1"
              >
                {showToken ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || token.trim().length === 0}
            className="w-full rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? t.auth.verifying : t.auth.unlockButton}
          </button>
        </form>
      </div>
    </div>
  );
}
