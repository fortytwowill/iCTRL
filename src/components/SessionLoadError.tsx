import { Alert, Button, Center, Stack } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/AuthContext";

/** Shown when `/api/auth/me` fails, so a transient lookup error is retried instead of looking like a missing organisation. */
export function SessionLoadError() {
  const { t } = useTranslation();
  const { retrySession } = useAuth();
  return (
    <Center mih="100dvh" px="md">
      <Alert color="red" title={t("nav.error")} maw={480}>
        <Stack align="flex-start" gap="sm">
          <span>{t("auth.sessionLoadFailed")}</span>
          <Button variant="default" onClick={() => void retrySession()}>
            {t("auth.retry")}
          </Button>
        </Stack>
      </Alert>
    </Center>
  );
}
