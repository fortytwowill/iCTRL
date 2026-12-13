import { SegmentedControl } from "@mantine/core";
import { useMantineColorScheme } from "@mantine/core";
import { flushSync } from "react-dom";
import { useReducedMotion } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import { Moon, Sun, Monitor } from "lucide-react";

// ponytail: three-mode toggle via Mantine built-in; no custom state or mount guard needed.

export function ThemeToggle() {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const reduceMotion = useReducedMotion();

  const change = (value: string) => {
    const apply = () => setColorScheme(value as "light" | "dark" | "auto");
    // Browsers without View Transitions, and anyone who asked for less motion, get the plain swap.
    if (!reduceMotion && "startViewTransition" in document) document.startViewTransition(() => flushSync(apply));
    else apply();
  };

  return (
    <SegmentedControl
      data={[
        { value: "light", label: <Sun size={16} /> },
        { value: "auto", label: <Monitor size={16} /> },
        { value: "dark", label: <Moon size={16} /> },
      ]}
      value={colorScheme}
      onChange={change}
      size="xs"
      radius="md"
      data-testid="theme-toggle"
      aria-label={t("nav.theme")}
    />
  );
}