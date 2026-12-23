import { Link, Navigate, useLocation } from "react-router-dom";
import { Button } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ErrorScreen } from "@/components/common/ErrorScreen";
import { useAuth } from "@/contexts/AuthContext";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { SessionLoadError } from "@/components/SessionLoadError";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

interface RoleRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const {
    user,
    isLoading,
    requiresInvitationCompletion,
    pendingInvitationToken,
    currentOrgUser,
    sessionLoadFailed,
  } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (sessionLoadFailed) {
    return <SessionLoadError />;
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

  if (!currentOrgUser) {
    return <Navigate to="/create-organization" replace />;
  }

  return <>{children}</>;
}

/** The server refuses these pages to this role anyway; this says so instead of silently changing the address. */
function NoAccess() {
  const { t } = useTranslation();
  return (
    <ErrorScreen fullPage={false} title={t("errors.noAccessTitle")} message={t("errors.noAccessMessage")}>
      <Button component={Link} to="/" size="md">
        {t("notFound.backToHome")}
      </Button>
    </ErrorScreen>
  );
}

function RoleRoute({ requires, children }: RoleRouteProps & { requires: "isAdmin" | "isMasterAdmin" }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.isLoading) {
    return <LoadingScreen />;
  }

  if (auth.sessionLoadFailed) {
    return <SessionLoadError />;
  }

  if (!auth.user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!auth[requires]) {
    return <NoAccess />;
  }

  return <>{children}</>;
}

export function AdminRoute({ children }: RoleRouteProps) {
  return <RoleRoute requires="isAdmin">{children}</RoleRoute>;
}

export function MasterAdminRoute({ children }: RoleRouteProps) {
  return <RoleRoute requires="isMasterAdmin">{children}</RoleRoute>;
}
