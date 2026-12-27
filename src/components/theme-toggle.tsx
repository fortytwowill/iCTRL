import { Center, SegmentedControl, VisuallyHidden, useMantineColorScheme } from "@mantine/core";
import { flushSync } from "react-dom";
import { useReducedMotion } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import { Moon, Sun, Monitor } from "lucide-react";

const MODES = [
  { value: "light", icon: Sun, labelKey: "nav.themeLight" },
  { value: "auto", icon: Monitor, labelKey: "nav.themeAuto" },
  { value: "dark", icon: Moon, labelKey: "nav.themeDark" },
];

export function ThemeToggle() {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const reduceMotion = useReducedMotion();

  const change = (value: string) => {
    const apply = () => setColorScheme(value as "light" | "dark" | "auto");
    // Browsers without View Transitions, and anyone who asked for less motion, get the plain swap.
    if (!reduceMotion && "startViewTransition" in document)
      document.startViewTransition(() => flushSync(apply));
    else apply();
  };

  return (
    <SegmentedControl
      data={MODES.map(({ value, icon: Icon, labelKey }) => ({
        value,
        label: (
          <Center>
            <Icon size={16} aria-hidden />
            <VisuallyHidden>{t(labelKey)}</VisuallyHidden>
          </Center>
        ),
      }))}
      value={colorScheme}
      onChange={change}
      size="xs"
      radius="md"
      data-testid="theme-toggle"
      aria-label={t("nav.theme")}
    />
  );
}
