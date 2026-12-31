import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, Outlet } from "react-router-dom";
import { ChevronDown, LogOut, User, Bug } from "lucide-react";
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
import { AssistantLauncher } from "@/components/assistant/AssistantLauncher";
import { isSectionActive, navigationFor, type NavItem } from "@/components/layout/navigation";
import motionClasses from "@/components/ui/motion.module.css";

const topNavStyle = (active: boolean) => ({
  className: motionClasses.hoverRow,
  bg: active ? "var(--mantine-primary-color-light)" : undefined,
  c: active ? "var(--mantine-primary-color-light-color)" : undefined,
  style: { borderRadius: "var(--mantine-radius-md)" },
  px: "md",
  py: "xs",
});

export function AppLayout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { signOut, user, profile, canWrite, isAdmin, isMasterAdmin } = useAuth();
  const { main, sections, tabs } = navigationFor({ canWrite, isAdmin, isMasterAdmin });
  const [mobileOpened, { toggle: toggleMobile, close: closeMobile }] = useDisclosure();
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const userDisplayName = profile?.displayName?.trim() || user?.email?.split("@")[0] || t("nav.user");

  const desktopNav = (
    <Group gap={4}>
      {main.map(({ path, labelKey, icon: Icon }) => {
        const active = pathname === path;
        return (
          <UnstyledButton
            key={path}
            component={Link}
            to={path}
            {...topNavStyle(active)}
            aria-current={active ? "page" : undefined}
          >
            <Group gap={6}>
              <Icon size={16} />
              <Text size="sm" fw={500}>
                {t(labelKey)}
              </Text>
            </Group>
          </UnstyledButton>
        );
      })}

      {sections.map((section) => (
        <Menu key={section.labelKey} shadow="md" width={200}>
          <Menu.Target>
            <UnstyledButton {...topNavStyle(isSectionActive(section, pathname))}>
              <Group gap={6}>
                <section.icon size={16} />
                <Text size="sm" fw={500}>
                  {t(section.labelKey)}
                </Text>
                <ChevronDown size={12} />
              </Group>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            {section.items.map(({ path, labelKey, icon: Icon }) => (
              <Menu.Item key={path} component={Link} to={path} leftSection={<Icon size={16} />}>
                {t(labelKey)}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      ))}
    </Group>
  );

  const mobileLink = ({ path, labelKey, icon: Icon }: NavItem) => (
    <MantineNavLink
      key={path}
      component={Link}
      to={path}
      label={t(labelKey)}
      leftSection={<Icon size={18} />}
      active={pathname === path}
      onClick={closeMobile}
      variant="filled"
      color="blue"
    />
  );

  const mobileHeading = (labelKey: string) => (
    <>
      <Divider my="sm" />
      <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4} ml="sm">
        {t(labelKey)}
      </Text>
    </>
  );

  const mobileNav = (
    <ScrollArea h="calc(100vh - 80px)" type="never">
      <Box p="md">
        <Group justify="flex-end" mb="md">
          <LanguageSwitcher />
          <ThemeToggle />
        </Group>

        {main.map(mobileLink)}
        {sections.map((section) => (
          <Box key={section.labelKey}>
            {mobileHeading(section.labelKey)}
            {section.items.map(mobileLink)}
          </Box>
        ))}

        {mobileHeading("nav.account")}
        {mobileLink({ path: "/profile-settings", labelKey: "nav.profileSettings", icon: User })}
        <MantineNavLink
          component="button"
          type="button"
          label={t("nav.reportBug")}
          leftSection={<Bug size={18} />}
          onClick={() => {
            closeMobile();
            setBugReportOpen(true);
          }}
        />
        <MantineNavLink
          component="button"
          type="button"
          label={t("nav.signOut")}
          leftSection={<LogOut size={18} />}
          color="red"
          onClick={() => {
            void signOut();
            closeMobile();
          }}
          variant="light"
        />
      </Box>
    </ScrollArea>
  );

  const bottomTabs = [
    ...tabs.map((tab) => ({ ...tab, active: pathname === tab.path })),
    ...sections.map((section) => ({
      path: section.items[0].path,
      labelKey: section.tabLabelKey,
      icon: section.icon,
      active: isSectionActive(section, pathname),
    })),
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
            {desktopNav}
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
                <Menu.Item leftSection={<Bug size={16} />} onClick={() => setBugReportOpen(true)}>
                  {t("nav.reportBug")}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<LogOut size={16} />} onClick={() => void signOut()}>
                  {t("nav.signOut")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="0">{mobileNav}</AppShell.Navbar>

      <AppShell.Main>
        <Box key={pathname} className={motionClasses.pageEnter} pb={{ base: 80, md: 0 }}>
          <Outlet />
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
            {bottomTabs.map(({ path, labelKey, icon: Icon, active }) => (
              <UnstyledButton
                key={path}
                component={Link}
                to={path}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  height: "100%",
                }}
                c={active ? "blue" : "dimmed"}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={20} strokeWidth={active ? 2 : 1.5} />
                <Text size="xs" fw={500}>
                  {t(labelKey)}
                </Text>
              </UnstyledButton>
            ))}
          </Group>
        </Box>

        <BugReportDialog open={bugReportOpen} onClose={() => setBugReportOpen(false)} />
        <AssistantLauncher />
      </AppShell.Main>
    </AppShell>
  );
}
