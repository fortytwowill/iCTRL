import { Suspense, lazy, useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Routes, Route, Navigate, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { AuthProvider } from "@/contexts/AuthContext";
import { AuthCallbackRedirector } from "@/components/AuthCallbackRedirector";
import { ErrorReportingBridge } from "@/components/ErrorReportingBridge";
import { ProtectedRoute, AdminRoute, MasterAdminRoute } from "@/components/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { AdminLayout } from "@/components/admin/AdminLayout";

/**
 * Pages load on demand. Shipped eagerly they came to 678 kB gzipped against a
 * 300 kB budget, because every visitor — including one who only reads the
 * landing page — downloaded the scanner, the spreadsheet exporter and the
 * whole admin area before anything painted.
 *
 * Home is lazy like the rest; its own chunk still arrives in the first wave
 * because the router asks for it immediately.
 */
const Home = lazy(() => import("./pages/Home"));
const Login = lazy(() => import("./pages/Login"));
const LegalTerms = lazy(() => import("./pages/LegalTerms"));
const LegalPrivacy = lazy(() => import("./pages/LegalPrivacy"));
const Scanner = lazy(() => import("./pages/Scanner"));
const Locations = lazy(() => import("./pages/Locations"));
const InputLogs = lazy(() => import("./pages/InputLogs"));
const OutputLogs = lazy(() => import("./pages/OutputLogs"));
const Configurations = lazy(() => import("./pages/Configurations"));
const Settings = lazy(() => import("./pages/Settings"));
const ProfileSettings = lazy(() => import("./pages/ProfileSettings"));
const NotFound = lazy(() => import("./pages/NotFound"));
const UserManagement = lazy(() => import("@/components/UserManagement"));
const AcceptInvitation = lazy(() => import("@/components/auth/AcceptInvitation"));
const CreateOrganization = lazy(() => import("./pages/CreateOrganization"));

/**
 * There is no QueryClientProvider anywhere else in the tree, so until the
 * routes below existed every hook in useInventory.ts would have thrown on
 * first render. Options match the ones this app shipped with.
 */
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

/**
 * ProtectedRoute and AdminRoute take children rather than rendering an
 * <Outlet/> themselves, so they cannot be used directly as layout routes.
 * These two adapters bridge that without changing the guards, which are also
 * used as plain wrappers elsewhere (see pages/Home.tsx).
 */
function ProtectedShell() {
  return (
    <ProtectedRoute>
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
      <AuthCallbackRedirector />
      <ErrorReportingBridge />
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          {/* This rendered <Login/>, which has no notion of an invitation: the
            emailed link could be opened, signed in through, and still redeem
            nothing. Public on purpose — the invited person may not have an
            account yet, and AcceptInvitation authenticates in place. */}
          <Route path="/accept-invitation" element={<AcceptInvitation />} />
          <Route path="/create-organization" element={<CreateOrganization />} />
          <Route path="/legal/terms" element={<LegalTerms />} />
          <Route path="/legal/privacy" element={<LegalPrivacy />} />
          {/* /loading was a public route rendering a spinner for ever, with no
            links and no buttons: nothing in the app ever navigated to it, and
            anyone who reached it directly was stuck. The in-app waits all render
            LoadingScreen: the Suspense fallback above, the auth guards and
            pages/Home.tsx. */}

          {/* Signed in, inside the app shell */}
          <Route element={<ProtectedShell />}>
            <Route path="/scanner" element={<Scanner />} />
            <Route path="/locations" element={<Locations />} />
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

          {/* Organisation admin. AdminLayout also links to /admin/statistics and
            /admin/admins, but no page exists for either, so those two have no
            route to match yet and fall through to NotFound. */}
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
