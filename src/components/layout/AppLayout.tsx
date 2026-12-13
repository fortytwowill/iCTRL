import { useState, type ReactNode } from "react";
import { Link, useLocation, Outlet } from "react-router-dom";
import {
  IconPackage, IconClipboardList, IconSettings,
  IconArrowDownLeft, IconArrowUpRight, IconChevronDown, IconLogout,
  IconUser, IconMapPin, IconScan, IconBug,
} from "@tabler/icons-react";
import {
  AppShell, Burger, Group, UnstyledButton, Text, Menu, Divider,
  ScrollArea, NavLink as MantineNavLink, Box, Avatar,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeToggle } from "@/components/theme-toggle";
import { BrandMark } from "@/components/common/BrandMark";
import { BugReportDialog } from "@/components/bug-report/BugReportDialog";
import motionClasses from "@/components/ui/motion.module.css";

// Only destinations that have a page. Serial / Batch, Purchase Orders, Bundles
// and Reports were listed here with nothing behind them, so every one of them
// dropped the user on the 404 screen. Their server routes exist under
// server/src/routes/, so the links come back when the pages do.
const mainNavItems = [
  { path: "/", label: "Inventory", icon: IconPackage },
  { path: "/scanner", label: "Scanner", icon: IconScan },
  { path: "/locations", label: "Locations", icon: IconMapPin },
];

const logSubItems = [
  { path: "/logs/output", label: "Output Log", icon: IconArrowDownLeft },
  { path: "/logs/input", label: "Input Log", icon: IconArrowUpRight },
];

const settingsSubItems = [
  { path: "/manage", label: "Management", icon: IconPackage },
  { path: "/configurations", label: "Configurations", icon: IconSettings },
];

export function AppLayout({ children }: { children?: ReactNode }) {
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
  const userDisplayName = profile?.displayName?.trim() || user?.email?.split("@")[0] || "User";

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
              <Text size="sm" fw={500}>{item.label}</Text>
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
              <IconClipboardList size={16} />
              <Text size="sm" fw={500}>Logs</Text>
              <IconChevronDown size={12} />
            </Group>
          </UnstyledButton>
        </Menu.Target>
        <Menu.Dropdown>
          {logSubItems.map((item) => {
            const Icon = item.icon;
            return (
              <Menu.Item key={item.path} component={Link} to={item.path} leftSection={<Icon size={16} />}>
                {item.label}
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
                <IconSettings size={16} />
                <Text size="sm" fw={500}>Settings</Text>
                <IconChevronDown size={12} />
              </Group>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            {visibleSettingsItems.map((item) => {
              const Icon = item.icon;
              return (
                <Menu.Item key={item.path} component={Link} to={item.path} leftSection={<Icon size={16} />}>
                  {item.label}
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
          <ThemeToggle />
        </Group>

        {mainNavItems.map((item) => (
          <MantineNavLink
            key={item.path}
            component={Link}
            to={item.path}
            label={item.label}
            leftSection={<item.icon size={18} />}
            active={location.pathname === item.path}
            onClick={toggleMobile}
            variant="filled"
            color="blue"
          />
        ))}

        <Divider my="sm" />
        <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4} ml="sm">Logs</Text>
        {logSubItems.map((item) => (
          <MantineNavLink
            key={item.path}
            component={Link}
            to={item.path}
            label={item.label}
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
            <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4} ml="sm">Settings</Text>
            {visibleSettingsItems.map((item) => (
              <MantineNavLink
                key={item.path}
                component={Link}
                to={item.path}
                label={item.label}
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
        <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4} ml="sm">Account</Text>
        <MantineNavLink
          component={Link}
          to="/profile-settings"
          label="Profile Settings"
          leftSection={<IconUser size={18} />}
          active={location.pathname === "/profile-settings"}
          onClick={toggleMobile}
          variant="filled"
          color="blue"
        />
        <MantineNavLink
          label="Sign Out"
          leftSection={<IconLogout size={18} />}
          color="red"
          onClick={() => { signOut(); toggleMobile(); }}
          variant="light"
        />
      </Box>
    </ScrollArea>
  );

  // ponytail: Mobile bottom nav kept as custom flex for exact UX parity; upgrade to Mantine Tabs if layout permits
  const mobileBottomItems = [
    { path: "/", label: "Inventory", icon: IconPackage },
    ...(isReadOnly ? [] : [{ path: "/scanner", label: "Scanner", icon: IconScan }]),
    { path: "/logs/output", label: "Logs", icon: IconClipboardList },
    ...(isAdmin ? [{ path: "/manage", label: "Manage", icon: IconSettings }] : []),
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
              aria-label={mobileOpened ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpened}
            />
            <Link to="/" style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none" }}>
              <BrandMark size={32} />
              <Text size="lg" fw={700} variant="gradient" gradient={{ from: "blue", to: "cyan" }}>iCTRL</Text>
            </Link>
          </Group>

          <Group visibleFrom="md" gap="xs">
            {renderDesktopNav()}
            <ThemeToggle />
            
            <Menu shadow="md" width={220}>
              <Menu.Target>
                <UnstyledButton>
                  <Group gap={8}>
                    <Avatar radius="xl" size="sm" color="blue">
                      {user?.email?.charAt(0).toUpperCase() || "U"}
                    </Avatar>
                    <Text size="sm" fw={500} visibleFrom="lg">{userDisplayName}</Text>
                    <IconChevronDown size={12} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>{user?.email}</Menu.Label>
                <Menu.Item component={Link} to="/profile-settings" leftSection={<IconUser size={16} />}>
                  Profile Settings
                </Menu.Item>
                {/* BugReportDialog is a controlled modal with no trigger of its
                    own, so without this item the whole feature was unreachable. */}
                <Menu.Item
                  leftSection={<IconBug size={16} />}
                  onClick={() => setBugReportOpen(true)}
                >
                  Report a Bug
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => signOut()}>
                  Sign Out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="0">
        {renderMobileNavLinks()}
      </AppShell.Navbar>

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
              const isActive = item.path === "/logs/output" 
                ? location.pathname.startsWith("/logs")
                : item.path === "/manage"
                ? location.pathname === "/manage" || location.pathname === "/configurations"
                : location.pathname === item.path;
              return (
                <UnstyledButton
                  key={item.path}
                  component={Link}
                  to={item.path}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, height: "100%" }}
                  c={isActive ? "blue" : "dimmed"}
                  aria-current={isActive ? "page" : undefined}
                >
                  <Icon size={20} stroke={isActive ? 2 : 1.5} />
                  <Text size="xs" fw={500}>{item.label}</Text>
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