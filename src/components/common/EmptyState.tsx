import type { ReactNode } from "react";
import { Stack, Text } from "@mantine/core";
import { BrandStateMark } from "@/components/common/BrandMark";
import motionClasses from "@/components/ui/motion.module.css";

export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <Stack align="center" gap="sm" py="xl" className={motionClasses.pageEnter}>
      <BrandStateMark state="empty" size={56} />
      <Text c="dimmed" ta="center">
        {message}
      </Text>
      {action}
    </Stack>
  );
}
