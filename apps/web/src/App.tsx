import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AppShell } from "./components/AppShell";
import { AuthGate } from "./components/AuthGate";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { WorkspaceStatusProvider } from "./context/WorkspaceStatusContext";
import { AssessmentPage } from "./pages/AssessmentPage";
import { DashboardPage } from "./pages/DashboardPage";
import { MistakesPage } from "./pages/MistakesPage";
import { ModulePage } from "./pages/ModulePage";
import { WarmupPage } from "./pages/WarmupPage";

function AuthenticatedRouter() {
  const { status } = useAuth();

  if (status === "checking") {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
        Checking LearnForge session...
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
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </WorkspaceStatusProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AuthenticatedRouter />
      </AuthProvider>
    </BrowserRouter>
  );
}
