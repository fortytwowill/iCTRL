import { LoadingScreen } from "@/components/common/LoadingScreen";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { SessionLoadError } from "@/components/SessionLoadError";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import Dashboard from "./Dashboard";
import LandingPage from "./LandingPage";

/**
 * The application root. Signed-out visitors get the marketing page; signed-in
 * ones get the dashboard inside the app shell.
 *
 * This restores the structure the file's own imports describe. A "temporary
 * bypass for mobile debugging" had replaced the body with a static panel,
 * leaving ProtectedRoute, AppLayout, Dashboard and LandingPage imported but
 * unused, and a later commit reduced it further to a placeholder.
 */
export default function Home() {
  const { user, isLoading, sessionLoadFailed } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (sessionLoadFailed) {
    return <SessionLoadError />;
  }

  if (!user) {
    return <LandingPage />;
  }

  return (
    <ProtectedRoute>
      <AppLayout>
        <Dashboard />
      </AppLayout>
    </ProtectedRoute>
  );
}
