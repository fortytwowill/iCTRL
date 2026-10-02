import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";
import {
  canAccessBillingPlan,
  canAccessSubscribePage,
  getUnauthorizedBillingRedirect,
} from "@/lib/billingAccess";
import { buildTermsAcceptanceHref, getSafePathFromLocation } from "@/lib/authNavigation";
import { usePlanStatus } from "@/hooks/usePlanStatus";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

interface RoleRouteProps {
  children: React.ReactNode;
}

type BillingRouteAccessState = {
  isLoading: boolean;
  subscriptionStatus: string | null;
  isBillingOwner: boolean;
};

// Plans that have full read+write access
const ACTIVE_PLANS = ["trial", "starter", "business", "enterprise"];

function RouteLoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-muted-foreground">Loading...</p>
      </div>
    </div>
  );
}

function useBillingRouteAccess(): BillingRouteAccessState {
  const { user, profile, isLoading } = useAuth();
  const [state, setState] = useState<BillingRouteAccessState>({
    isLoading: true,
    subscriptionStatus: null,
    isBillingOwner: false,
  });

  useEffect(() => {
    let isActive = true;

    if (isLoading) {
      setState((current) => ({ ...current, isLoading: true }));
      return;
    }

    if (!user?.id || !profile?.organization_id) {
      setState({
        isLoading: false,
        subscriptionStatus: null,
        isBillingOwner: false,
      });
      return;
    }

    setState((current) => ({ ...current, isLoading: true }));

    supabase
      .from("organizations")
      .select("subscription_status, billing_owner_user_id")
      .eq("id", profile.organization_id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!isActive) return;

        if (error) {
          console.error("Error loading billing route access:", error);
          setState({
            isLoading: false,
            subscriptionStatus: null,
            isBillingOwner: false,
          });
          return;
        }

        setState({
          isLoading: false,
          subscriptionStatus: data?.subscription_status ?? null,
          isBillingOwner: data?.billing_owner_user_id === user.id,
        });
      });

    return () => {
      isActive = false;
    };
  }, [isLoading, profile?.organization_id, user?.id]);

  return state;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading, requiresInvitationCompletion, pendingInvitationToken, profile, termsStatus } = useAuth();
  const userId = user?.id ?? null;
  const location = useLocation();
  const billingRouteAccess = useBillingRouteAccess();
  const isTermsAcceptanceRoute = location.pathname === "/legal/accept";

  const [subStatus, setSubStatus] = useState<"checking" | "active" | "expired" | "pending">("checking");
  const lastCheckedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let isActive = true;

    if (!userId) {
      lastCheckedUserIdRef.current = null;
      setSubStatus("checking");
      return;
    }

    if (requiresInvitationCompletion) {
      lastCheckedUserIdRef.current = userId;
      setSubStatus("active");
      return;
    }

    // The subscription page must always remain reachable for upgrades.
    if (location.pathname === "/subscribe" || isTermsAcceptanceRoute) {
      lastCheckedUserIdRef.current = userId;
      setSubStatus("active");
      return;
    }

    // Only reset to checking on identity changes.
    // For same-user background checks, keep current route mounted.
    if (lastCheckedUserIdRef.current !== userId) {
      setSubStatus("checking");
    }

    supabase
      .rpc("get_effective_plan")
      .then(({ data, error }) => {
        if (!isActive) return;
        lastCheckedUserIdRef.current = userId;

        if (error) {
          console.error("Error checking subscription:", error);
          // On error, fall back to "active" so we don't lock users out on DB errors
          setSubStatus("active");
          return;
        }
        const plan = data as string;
        if (ACTIVE_PLANS.includes(plan)) {
          setSubStatus("active");
        } else if (plan === "pending") {
          setSubStatus("pending");
        } else {
          // 'expired'
          setSubStatus("expired");
        }
      });

    return () => {
      isActive = false;
    };
  }, [userId, location.pathname, requiresInvitationCompletion, isTermsAcceptanceRoute]);

  // ── Loading: auth still resolving ─────────────────────────────────────────
  const needsBillingDecision =
    userId !== null &&
    (subStatus === "pending" || subStatus === "expired") &&
    !requiresInvitationCompletion;

  if (
    isLoading ||
    (userId && termsStatus.isLoading && !requiresInvitationCompletion) ||
    (userId && subStatus === "checking" && !requiresInvitationCompletion) ||
    (needsBillingDecision && billingRouteAccess.isLoading)
  ) {
    return <RouteLoadingScreen />;
  }

  // ── Not authenticated ──────────────────────────────────────────────────────
  if (!userId) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiresInvitationCompletion && location.pathname !== "/accept-invitation") {
    const redirectSearch = pendingInvitationToken
      ? `?token=${encodeURIComponent(pendingInvitationToken)}`
      : "";
    return <Navigate to={`/accept-invitation${redirectSearch}`} replace />;
  }

  if (!requiresInvitationCompletion && termsStatus.needsAcceptance) {
    if (isTermsAcceptanceRoute) {
      return <>{children}</>;
    }

    return (
      <Navigate
        to={buildTermsAcceptanceHref(getSafePathFromLocation(location))}
        replace
      />
    );
  }

  // ── Pending: user hasn't started trial or subscribed — redirect to /subscribe ──
  if (subStatus === "pending" && location.pathname !== "/subscribe") {
    if (
      canAccessSubscribePage({
        role: profile?.role,
        isBillingOwner: billingRouteAccess.isBillingOwner,
        subscriptionStatus: billingRouteAccess.subscriptionStatus,
      })
    ) {
      return <Navigate to="/subscribe" replace />;
    }
    return <Navigate to="/login?subscription=pending" replace />;
  }

  // NOTE: Expired users are intentionally allowed to proceed to standard routes (AppLayout)
  // in read-only mode, so we DO NOT enforce a redirect here.

  return <>{children}</>;
}

export function AdminRoute({ children }: RoleRouteProps) {
  const { user, isLoading, isAdmin } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <RouteLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function WriteAccessRoute({ children }: RoleRouteProps) {
  const { user, isLoading: isAuthLoading, isReadOnly } = useAuth();
  const { plan, isLoading: isPlanLoading } = usePlanStatus();
  const location = useLocation();

  if (isAuthLoading || isPlanLoading) {
    return <RouteLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isReadOnly || plan === "expired") {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function MasterAdminBillingRoute({ children }: RoleRouteProps) {
  const { user, isLoading, role } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <RouteLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!canAccessBillingPlan(role)) {
    return <Navigate to={getUnauthorizedBillingRedirect()} replace />;
  }

  return <>{children}</>;
}

export function BillingSubscribeRoute({ children }: RoleRouteProps) {
  const { user, isLoading, role } = useAuth();
  const location = useLocation();
  const billingRouteAccess = useBillingRouteAccess();

  if (isLoading || billingRouteAccess.isLoading) {
    return <RouteLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (
    !canAccessSubscribePage({
      role,
      isBillingOwner: billingRouteAccess.isBillingOwner,
      subscriptionStatus: billingRouteAccess.subscriptionStatus,
    })
  ) {
    return <Navigate to={getUnauthorizedBillingRedirect()} replace />;
  }

  return <>{children}</>;
}
export function PlatformAdminRoute({ children }: { children: React.ReactNode }) {
  const { isPlatformAdmin, isLoading } = useAuth();

  if (isLoading) {
    return <div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  }

  if (!isPlatformAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
