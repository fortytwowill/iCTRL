import { Button } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ErrorScreen } from "@/components/common/ErrorScreen";
import { useAuth } from "@/contexts/AuthContext";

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
