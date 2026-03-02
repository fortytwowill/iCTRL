import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

interface RoleRouteProps {
  children: React.ReactNode;
}

// Plans that have full read+write access
const ACTIVE_PLANS = ["trial", "starter", "business", "enterprise"];

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading, requiresInvitationCompletion, pendingInvitationToken, profile } = useAuth();
  const userId = user?.id ?? null;
  const location = useLocation();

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
    if (location.pathname === "/subscribe") {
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
  }, [userId, location.pathname, requiresInvitationCompletion]);

  // ── Loading: auth still resolving ─────────────────────────────────────────
  if (isLoading || (userId && subStatus === "checking" && !requiresInvitationCompletion)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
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

  // ── Pending: user hasn't started trial or subscribed — redirect to /subscribe ──
  if (subStatus === "pending" && location.pathname !== "/subscribe") {
    return <Navigate to="/subscribe" replace />;
  }

  // ── Expired: lock app features and send user to login warning ───────────────
  if (subStatus === "expired" && location.pathname !== "/subscribe") {
    return <Navigate to="/login?trial=expired" replace />;
  }

  return <>{children}</>;
}

export function AdminRoute({ children }: RoleRouteProps) {
  const { user, isLoading, isAdmin } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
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
  const { user, isLoading, isReadOnly } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isReadOnly) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
