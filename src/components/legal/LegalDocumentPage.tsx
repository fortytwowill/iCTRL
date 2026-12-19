import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BrandMark } from "@/components/common/BrandMark";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, Button, Text, Title, Group, Stack, Box } from "@mantine/core";
import { useTranslation } from "react-i18next";

interface LegalDocumentPageProps {
  title: string;
  /** The small label above the title: "Legal Document", "Legal Policy". */
  kicker: string;
  summary: string;
  /** How to reach the project about this document, shown in the footer. */
  contactLine: string;
  children: ReactNode;
}

export function LegalDocumentPage({ title, kicker, summary, contactLine, children }: LegalDocumentPageProps) {
  const { t } = useTranslation();
  return (
    <Box style={{ minHeight: "100vh" }}>
      <Box component="header" style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}>
        <Group justify="space-between" align="center" maw={1200} mx="auto" px="md" py="md">
          <Link to="/" style={{ textDecoration: "none", color: "inherit" }}>
            <Group gap="sm">
              <BrandMark />
              <div>
                <Text size="sm" fw={500} c="dimmed">
                  iCTRL
                </Text>
                <Text size="lg" fw={600}>
                  {title}
                </Text>
              </div>
            </Group>
          </Link>
          <ThemeToggle />
        </Group>
      </Box>

      <Box component="main" maw={1200} mx="auto" px="md" py="xl">
        <Card withBorder padding={0}>
          <Card.Section p="xl" bg="var(--mantine-color-gray-0)">
            <Stack gap="md" maw={800}>
              <Text size="xs" fw={700} tt="uppercase" c="blue">
                {kicker}
              </Text>
              <Title order={2}>{title}</Title>
              <Text size="sm" c="dimmed" maw={600}>
                {summary}
              </Text>
            </Stack>
          </Card.Section>

          <Card.Section p="xl" style={{ maxHeight: "68vh", overflowY: "auto" }}>
            {children}
          </Card.Section>
        </Card>
      </Box>

      <Box
        component="footer"
        style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}
        px="xl"
        py="md"
      >
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Text size="xs" c="dimmed">
            {t("legal.readOnly")} {contactLine}
          </Text>
          <Button variant="outline" component={Link} to="/login?mode=signin">
            {t("legal.backToSignIn")}
          </Button>
        </Group>
      </Box>
    </Box>
  );
}
