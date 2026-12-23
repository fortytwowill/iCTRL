import { Button } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ErrorScreen } from "@/components/common/ErrorScreen";
import { useAuth } from "@/contexts/AuthContext";

/** Shown when the session check or `/api/auth/me` fails, so an outage is retried instead of looking like a signed-out visitor or a missing organisation. */
export function SessionLoadError() {
  const { t } = useTranslation();
  const { retrySession } = useAuth();
  return (
    <ErrorScreen title={t("errors.connectionTitle")} message={t("auth.sessionLoadFailed")}>
      <Button size="md" onClick={() => void retrySession()}>
        {t("auth.retry")}
      </Button>
    </ErrorScreen>
  );
}
