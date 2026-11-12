import { Center, Stack, Text } from "@mantine/core";
import { AnimatedBrandMark } from "@/components/common/BrandMark";

/**
 * The one full-screen wait. Route chunks (the Suspense fallback in App.tsx)
 * and session resolution (pages/Home.tsx, the guards in ProtectedRoute.tsx,
 * AcceptInvitation) all render this, so a cold visit reads as a single
 * continuous wait rather than different spinners swapping places.
 */
export function LoadingScreen() {
  return (
    <Center h="100dvh" role="status">
      <Stack align="center" gap="md">
        <AnimatedBrandMark state="loading" />
        <Text size="sm" c="dimmed">
          Loading iCTRL...
        </Text>
      </Stack>
    </Center>
  );
}
