import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FileText,
  Menu,
  Package,
  ScanLine,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Button,
  Card,
  Text,
  Group,
  Stack,
  Drawer,
  Box,
  Flex,
  Anchor,
  Divider,
  ActionIcon,
  Container,
  Title,
  SimpleGrid,
  Accordion,
} from "@mantine/core";
import { BrandMark } from "@/components/common/BrandMark";
import { ThemeToggle } from "@/components/theme-toggle";
import { LanguageSwitcher } from "@/components/common/LanguageSwitcher";
import { buildLoginHref } from "@/lib/authNavigation";
import { useTranslation } from "react-i18next";

export default function LandingPage() {
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const implementedFeatures = [
    { title: t("landing.impl1Title"), description: t("landing.impl1Desc"), icon: ScanLine },
    { title: t("landing.impl2Title"), description: t("landing.impl2Desc"), icon: Users },
    { title: t("landing.impl3Title"), description: t("landing.impl3Desc"), icon: FileText },
    { title: t("landing.impl4Title"), description: t("landing.impl4Desc"), icon: CheckCircle2 },
  ];
  const showcaseFeatures = [
    { title: t("landing.showcase1Title"), description: t("landing.showcase1Desc"), icon: ShieldCheck },
    { title: t("landing.showcase2Title"), description: t("landing.showcase2Desc"), icon: BarChart3 },
    { title: t("landing.showcase3Title"), description: t("landing.showcase3Desc"), icon: ClipboardList },
    { title: t("landing.showcase4Title"), description: t("landing.showcase4Desc"), icon: Package },
  ];
  const faqs = [
    { question: t("landing.faq1Q"), answer: t("landing.faq1A") },
    { question: t("landing.faq2Q"), answer: t("landing.faq2A") },
    { question: t("landing.faq3Q"), answer: t("landing.faq3A") },
    { question: t("landing.faq4Q"), answer: t("landing.faq4A") },
  ];

  return (
    <Box style={{ minHeight: "100vh" }}>
      {/* Sticky with no background let the hero text scroll through the logo and
          the theme buttons; the page background is opaque behind it instead. */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          background: "var(--mantine-color-body)",
          borderBottom: "1px solid var(--mantine-color-border)",
        }}
      >
        <Container size="xl" px="md">
          <Flex h={64} align="center" justify="space-between">
            <Group gap="xs">
              <Anchor href="#hero" underline="never">
                <Flex align="center" gap="xs">
                  <BrandMark size={40} />
                  <Text fw={700} size="lg">
                    iCTRL
                  </Text>
                </Flex>
              </Anchor>
            </Group>

            <Group gap="md" visibleFrom="md">
              <Anchor href="#features" underline="hover" c="dimmed" fw={500}>
                {t("landing.navFeatures")}
              </Anchor>
              <Anchor href="#faq" underline="hover" c="dimmed" fw={500}>
                {t("landing.navFaq")}
              </Anchor>
              <Anchor
                href="https://github.com/fortytwowill/iCTRL"
                target="_blank"
                rel="noreferrer"
                underline="hover"
                c="dimmed"
                fw={500}
              >
                GitHub
              </Anchor>
            </Group>

            <Group gap="xs">
              <LanguageSwitcher />
              <ThemeToggle />
              <Group gap="xs" visibleFrom="lg">
                <Button component={Link} to={buildLoginHref({ mode: "signin" })} variant="subtle">
                  {t("common.signIn")}
                </Button>
                <Button component={Link} to={buildLoginHref({ mode: "signup" })}>
                  {t("landing.selfHostFree")}
                </Button>
              </Group>

              <ActionIcon
                variant="subtle"
                size="lg"
                hiddenFrom="lg"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label={mobileMenuOpen ? t("landing.closeNavMenu") : t("landing.openNavMenu")}
                aria-expanded={mobileMenuOpen}
              >
                <Menu size={20} />
              </ActionIcon>
            </Group>
          </Flex>
        </Container>

        <Drawer
          opened={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          position="right"
          size={256}
          padding="md"
        >
          <Stack gap="sm" mt="md">
            <Flex align="center" justify="space-between" px="sm" pb="xs">
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                {t("landing.themeLabel")}
              </Text>
              <LanguageSwitcher />
              <ThemeToggle />
            </Flex>

            <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm">
              {t("landing.navigationLabel")}
            </Text>
            <Anchor
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              underline="hover"
              c="dimmed"
              fw={500}
              py={8}
              px="sm"
              style={{ borderRadius: "var(--mantine-radius-md)" }}
            >
              {t("landing.navFeatures")}
            </Anchor>
            <Anchor
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              underline="hover"
              c="dimmed"
              fw={500}
              py={8}
              px="sm"
              style={{ borderRadius: "var(--mantine-radius-md)" }}
            >
              {t("landing.navFaq")}
            </Anchor>

            <Divider my="xs" />
            <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm">
              {t("landing.accountLabel")}
            </Text>
            <Anchor
              component={Link}
              to={buildLoginHref({ mode: "signin" })}
              onClick={() => setMobileMenuOpen(false)}
              underline="hover"
              c="dimmed"
              fw={500}
              py={8}
              px="sm"
              style={{ borderRadius: "var(--mantine-radius-md)" }}
            >
              {t("common.signIn")}
            </Anchor>
            <Anchor
              component={Link}
              to={buildLoginHref({ mode: "signup" })}
              onClick={() => setMobileMenuOpen(false)}
              underline="hover"
              c="var(--mantine-color-primary-filled)"
              fw={500}
              py={8}
              px="sm"
              style={{ borderRadius: "var(--mantine-radius-md)" }}
            >
              {t("landing.selfHostFree")}
            </Anchor>
          </Stack>
        </Drawer>
      </header>

      <main>
        <section id="hero" style={{ borderBottom: "1px solid var(--mantine-color-border)" }}>
          <Container size="md" px="md" py={80}>
            <Stack gap="xl" align="center">
              <Stack gap="md" align="center">
                <Title
                  order={1}
                  ta="center"
                  style={{ fontSize: "clamp(2rem, 5vw, 3.5rem)", lineHeight: 1.1 }}
                >
                  {t("landing.heroTitle")}
                </Title>
                <Text size="lg" c="dimmed" ta="center" maw={600}>
                  {t("landing.heroSubtitle")}
                </Text>
              </Stack>

              <Group gap="sm">
                <Button
                  component={Link}
                  to={buildLoginHref({ mode: "signup" })}
                  size="lg"
                  rightSection={<ArrowRight size={16} />}
                >
                  {t("landing.selfHostFree")}
                </Button>
                <Button
                  component="a"
                  href="https://github.com/fortytwowill/iCTRL"
                  target="_blank"
                  rel="noreferrer"
                  size="lg"
                  variant="outline"
                >
                  {t("landing.viewOnGitHub")}
                </Button>
              </Group>

              <Text size="sm" c="dimmed">
                {t("landing.heroNote")}
              </Text>
            </Stack>
          </Container>
        </section>

        <section id="features" style={{ borderBottom: "1px solid var(--mantine-color-border)" }}>
          <Container size="xl" px="md" py={80}>
            <Stack gap="xl">
              <Title order={2} ta="center" maw={600} mx="auto">
                {t("landing.showcaseTitle")}
              </Title>

              <SimpleGrid cols={{ base: 1, md: 2, xl: 4 }} spacing="lg">
                {showcaseFeatures.map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <Card key={feature.title} p="xl" radius="md" withBorder>
                      <Stack gap="md">
                        <Box
                          style={{
                            height: 48,
                            width: 48,
                            borderRadius: "var(--mantine-radius-xl)",
                            backgroundColor: "var(--mantine-color-primary-light)",
                            color: "var(--mantine-color-primary-filled)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon size={24} />
                        </Box>
                        <Stack gap="xs">
                          <Text size="lg" fw={600}>
                            {feature.title}
                          </Text>
                          <Text size="sm" c="dimmed">
                            {feature.description}
                          </Text>
                        </Stack>
                      </Stack>
                    </Card>
                  );
                })}
              </SimpleGrid>
            </Stack>
          </Container>
        </section>

        <section
          id="implementation-details"
          style={{ borderBottom: "1px solid var(--mantine-color-border)" }}
        >
          <Container size="xl" px="md" py={80}>
            <Stack gap="xl">
              <Title order={2} ta="center" maw={600} mx="auto">
                {t("landing.implementedTitle")}
              </Title>

              <SimpleGrid cols={{ base: 1, md: 2, xl: 4 }} spacing="lg">
                {implementedFeatures.map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <Card key={feature.title} p="xl" radius="md" withBorder>
                      <Stack gap="md">
                        <Box
                          style={{
                            height: 48,
                            width: 48,
                            borderRadius: "var(--mantine-radius-xl)",
                            backgroundColor: "var(--mantine-color-primary-light)",
                            color: "var(--mantine-color-primary-filled)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon size={24} />
                        </Box>
                        <Stack gap="xs">
                          <Text size="lg" fw={600}>
                            {feature.title}
                          </Text>
                          <Text size="sm" c="dimmed">
                            {feature.description}
                          </Text>
                        </Stack>
                      </Stack>
                    </Card>
                  );
                })}
              </SimpleGrid>
            </Stack>
          </Container>
        </section>

        <section id="faq">
          <Container size="lg" px="md" py={80}>
            <Stack gap="xl">
              <Title order={2} ta="center" maw={600} mx="auto">
                {t("landing.faqTitle")}
              </Title>

              <Accordion variant="separated">
                {faqs.map((item) => (
                  <Accordion.Item key={item.question} value={item.question}>
                    <Accordion.Control
                      icon={<ShieldCheck size={20} color="var(--mantine-color-primary-filled)" />}
                    >
                      <Text fw={600}>{item.question}</Text>
                    </Accordion.Control>
                    <Accordion.Panel>
                      <Text c="dimmed">{item.answer}</Text>
                    </Accordion.Panel>
                  </Accordion.Item>
                ))}
              </Accordion>
            </Stack>
          </Container>
        </section>
      </main>

      <footer style={{ borderTop: "1px solid var(--mantine-color-border)" }}>
        <Container size="xl" px="md" py="md">
          <Flex direction={{ base: "column", md: "row" }} justify="space-between" align="center" gap="md">
            <Group gap="md">
              <Text size="sm" c="dimmed">
                {t("landing.footerCopyright")}
              </Text>
              <Anchor
                component={Link}
                to="/legal/terms"
                size="sm"
                c="dimmed"
                underline="hover"
                style={{ display: "inline-block", paddingBlock: 2 }}
              >
                {t("common.terms")}
              </Anchor>
              <span aria-hidden="true">&middot;</span>
              <Anchor
                component={Link}
                to="/legal/privacy"
                size="sm"
                c="dimmed"
                underline="hover"
                style={{ display: "inline-block", paddingBlock: 2 }}
              >
                {t("common.privacy")}
              </Anchor>
              <span aria-hidden="true">&middot;</span>
              <Anchor
                href="mailto:contact@capyco.ca"
                size="sm"
                c="dimmed"
                underline="hover"
                style={{ display: "inline-block", paddingBlock: 2 }}
              >
                {t("common.contact")}
              </Anchor>
            </Group>
            <Group gap="xs">
              <ActionIcon
                component="a"
                href="https://github.com/fortytwowill/iCTRL"
                target="_blank"
                rel="noreferrer"
                variant="subtle"
                aria-label="GitHub"
              >
                <svg width={16} height={16} viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                </svg>
              </ActionIcon>
            </Group>
          </Flex>
        </Container>
      </footer>
    </Box>
  );
}
