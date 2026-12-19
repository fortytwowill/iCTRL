import { ReactNode } from "react";
import { Link, useLocation, Outlet } from "react-router-dom";
import { Users, LogOut } from "lucide-react";
import { AppShell, Burger, Group, Text, NavLink as MantineNavLink, Box, Button } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import { ThemeToggle } from "@/components/theme-toggle";
import { BRAND_GRADIENT } from "@/theme";

interface AdminLayoutProps {
  children?: ReactNode;
}

export function AdminLayout({ children }: AdminLayoutProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const [opened, { toggle }] = useDisclosure();

  // Statistics and Admins were listed here but src/pages/admin/ is empty, so
  // both links led to the 404 screen. They return when the pages do.
  const navItems = [{ label: t("nav.accounts"), href: "/admin/accounts", icon: Users }];

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 260, breakpoint: "sm", collapsed: { desktop: false, mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap="md">
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={opened ? t("nav.closeNav") : t("nav.openNav")}
              aria-expanded={opened}
            />
            <Text size="lg" fw={700} variant="gradient" gradient={BRAND_GRADIENT}>
              {t("nav.adminPanel")}
            </Text>
          </Group>

          <Group visibleFrom="sm" gap="md">
            <ThemeToggle />
            <Button component={Link} to="/" variant="outline" size="xs">
              {t("nav.exitAdmin")}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="md" style={{ display: "flex", flexDirection: "column" }}>
        <Box>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <MantineNavLink
                key={item.href}
                component={Link}
                to={item.href}
                label={item.label}
                leftSection={<Icon size={18} />}
                active={location.pathname === item.href}
                variant="filled"
                color="blue"
                onClick={() => {
                  if (opened) toggle();
                }}
              />
            );
          })}
        </Box>
        <Box mt="auto" pt="xl" style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
          <MantineNavLink
            component={Link}
            to="/"
            label={t("nav.backToApp")}
            leftSection={<LogOut size={18} />}
            color="red"
            variant="light"
          />
        </Box>
      </AppShell.Navbar>

      <AppShell.Main>
        <Group justify="flex-end" mb="md" hiddenFrom="sm">
          <ThemeToggle />
        </Group>
        {children ?? <Outlet />}
      </AppShell.Main>
    </AppShell>
  );
}
