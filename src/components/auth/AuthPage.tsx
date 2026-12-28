import type { ReactNode } from "react";
import { Anchor, Box, Group, Stack, Text, Title } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { BrandMark } from "@/components/common/BrandMark";
import { ThemeToggle } from "@/components/theme-toggle";

interface AuthPageProps {
  title: string;
  description?: string;
  topLeft?: ReactNode;
  children: ReactNode;
}

export function AuthPage({ title, description, topLeft, children }: AuthPageProps) {
  const { t } = useTranslation();
  return (
    <Box maw={400} mx="auto" px="md" mt={{ base: 48, sm: 100 }}>
      <Group justify={topLeft ? "space-between" : "flex-end"}>
        {topLeft}
        <ThemeToggle />
      </Group>
      <Stack align="center" gap="sm" mb="lg">
        <BrandMark size={48} />
        <Title order={1} size="h2" ta="center">
          {title}
        </Title>
        {description && (
          <Text size="sm" c="dimmed" ta="center">
            {description}
          </Text>
        )}
      </Stack>

      {children}

      <Group justify="center" gap={0} mt="lg">
        <Anchor component={Link} to="/legal/terms" size="sm" c="dimmed" p="xs">
          {t("common.terms")}
        </Anchor>
        <Text size="sm" c="dimmed" aria-hidden="true">
          ·
        </Text>
        <Anchor component={Link} to="/legal/privacy" size="sm" c="dimmed" p="xs">
          {t("common.privacy")}
        </Anchor>
      </Group>
    </Box>
  );
}
