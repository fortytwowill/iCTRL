import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { LoadingScreen } from "@/components/common/LoadingScreen";

interface ProtectedRouteProps {
 children: React.ReactNode;
}

interface RoleRouteProps {
 children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
 const { user, isLoading, requiresInvitationCompletion, pendingInvitationToken } = useAuth();
 const location = useLocation();

 if (isLoading) {
 return <LoadingScreen />;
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
 return <LoadingScreen />;
 }

 if (!user) {
 return <Navigate to="/login" state={{ from: location }} replace />;
 }

 if (!isAdmin) {
 return <Navigate to="/" replace />;
 }

 return <>{children}</>;
}

export function MasterAdminRoute({ children }: RoleRouteProps) {
  const { user, isLoading, isMasterAdmin } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isMasterAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function WriteAccessRoute({ children }: RoleRouteProps) {
 const { user, isLoading: isAuthLoading, isReadOnly } = useAuth();
 const location = useLocation();

 if (isAuthLoading) {
 return <LoadingScreen />;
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
 return <LoadingScreen />;
 }

 if (!isPlatformAdmin) {
 return <Navigate to="/" replace />;
 }

 return <>{children}</>;
}