import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Button } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ErrorScreen } from "@/components/common/ErrorScreen";
import { useAuth } from "@/contexts/AuthContext";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { SessionLoadError } from "@/components/SessionLoadError";

export function SessionGate({ children, signedOut }: { children: ReactNode; signedOut?: ReactNode }) {
  const { user, isLoading, sessionLoadFailed } = useAuth();
  const location = useLocation();

  if (isLoading) return <LoadingScreen />;
  if (sessionLoadFailed) return <SessionLoadError />;
  if (!user) return signedOut ?? <Navigate to="/login" state={{ from: location }} replace />;
  return children;
}

export function ProtectedRoute({ children, signedOut }: { children: ReactNode; signedOut?: ReactNode }) {
  return (
    <SessionGate signedOut={signedOut}>
      <MembershipGate>{children}</MembershipGate>
    </SessionGate>
  );
}

function MembershipGate({ children }: { children: ReactNode }) {
  const { requiresInvitationCompletion, currentOrgUser } = useAuth();
  if (requiresInvitationCompletion) return <Navigate to="/accept-invitation" replace />;
  if (!currentOrgUser) return <Navigate to="/create-organization" replace />;
  return children;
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

function RoleGate({ requires, children }: { requires: "isAdmin" | "isMasterAdmin"; children: ReactNode }) {
  return useAuth()[requires] ? children : <NoAccess />;
}

export function AdminRoute({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <RoleGate requires="isAdmin">{children}</RoleGate>
    </SessionGate>
  );
}

export function MasterAdminRoute({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <RoleGate requires="isMasterAdmin">{children}</RoleGate>
    </SessionGate>
  );
}
