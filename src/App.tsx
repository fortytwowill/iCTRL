import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { AuthCallbackRedirector } from "@/components/AuthCallbackRedirector";
import {
  ProtectedRoute,
  AdminRoute,
  BillingSubscribeRoute,
  MasterAdminBillingRoute,
  PlatformAdminRoute,
  WriteAccessRoute,
} from "@/components/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { ThemeProvider } from "@/components/theme-provider";
import Login from "./pages/Login";
import AcceptInvitation from "./pages/AcceptInvitation";
import Subscribe from "./pages/Subscribe";
import BillingPlan from "./pages/BillingPlan";
import SetupWizard from "./pages/SetupWizard";
import Home from "./pages/Home";
import LegalAccept from "./pages/LegalAccept";
import LegalTerms from "./pages/LegalTerms";
import LegalPrivacy from "./pages/LegalPrivacy";
import Scanner from "./pages/Scanner";
import OutputLogs from "./pages/OutputLogs";
import InputLogs from "./pages/InputLogs";
import Manage from "./pages/Manage";
import Configurations from "./pages/Configurations";
import ProfileSettings from "./pages/ProfileSettings";
import AdminAccounts from "./pages/admin/AdminAccounts";
import AdminStatistics from "./pages/admin/AdminStatistics";
import AdminAdmins from "./pages/admin/AdminAdmins";
import { AdminLayout } from "./components/admin/AdminLayout";
import NotFound from "./pages/NotFound";
import SerialBatch from "./pages/SerialBatch";
import PurchaseOrders from "./pages/PurchaseOrders";
import Locations from "./pages/Locations";
import Bundles from "./pages/Bundles";
import ScheduledReports from "./pages/ScheduledReports";
import { initPostHog } from "./lib/analytics";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,     // 2 minutes — avoids redundant re-fetches on focus
      gcTime: 1000 * 60 * 10,        // 10 minutes — cache persisted before garbage collection
      retry: 1,                       // one retry on failure (default 3 is too aggressive)
      refetchOnWindowFocus: false,    // prevents unnecessary fetches when switching tabs
    },
  },
});

// Initialize PostHog analytics
initPostHog();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="system">
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthCallbackRedirector />
          <AuthProvider>
            <Routes>
          {/* Public routes */}
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/accept-invitation" element={<AcceptInvitation />} />
          <Route path="/legal/terms" element={<LegalTerms />} />
          <Route path="/legal/privacy" element={<LegalPrivacy />} />
          <Route
            path="/legal/accept"
            element={
              <ProtectedRoute>
                <LegalAccept />
              </ProtectedRoute>
            }
          />

          {/* Subscription page — auth required, but NOT subscription-gated */}
          <Route
            path="/subscribe"
            element={
              <ProtectedRoute>
                <BillingSubscribeRoute>
                  <Subscribe />
                </BillingSubscribeRoute>
              </ProtectedRoute>
            }
          />

          {/* Setup wizard — auth + subscription required */}
          <Route
            path="/setup"
            element={
              <ProtectedRoute>
                <AdminRoute>
                  <SetupWizard />
                </AdminRoute>
              </ProtectedRoute>
            }
          />
            
            {/* Protected routes */}
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route
                path="/billing-plan"
                element={
                  <MasterAdminBillingRoute>
                    <BillingPlan />
                  </MasterAdminBillingRoute>
                }
              />
              <Route path="/profile-settings" element={<ProfileSettings />} />
              <Route
                path="/scanner"
                element={
                  <WriteAccessRoute>
                    <Scanner />
                  </WriteAccessRoute>
                }
              />
              <Route path="/logs" element={<Navigate to="/logs/output" replace />} />
              <Route path="/logs/output" element={<OutputLogs />} />
              <Route path="/logs/input" element={<InputLogs />} />
              <Route
                path="/manage"
                element={
                  <AdminRoute>
                    <Manage />
                  </AdminRoute>
                }
              />
             <Route
               path="/configurations"
               element={
                 <AdminRoute>
                   <Configurations />
                 </AdminRoute>
               }
             />
              <Route path="/serial-batch" element={<SerialBatch />} />
              <Route path="/purchase-orders" element={<PurchaseOrders />} />
              <Route
                path="/locations"
                element={
                  <WriteAccessRoute>
                    <Locations />
                  </WriteAccessRoute>
                }
              />
              <Route path="/bundles" element={<Bundles />} />
              <Route path="/reports" element={<ScheduledReports />} />
           </Route>
           <Route path="/admin" element={<PlatformAdminRoute><AdminLayout /></PlatformAdminRoute>}>
             <Route index element={<Navigate to="/admin/accounts" replace />} />
             <Route path="accounts" element={<AdminAccounts />} />
             <Route path="statistics" element={<AdminStatistics />} />
            <Route path="admins" element={<AdminAdmins />} />
           </Route>
           {/* 404 */}
           <Route path="*" element={<NotFound />} />
         </Routes>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
