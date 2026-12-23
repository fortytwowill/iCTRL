import type { ReactNode } from "react";
import { Center, Group, Stack, Text, Title } from "@mantine/core";
import { BrandStateMark } from "@/components/common/BrandMark";
import motionClasses from "@/components/ui/motion.module.css";

type ErrorScreenProps = {
  title: string;
  message: string;
  /** The way out: one or two buttons. */
  children: ReactNode;
  /** False where the screen sits inside the app shell, which already fills the viewport. */
  fullPage?: boolean;
};

/** A whole-page failure: the brand's empty mark, what happened in plain words, and the way out. */
export function ErrorScreen({ title, message, children, fullPage = true }: ErrorScreenProps) {
  return (
    <Center mih={fullPage ? "100dvh" : "60dvh"} px="md" py="xl">
      <Stack align="center" gap="md" maw={420} ta="center" role="alert" className={motionClasses.pageEnter}>
        <BrandStateMark state="empty" size={88} />
        <Title order={1} size="h3">
          {title}
        </Title>
        <Text c="dimmed">{message}</Text>
        <Group justify="center" gap="sm" mt="xs">
          {children}
        </Group>
      </Stack>
    </Center>
  );
}
