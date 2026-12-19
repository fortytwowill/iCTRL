import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, Outlet } from "react-router-dom";
import {
  Package,
  ClipboardList,
  Settings,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  LogOut,
  User,
  MapPin,
  ScanLine,
  Bug,
} from "lucide-react";
import {
  AppShell,
  Burger,
  Group,
  UnstyledButton,
  Text,
  Menu,
  Divider,
  ScrollArea,
  NavLink as MantineNavLink,
  Box,
  Avatar,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeToggle } from "@/components/theme-toggle";
import { LanguageSwitcher } from "@/components/common/LanguageSwitcher";
import { BRAND_GRADIENT } from "@/theme";
import { BrandMark } from "@/components/common/BrandMark";
import { BugReportDialog } from "@/components/bug-report/BugReportDialog";
import motionClasses from "@/components/ui/motion.module.css";

// Only destinations that have a page. Serial / Batch, Purchase Orders, Bundles
// and Reports were listed here with nothing behind them, so every one of them
// dropped the user on the 404 screen. Their server routes exist under
// server/src/routes/, so the links come back when the pages do.
const mainNavItems = [
  { path: "/", labelKey: "nav.inventory", icon: Package },
  { path: "/scanner", labelKey: "nav.scanner", icon: ScanLine },
  { path: "/locations", labelKey: "nav.locations", icon: MapPin },
];

const logSubItems = [
  { path: "/logs/output", labelKey: "nav.outputLog", icon: ArrowDownLeft },
  { path: "/logs/input", labelKey: "nav.inputLog", icon: ArrowUpRight },
];

const settingsSubItems = [
  { path: "/manage", labelKey: "nav.management", icon: Package },
  { path: "/configurations", labelKey: "nav.configurations", icon: Settings },
];

export function AppLayout({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const location = useLocation();
  const { signOut, user, profile, isAdmin, isMasterAdmin, isReadOnly } = useAuth();
  // Configurations is master-admin only; Management stays with every admin.
  const visibleSettingsItems = settingsSubItems.filter(
    (item) => item.path !== "/configurations" || isMasterAdmin,
  );
  const [mobileOpened, { toggle: toggleMobile }] = useDisclosure();
  const [bugReportOpen, setBugReportOpen] = useState(false);

  const isLogsActive = location.pathname.startsWith("/logs");
  const isSettingsActive = location.pathname === "/manage" || location.pathname === "/configurations";
  const userDisplayName = profile?.displayName?.trim() || user?.email?.split("@")[0] || t("nav.user");

  const renderDesktopNav = () => (
    <Group gap={4}>
      {mainNavItems.map((item) => {
        const Icon = item.icon;
        const isActive = location.pathname === item.path;
        return (
          <UnstyledButton
            key={item.path}
            component={Link}
            to={item.path}
            className={motionClasses.hoverRow}
            bg={isActive ? "var(--mantine-primary-color-light)" : undefined}
            c={isActive ? "var(--mantine-primary-color-light-color)" : undefined}
            style={{ borderRadius: "var(--mantine-radius-md)" }}
            px="md"
            py="xs"
            aria-current={isActive ? "page" : undefined}
          >
            <Group gap={6}>
              <Icon size={16} />
              <Text size="sm" fw={500}>
                {t(item.labelKey)}
              </Text>
            </Group>
          </UnstyledButton>
        );
      })}

      <Menu shadow="md" width={200}>
        <Menu.Target>
          <UnstyledButton
            className={motionClasses.hoverRow}
            bg={isLogsActive ? "var(--mantine-primary-color-light)" : undefined}
            c={isLogsActive ? "var(--mantine-primary-color-light-color)" : undefined}
            style={{ borderRadius: "var(--mantine-radius-md)" }}
            px="md"
            py="xs"
          >
            <Group gap={6}>
              <ClipboardList size={16} />
              <Text size="sm" fw={500}>
                {t("nav.logs")}
              </Text>
              <ChevronDown size={12} />
            </Group>
          </UnstyledButton>
        </Menu.Target>
        <Menu.Dropdown>
          {logSubItems.map((item) => {
            const Icon = item.icon;
            return (
              <Menu.Item key={item.path} component={Link} to={item.path} leftSection={<Icon size={16} />}>
                {t(item.labelKey)}
              </Menu.Item>
            );
          })}
        </Menu.Dropdown>
      </Menu>

      {isAdmin && (
        <Menu shadow="md" width={200}>
          <Menu.Target>
            <UnstyledButton
              className={motionClasses.hoverRow}
              bg={isSettingsActive ? "var(--mantine-primary-color-light)" : undefined}
              c={isSettingsActive ? "var(--mantine-primary-color-light-color)" : undefined}
              style={{ borderRadius: "var(--mantine-radius-md)" }}
              px="md"
              py="xs"
            >
              <Group gap={6}>
                <Settings size={16} />
                <Text size="sm" fw={500}>
                  {t("nav.settings")}
                </Text>
                <ChevronDown size={12} />
              </Group>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            {visibleSettingsItems.map((item) => {
              const Icon = item.icon;
              return (
                <Menu.Item key={item.path} component={Link} to={item.path} leftSection={<Icon size={16} />}>
                  {t(item.labelKey)}
                </Menu.Item>
              );
            })}
          </Menu.Dropdown>
        </Menu>
      )}
    </Group>
  );

  const renderMobileNavLinks = () => (
    <ScrollArea h="calc(100vh - 80px)" type="never">
      <Box p="md">
        <Group justify="flex-end" mb="md">
          <LanguageSwitcher />
          <ThemeToggle />
        </Group>

        {mainNavItems.map((item) => (
          <MantineNavLink
            key={item.path}
            component={Link}
            to={item.path}
            label={t(item.labelKey)}
            leftSection={<item.icon size={18} />}
            active={location.pathname === item.path}
            onClick={toggleMobile}
            variant="filled"
            color="blue"
          />
        ))}

        <Divider my="sm" />
        <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4} ml="sm">
          {t("nav.logs")}
        </Text>
        {logSubItems.map((item) => (
          <MantineNavLink
            key={item.path}
            component={Link}
            to={item.path}
            label={t(item.labelKey)}
            leftSection={<item.icon size={18} />}
            active={location.pathname === item.path}
            onClick={toggleMobile}
            variant="filled"
            color="blue"
          />
        ))}

        {isAdmin && (
          <>
            <Divider my="sm" />
            <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4} ml="sm">
              {t("nav.settings")}
            </Text>
            {visibleSettingsItems.map((item) => (
              <MantineNavLink
                key={item.path}
                component={Link}
                to={item.path}
                label={t(item.labelKey)}
                leftSection={<item.icon size={18} />}
                active={location.pathname === item.path}
                onClick={toggleMobile}
                variant="filled"
                color="blue"
              />
            ))}
          </>
        )}

        <Divider my="sm" />
        <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4} ml="sm">
          {t("nav.account")}
        </Text>
        <MantineNavLink
          component={Link}
          to="/profile-settings"
          label={t("nav.profileSettings")}
          leftSection={<User size={18} />}
          active={location.pathname === "/profile-settings"}
          onClick={toggleMobile}
          variant="filled"
          color="blue"
        />
        <MantineNavLink
          label={t("nav.signOut")}
          leftSection={<LogOut size={18} />}
          color="red"
          onClick={() => {
            signOut();
            toggleMobile();
          }}
          variant="light"
        />
      </Box>
    </ScrollArea>
  );

  // ponytail: Mobile bottom nav kept as custom flex for exact UX parity; upgrade to Mantine Tabs if layout permits
  const mobileBottomItems = [
    { path: "/", label: t("nav.inventory"), icon: Package },
    ...(isReadOnly ? [] : [{ path: "/scanner", label: t("nav.scanner"), icon: ScanLine }]),
    { path: "/logs/output", label: t("nav.logs"), icon: ClipboardList },
    ...(isAdmin ? [{ path: "/manage", label: t("nav.manage"), icon: Settings }] : []),
  ];

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 300, breakpoint: "md", collapsed: { desktop: true, mobile: !mobileOpened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap="md">
            <Burger
              opened={mobileOpened}
              onClick={toggleMobile}
              hiddenFrom="md"
              size="sm"
              aria-label={mobileOpened ? t("nav.closeNav") : t("nav.openNav")}
              aria-expanded={mobileOpened}
            />
            <Link to="/" style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none" }}>
              <BrandMark size={32} />
              <Text size="lg" fw={700} variant="gradient" gradient={BRAND_GRADIENT}>
                iCTRL
              </Text>
            </Link>
          </Group>

          <Group visibleFrom="md" gap="xs">
            {renderDesktopNav()}
            <LanguageSwitcher />
            <ThemeToggle />

            <Menu shadow="md" width={220}>
              <Menu.Target>
                <UnstyledButton>
                  <Group gap={8}>
                    <Avatar radius="xl" size="sm" color="blue">
                      {user?.email?.charAt(0).toUpperCase() || "U"}
                    </Avatar>
                    <Text size="sm" fw={500} visibleFrom="lg">
                      {userDisplayName}
                    </Text>
                    <ChevronDown size={12} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>{user?.email}</Menu.Label>
                <Menu.Item component={Link} to="/profile-settings" leftSection={<User size={16} />}>
                  {t("nav.profileSettings")}
                </Menu.Item>
                {/* BugReportDialog is a controlled modal with no trigger of its
                    own, so without this item the whole feature was unreachable. */}
                <Menu.Item leftSection={<Bug size={16} />} onClick={() => setBugReportOpen(true)}>
                  {t("nav.reportBug")}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<LogOut size={16} />} onClick={() => signOut()}>
                  {t("nav.signOut")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="0">{renderMobileNavLinks()}</AppShell.Navbar>

      <AppShell.Main>
        <Box key={location.pathname} className={motionClasses.pageEnter} pb={{ base: 80, md: 0 }}>
          {children ?? <Outlet />}
        </Box>

        <Box
          hiddenFrom="md"
          pos="fixed"
          bottom={0}
          left={0}
          right={0}
          h={60}
          bg="var(--mantine-color-body)"
          style={{
            borderTop: "1px solid var(--mantine-color-default-border)",
            zIndex: 50,
          }}
        >
          <Group h="100%" grow gap={0} wrap="nowrap">
            {mobileBottomItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.path === "/logs/output"
                  ? location.pathname.startsWith("/logs")
                  : item.path === "/manage"
                    ? location.pathname === "/manage" || location.pathname === "/configurations"
                    : location.pathname === item.path;
              return (
                <UnstyledButton
                  key={item.path}
                  component={Link}
                  to={item.path}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4,
                    height: "100%",
                  }}
                  c={isActive ? "blue" : "dimmed"}
                  aria-current={isActive ? "page" : undefined}
                >
                  <Icon size={20} strokeWidth={isActive ? 2 : 1.5} />
                  <Text size="xs" fw={500}>
                    {item.label}
                  </Text>
                </UnstyledButton>
              );
            })}
          </Group>
        </Box>

        <BugReportDialog open={bugReportOpen} onClose={() => setBugReportOpen(false)} />
      </AppShell.Main>
    </AppShell>
  );
}
