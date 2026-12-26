import { useState, type FormEvent } from "react";
import { Box, Eye, EyeOff, Lock, ShieldCheck, User } from "lucide-react";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";
import { VoxelWorkbenchHero } from "./VoxelArtwork";

export function AuthGate() {
  const { login } = useAuth();
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username, password);
      setPassword("");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 401) {
          setError(t.auth.invalidCredentialsError);
        } else if (err.statusCode === 429) {
          setError(t.auth.rateLimitedError);
        } else {
          setError(err.message);
        }
      } else {
        setError(t.auth.unreachableError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen voxel-canvas-bg flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md voxel-card voxel-enter p-7 sm:p-8 space-y-6">
        {/* Top Eyebrow Badge + Theme & Language Switchers */}
        <div className="flex items-center justify-between gap-2">
          <span className="voxel-eyebrow bg-voxel-green-tint text-voxel-green-text border border-voxel-green-border">
            <Box className="h-3.5 w-3.5" />
            {t.auth.eyebrowBadge}
          </span>

          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </div>

        {/* Title + Isometric Voxel Workbench Art */}
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-ink-primary leading-tight">
              {t.common.appName}
            </h1>
            <p className="text-sm text-ink-secondary leading-snug">
              {t.auth.subtitle}
            </p>
          </div>
          <VoxelWorkbenchHero className="h-20 w-20 shrink-0" />
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="auth-username-input"
              className="block text-sm font-bold text-ink-primary"
            >
              {t.auth.usernameLabel}
            </label>
            <div className="relative">
              <User className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-username-input"
                name="username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t.auth.usernamePlaceholder}
                className="voxel-input pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="auth-password-input"
              className="block text-sm font-bold text-ink-primary"
            >
              {t.auth.passwordLabel}
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-password-input"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.auth.passwordPlaceholder}
                className="voxel-input pl-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword ? t.auth.hidePassword : t.auth.showPassword
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-badge p-1 text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
              >
                {showPassword ? (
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
              className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint px-3.5 py-2.5 text-xs font-medium text-lava-coral-text"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={
              submitting ||
              username.trim().length === 0 ||
              password.length === 0
            }
            className="voxel-btn-primary w-full px-4 py-2.5 text-sm"
          >
            <Lock className="h-4 w-4" />
            {submitting ? t.auth.verifying : t.auth.signInButton}
          </button>
        </form>

        {/* Security Footer */}
        <div className="border-t border-border-voxel pt-4 flex items-start gap-2.5 text-xs text-ink-secondary leading-relaxed">
          <ShieldCheck className="h-4 w-4 text-voxel-green shrink-0 mt-0.5" />
          <span>{t.auth.securityFooter}</span>
        </div>
      </div>
    </div>
  );
}
