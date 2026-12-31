import { Suspense, lazy, useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Routes, Route, Navigate, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { AuthProvider } from "@/contexts/AuthContext";
import { ErrorReportingBridge } from "@/components/ErrorReportingBridge";
import { ProtectedRoute, AdminRoute, MasterAdminRoute } from "@/components/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { AdminLayout } from "@/components/admin/AdminLayout";

/** Pages load on demand: a visitor to the landing page must not download the scanner or the admin area. */
const LandingPage = lazy(() => import("./pages/LandingPage"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Login = lazy(() => import("./pages/Login"));
const LegalTerms = lazy(() => import("./pages/LegalTerms"));
const LegalPrivacy = lazy(() => import("./pages/LegalPrivacy"));
const Scanner = lazy(() => import("./pages/Scanner"));
const Locations = lazy(() => import("./pages/Locations"));
const InputLogs = lazy(() => import("./pages/InputLogs"));
const OutputLogs = lazy(() => import("./pages/OutputLogs"));
const Configurations = lazy(() => import("./pages/Configurations"));
const Assistant = lazy(() => import("./pages/Assistant"));
const Settings = lazy(() => import("./pages/Settings"));
const ProfileSettings = lazy(() => import("./pages/ProfileSettings"));
const NotFound = lazy(() => import("./pages/NotFound"));
const UserManagement = lazy(() => import("@/components/UserManagement"));
const AcceptInvitation = lazy(() => import("@/components/auth/AcceptInvitation"));
const CreateOrganization = lazy(() => import("./pages/CreateOrganization"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,
      gcTime: 1000 * 60 * 10,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * Without this, a link clicked halfway down the dashboard opens the next page
 * at the same offset, so the filters sit above the viewport and the page looks
 * broken. Only PUSH/REPLACE resets; POP (back/forward) keeps the browser's own
 * scroll restoration.
 */
function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const previousPath = useRef(pathname);
  useEffect(() => {
    // Only a new page resets: the dashboard writes its stock filter into the
    // query string with replace, and jumping to the top there would lose the
    // row the user was looking at.
    const pathChanged = previousPath.current !== pathname;
    previousPath.current = pathname;
    if (pathChanged && navigationType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navigationType]);
  return null;
}

function ProtectedShell() {
  const { pathname } = useLocation();
  return (
    <ProtectedRoute signedOut={pathname === "/" ? <LandingPage /> : undefined}>
      <AppLayout />
    </ProtectedRoute>
  );
}

function AdminShell() {
  return (
    <AdminRoute>
      <AdminLayout />
    </AdminRoute>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      {/* BrowserRouter lives in main.tsx; nesting a second one here would
          silently break navigation. */}
      <ScrollToTop />
      <ErrorReportingBridge />
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          {/* Public: the invited person may not have an account yet, and signs in on this page. */}
          <Route path="/accept-invitation" element={<AcceptInvitation />} />
          <Route path="/create-organization" element={<CreateOrganization />} />
          <Route path="/legal/terms" element={<LegalTerms />} />
          <Route path="/legal/privacy" element={<LegalPrivacy />} />

          <Route element={<ProtectedShell />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/scanner" element={<Scanner />} />
            <Route path="/locations" element={<Locations />} />
            <Route path="/assistant" element={<Assistant />} />
            <Route path="/logs/input" element={<InputLogs />} />
            <Route path="/logs/output" element={<OutputLogs />} />
            <Route
              path="/configurations"
              element={
                <MasterAdminRoute>
                  <Configurations />
                </MasterAdminRoute>
              }
            />
            <Route path="/manage" element={<Settings />} />
            <Route path="/profile-settings" element={<ProfileSettings />} />
          </Route>

          <Route element={<AdminShell />}>
            <Route path="/admin" element={<Navigate to="/admin/accounts" replace />} />
            <Route path="/admin/accounts" element={<UserManagement />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
