import { Center, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { BrandStateMark } from "@/components/common/BrandMark";

/**
 * The one full-screen wait. Route chunks (the Suspense fallback in App.tsx)
 * and session resolution (pages/Home.tsx, the guards in ProtectedRoute.tsx,
 * AcceptInvitation) all render this, so a cold visit reads as a single
 * continuous wait rather than different spinners swapping places.
 */
export function LoadingScreen() {
  const { t } = useTranslation();
  return (
    <Center h="100dvh" role="status">
      <Stack align="center" gap="md">
        <BrandStateMark state="loading" />
        <Text size="sm" c="dimmed">
          {t("misc.loading")}
        </Text>
      </Stack>
    </Center>
  );
}
