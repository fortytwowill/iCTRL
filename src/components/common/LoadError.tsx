import { useState } from "react";
import { Button, Card, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { BrandStateMark } from "@/components/common/BrandMark";
import surfaces from "@/components/ui/surfaces.module.css";

/** A list that failed to load: says so and retries. Never to be shown as "nothing here". */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => unknown }) {
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };
  return (
    <Card withBorder padding="xl" role="alert" style={{ borderColor: "var(--mantine-color-red-outline)" }}>
      <Stack align="center" gap="sm" py="xl">
        <BrandStateMark state="empty" size={56} />
        <Text size="sm" c="dimmed" ta="center">
          {message}
        </Text>
        <Button
          variant="default"
          size="xs"
          loading={retrying}
          onClick={() => void retry()}
          className={surfaces.touchTarget}
        >
          {t("common.retry")}
        </Button>
      </Stack>
    </Card>
  );
}
