import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

interface RoleRouteProps {
  children: React.ReactNode;
}

// Plans that require redirect to /subscribe before entering the app
// 'pending' → user hasn't started a trial or subscribed yet
const REDIRECT_TO_SUBSCRIBE = ["pending"];

// Plans that have full read+write access
const ACTIVE_PLANS = ["trial", "starter", "business", "enterprise"];

// 'expired' is allowed through but becomes read-only (writes blocked at DB level)

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  const [subStatus, setSubStatus] = useState<"checking" | "active" | "expired" | "pending">("checking");

  useEffect(() => {
    if (!user) {
      setSubStatus("expired");
      return;
    }

    // Don't re-check if we're already on the subscribe page or setup page
    if (location.pathname === "/subscribe" || location.pathname === "/setup") {
      setSubStatus("active");
      return;
    }

    supabase
      .rpc("get_effective_plan")
      .then(({ data, error }) => {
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
          // 'expired' — let them in but read-only
          setSubStatus("expired");
        }
      });
  }, [user, location.pathname]);

  // ── Loading: auth still resolving ─────────────────────────────────────────
  if (isLoading || (user && subStatus === "checking")) {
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
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // ── Pending: user hasn't started trial or subscribed — redirect to /subscribe ──
  if (subStatus === "pending" && location.pathname !== "/subscribe") {
    return <Navigate to="/subscribe" replace />;
  }

  // ── Expired: allow through — reads work, writes blocked at DB level ────────
  // No redirect. AppLayout shows an "expired" banner.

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
