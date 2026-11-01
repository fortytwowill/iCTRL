import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2 } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

interface RoleRouteProps {
  children: React.ReactNode;
}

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

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading, requiresInvitationCompletion, pendingInvitationToken } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <RouteLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiresInvitationCompletion && location.pathname !== "/accept-invitation") {
    const redirectSearch = pendingInvitationToken
      ? `?token=${encodeURIComponent(pendingInvitationToken)}`
      : "";
    return <Navigate to={`/accept-invitation${redirectSearch}`} replace />;
  }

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
  const location = useLocation();

  if (isAuthLoading) {
    return <RouteLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isReadOnly) {
    return <Navigate to="/" replace />;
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