import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FileText,
  Instagram,
  Linkedin,
  Menu,
  Package,
  ScanLine,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button, Card, Text, Group, Stack, Drawer, Box, Flex, Anchor, Divider, ActionIcon } from "@mantine/core";
import { ThemeToggle } from "@/components/theme-toggle";
import { buildLoginHref } from "@/lib/authNavigation";

const implementedFeatures = [
  {
    title: "Live inventory dashboard",
    description: "Search stock, see ABC classifications, catch low stock early, and export current inventory in one place.",
    icon: BarChart3,
  },
  {
    title: "Mobile scanning workflows",
    description: "Use QR code scanning to check materials out to jobs and return them back into inventory quickly.",
    icon: ScanLine,
  },
  {
    title: "Complete transaction logs",
    description: "Track who moved what, when it happened, and which project or job it was tied to with exportable history.",
    icon: ClipboardList,
  },
  {
    title: "Role-based team access",
    description: "Invite warehouse staff, admins, and read-only users with permissions that match how your operation works.",
    icon: Users,
  },
];

const showcaseFeatures = [
  {
    title: "Real-time Stock Visibility",
    description: "Dashboard shows current inventory levels, ABC classifications, and low-stock alerts at a glance.",
    icon: BarChart3,
  },
  {
    title: "Job-Based Material Tracking",
    description: "Connect every material movement to specific jobs or projects for accurate cost allocation.",
    icon: FileText,
  },
  {
    title: "Audit-Ready Reporting",
    description: "Export transaction logs and inventory snapshots for billing, compliance, and financial reporting.",
    icon: ClipboardList,
  },
  {
    title: "Multi-Location Support",
    description: "Manage inventory across warehouses, job sites, and vehicles with unified visibility.",
    icon: Package,
  },
];

const faqs = [
  {
    question: "Who is iCTRL built for?",
    answer:
      "iCTRL is built for trade and service businesses that consume materials on jobs, including construction, HVAC, electrical, plumbing, maintenance, and field-service teams.",
  },
  {
    question: "How do I deploy it?",
    answer:
      "iCTRL is fully self-hosted. Clone the repo, run docker compose up, and you have your own instance with no usage limits, no subscriptions, and no vendor lock-in.",
  },
  {
    question: "Is there a cloud-hosted option?",
    answer:
      "No. iCTRL is designed to run on your own infrastructure. This keeps your data private and eliminates per-seat pricing.",
  },
  {
    question: "Does the app support audit-friendly reporting?",
    answer:
      "Yes. iCTRL keeps separate input and output logs, tracks user activity, and supports spreadsheet exports from the main operational views.",
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <Box className="min-h-screen bg-background industrial-grid text-foreground">
      <header className="sticky top-0 z-50 border-b border-border/80 bg-background/90 backdrop-blur">
        <div className="container flex h-16 items-center px-4">
          <div className="flex flex-1 items-center justify-start">
            <a href="#hero" className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary shadow-[0_12px_24px_hsl(var(--primary)/0.25)]">
                <Package className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-lg font-bold gradient-text">iCTRL</span>
            </a>
          </div>

          <nav className="hidden items-center justify-center gap-6 text-sm font-medium md:flex">
            <a href="#features" className="transition-colors hover:text-primary text-muted-foreground">Features</a>
            <a href="#faq" className="transition-colors hover:text-primary text-muted-foreground">FAQ</a>
            <a href="https://github.com/fortytwowill/iCTRL" target="_blank" rel="noreferrer" className="transition-colors hover:text-primary text-muted-foreground">GitHub</a>
          </nav>

          <div className="flex flex-1 items-center justify-end gap-2">
            <ThemeToggle />
            <Group gap="xs" className="hidden lg:flex">
              <Button component={Link} to={buildLoginHref({ mode: "signin" })} variant="subtle">Sign In</Button>
              <Button component={Link} to={buildLoginHref({ mode: "signup" })}>Self-host free</Button>
            </Group>

            {/* Mobile Menu */}
            <ActionIcon
              variant="subtle"
              size="lg"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </ActionIcon>
            <Drawer
              opened={mobileMenuOpen}
              onClose={() => setMobileMenuOpen(false)}
              position="right"
              size={256}
              padding="md"
              withCloseButton={false}
            >
              <Stack gap="sm" mt="md">
                <Flex align="center" justify="space-between" px="sm" pb="xs">
                  <Text size="xs" fw={600} tt="uppercase" c="dimmed">Theme</Text>
                  <ThemeToggle />
                </Flex>

                <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm">Navigation</Text>
                <Anchor href="#features" onClick={() => setMobileMenuOpen(false)} underline="never" c="dimmed" fw={500} className="flex items-center gap-2 px-4 py-2 rounded-lg hover:bg-secondary transition-all">Features</Anchor>
                <Anchor href="#faq" onClick={() => setMobileMenuOpen(false)} underline="never" c="dimmed" fw={500} className="flex items-center gap-2 px-4 py-2 rounded-lg hover:bg-secondary transition-all">FAQ</Anchor>

                <Divider my="xs" />
                <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm">Account</Text>
                <Anchor component={Link} to={buildLoginHref({ mode: "signin" })} onClick={() => setMobileMenuOpen(false)} underline="never" c="dimmed" fw={500} className="flex items-center gap-2 px-4 py-2 rounded-lg hover:bg-secondary transition-all">Sign In</Anchor>
                <Anchor component={Link} to={buildLoginHref({ mode: "signup" })} onClick={() => setMobileMenuOpen(false)} underline="never" c="var(--mantine-color-primary-filled)" fw={500} className="flex items-center gap-2 px-4 py-2 rounded-lg hover:bg-primary/10 transition-all">Self-host free</Anchor>
              </Stack>
            </Drawer>
          </div>
        </div>
      </header>

      <main>
        <section id="hero" className="border-b border-border/60">
          <div className="container px-4 py-14 md:py-20">
            <div className="mx-auto max-w-3xl space-y-8 text-center">
              <Stack gap="lg">
                <Stack gap="md">
                  <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                    Track every item leaving the warehouse and tie it back to the work that used it.
                  </h1>
                  <Text size="lg" c="dimmed" className="mx-auto max-w-2xl leading-8">
                    iCTRL gives operations teams a clean dashboard, fast scanning workflows, and detailed logs — fully self-hosted, open source, no subscriptions.
                  </Text>
                </Stack>

                <Group justify="center" gap="sm">
                  <Button component={Link} to={buildLoginHref({ mode: "signup" })} size="lg" rightSection={<ArrowRight className="h-4 w-4" />}>
                    Self-host free
                  </Button>
                  <Button component="a" href="https://github.com/fortytwowill/iCTRL" target="_blank" rel="noreferrer" size="lg" variant="outline">
                    View on GitHub
                  </Button>
                </Group>

                <Text size="sm" c="dimmed">
                  Unlimited users and items. MIT licensed. Deploy on your own infrastructure.
                </Text>
              </Stack>
            </div>
          </div>
        </section>

        <section id="features" className="border-b border-border/60">
          <div className="container px-4 py-14 md:py-16">
            <div className="mx-auto max-w-2xl text-center space-y-3">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Inventory built for the way jobs actually run.
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
              {showcaseFeatures.map((feature) => {
                const Icon = feature.icon;
                return (
                  <Card key={feature.title} className="glass-card border-border/80" p="xl">
                    <Stack gap="md">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                        <Icon className="h-6 w-6" />
                      </div>
                      <Stack gap="xs">
                        <Text size="lg" fw={600}>{feature.title}</Text>
                        <Text size="sm" c="dimmed" className="leading-7">{feature.description}</Text>
                      </Stack>
                    </Stack>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        <section id="implementation-details" className="border-b border-border/60">
          <div className="container px-4 py-14 md:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Match the software to the way your team actually moves materials.
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
              {implementedFeatures.map((feature) => {
                const Icon = feature.icon;
                return (
                  <Card key={feature.title} className="glass-card border-border/80" p="xl">
                    <Stack gap="md">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                        <Icon className="h-6 w-6" />
                      </div>
                      <Stack gap="xs">
                        <Text size="lg" fw={600}>{feature.title}</Text>
                        <Text size="sm" c="dimmed" className="leading-7">{feature.description}</Text>
                      </Stack>
                    </Stack>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        <section id="faq">
          <div className="container px-4 py-14 md:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Questions teams ask before switching from spreadsheets and paper logs.</h2>
            </div>

            <div className="mx-auto mt-10 grid max-w-4xl gap-4">
              {faqs.map((item) => (
                <Card key={item.question} className="glass-card border-border/80" p="xl">
                  <Flex align="flex-start" gap="sm">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                    <Stack gap="xs">
                      <Text size="lg" fw={600}>{item.question}</Text>
                      <Text size="sm" c="dimmed" className="leading-7">{item.answer}</Text>
                    </Stack>
                  </Flex>
                </Card>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer id="site-footer" className="border-t border-border/80 bg-background/90">
        <div className="container px-4 py-8">
          <div className="flex flex-col gap-2 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
            <Group gap="md">
              <Text size="sm" c="dimmed">&copy; 2026 iCTRL contributors. MIT License.</Text>
              <Anchor component={Link} to="/legal/terms" size="sm" c="dimmed" underline="never" className="hover:text-foreground transition-colors">Terms</Anchor>
              <span aria-hidden="true">&middot;</span>
              <Anchor component={Link} to="/legal/privacy" size="sm" c="dimmed" underline="never" className="hover:text-foreground transition-colors">Privacy</Anchor>
            </Group>
            <Group gap="xs" className="md:justify-end">
              <ActionIcon component="a" href="https://github.com/fortytwowill/iCTRL" target="_blank" rel="noreferrer" variant="subtle" aria-label="GitHub">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg>
              </ActionIcon>
            </Group>
          </div>
        </div>
      </footer>
    </Box>
  );
}