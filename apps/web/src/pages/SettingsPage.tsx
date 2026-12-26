import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Palette,
  Settings,
  ShieldCheck,
  User,
} from "lucide-react";
import { ApiError, apiClient } from "../api/client";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { ThemeToggle } from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";

export function SettingsPage() {
  const { username, logout } = useAuth();
  const { t } = useI18n();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError(t.settingsPage.minLengthError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t.settingsPage.mismatchError);
      return;
    }
    if (newPassword === currentPassword) {
      setError(t.settingsPage.samePasswordError);
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.changePassword({
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(t.settingsPage.updateSuccess);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 401) {
          setError(t.settingsPage.wrongCurrentError);
        } else if (
          err.statusCode === 400 &&
          err.message.toLowerCase().includes("different")
        ) {
          setError(t.settingsPage.samePasswordError);
        } else {
          setError(err.message);
        }
      } else {
        setError(t.settingsPage.updateFailed);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto voxel-enter">
      {/* Page Header */}
      <header className="voxel-card p-5 sm:p-6 space-y-1.5">
        <span className="voxel-eyebrow bg-voxel-green-tint text-voxel-green-text border border-voxel-green-border">
          <Settings className="h-3.5 w-3.5" />
          {t.settingsPage.badge}
        </span>
        <h1 className="font-heading text-2xl font-extrabold text-ink-primary">
          {t.settingsPage.title}
        </h1>
        <p className="text-xs text-ink-secondary leading-relaxed">
          {t.settingsPage.subtitle}
        </p>
      </header>

      {/* Change Password Card */}
      <section className="voxel-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-[1.5px] border-border-voxel pb-4">
          <div className="flex items-start gap-3">
            <span className="h-8 w-8 rounded-badge bg-voxel-green-tint border border-voxel-green-border flex items-center justify-center text-voxel-green-text shrink-0 mt-0.5">
              <KeyRound className="h-4 w-4" />
            </span>
            <div className="space-y-1">
              <h2 className="font-heading text-lg font-extrabold text-ink-primary">
                {t.settingsPage.passwordSectionTitle}
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {t.settingsPage.passwordSectionDesc}
              </p>
            </div>
          </div>

          {username && (
            <div className="inline-flex items-center gap-1.5 rounded-badge border border-border-voxel bg-surface-subtle px-3 py-1 text-xs font-metric">
              <User className="h-3.5 w-3.5 text-voxel-green" />
              <span className="text-ink-muted">
                {t.settingsPage.ownerAccountLabel}:
              </span>
              <span className="font-bold text-ink-primary">{username}</span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => void handlePasswordSubmit(e)}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="settings-current-password"
              className="block text-xs font-bold text-ink-primary"
            >
              {t.settingsPage.currentPasswordLabel}
            </label>
            <div className="relative">
              <input
                id="settings-current-password"
                name="currentPassword"
                type={showCurrent ? "text" : "password"}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={t.settingsPage.currentPasswordPlaceholder}
                className="voxel-input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={
                  showCurrent ? t.auth.hidePassword : t.auth.showPassword
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-badge p-1 text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
              >
                {showCurrent ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-new-password"
                className="block text-xs font-bold text-ink-primary"
              >
                {t.settingsPage.newPasswordLabel}
              </label>
              <div className="relative">
                <input
                  id="settings-new-password"
                  name="newPassword"
                  type={showNew ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t.settingsPage.newPasswordPlaceholder}
                  className="voxel-input pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={
                    showNew ? t.auth.hidePassword : t.auth.showPassword
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-badge p-1 text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
                >
                  {showNew ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="text-[11px] text-ink-muted">
                {t.settingsPage.minLengthHelper}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-confirm-password"
                className="block text-xs font-bold text-ink-primary"
              >
                {t.settingsPage.confirmPasswordLabel}
              </label>
              <div className="relative">
                <input
                  id="settings-confirm-password"
                  name="confirmPassword"
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t.settingsPage.confirmPasswordPlaceholder}
                  className="voxel-input pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={
                    showConfirm ? t.auth.hidePassword : t.auth.showPassword
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-badge p-1 text-ink-secondary hover:text-ink-primary hover:bg-surface-muted transition-colors"
                >
                  {showConfirm ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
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

          {success && (
            <div
              role="status"
              className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint px-3.5 py-2.5 text-xs font-medium text-voxel-green-text flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={
                submitting ||
                currentPassword.length === 0 ||
                newPassword.length === 0 ||
                confirmPassword.length === 0
              }
              className="voxel-btn-primary px-4 py-2 text-xs"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {submitting
                ? t.settingsPage.updatingButton
                : t.settingsPage.updateButton}
            </button>
          </div>
        </form>
      </section>

      {/* Appearance & Language Card */}
      <section className="voxel-card p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <span className="h-8 w-8 rounded-badge bg-cube-blue-tint border border-cube-blue-border flex items-center justify-center text-cube-blue-text shrink-0 mt-0.5">
            <Palette className="h-4 w-4" />
          </span>
          <div className="space-y-1">
            <h2 className="font-heading text-lg font-extrabold text-ink-primary">
              {t.settingsPage.appearanceTitle}
            </h2>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {t.settingsPage.appearanceDesc}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3.5 flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-ink-primary">
              {t.settingsPage.themeLabel}
            </span>
            <ThemeToggle />
          </div>
          <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3.5 flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-ink-primary">
              {t.settingsPage.languageLabel}
            </span>
            <LanguageSwitcher />
          </div>
        </div>
      </section>

      {/* Session Security Card */}
      <section className="voxel-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="h-8 w-8 rounded-badge bg-sunny-amber-tint border border-sunny-amber-border flex items-center justify-center text-sunny-amber-text shrink-0 mt-0.5">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="space-y-1">
            <h2 className="font-heading text-base font-extrabold text-ink-primary">
              {t.settingsPage.sessionTitle}
            </h2>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {t.settingsPage.sessionDesc}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="voxel-btn-danger px-4 py-2 text-xs"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t.settingsPage.signOutButton}
        </button>
      </section>
    </div>
  );
}
