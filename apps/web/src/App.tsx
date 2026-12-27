import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AppShell } from "./components/AppShell";
import { AuthGate } from "./components/AuthGate";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { I18nProvider, useI18n } from "./context/I18nContext";
import { ThemeProvider } from "./context/ThemeContext";
import { WorkspaceStatusProvider } from "./context/WorkspaceStatusContext";
import { AssessmentPage } from "./pages/AssessmentPage";
import { CurriculumEditorPage } from "./pages/CurriculumEditorPage";
import { DashboardPage } from "./pages/DashboardPage";
import { MistakesPage } from "./pages/MistakesPage";
import { ModulePage } from "./pages/ModulePage";
import { SettingsPage } from "./pages/SettingsPage";
import { WarmupPage } from "./pages/WarmupPage";

function AuthenticatedRouter() {
  const { status } = useAuth();
  const { t } = useI18n();

  if (status === "checking") {
    return (
      <div className="min-h-screen voxel-canvas-bg flex items-center justify-center p-6">
        <div className="voxel-card px-5 py-3.5 flex items-center gap-2.5 text-sm font-medium text-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
          {t.common.checkingSession}
        </div>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <AuthGate />;
  }

  return (
    <WorkspaceStatusProvider>
      <AppShell>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/modules/:moduleId" element={<ModulePage />} />
          <Route
            path="/modules/:moduleId/assessments/:testType"
            element={<AssessmentPage />}
          />
          <Route path="/warmup" element={<WarmupPage />} />
          <Route path="/mistakes" element={<MistakesPage />} />
          <Route path="/editor" element={<CurriculumEditorPage defaultTab="modules" />} />
          <Route path="/questions" element={<CurriculumEditorPage defaultTab="questions" />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </WorkspaceStatusProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <AuthenticatedRouter />
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
