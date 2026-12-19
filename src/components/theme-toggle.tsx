import { Center, SegmentedControl } from "@mantine/core";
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
    if (!reduceMotion && "startViewTransition" in document)
      document.startViewTransition(() => flushSync(apply));
    else apply();
  };

  return (
    <SegmentedControl
      data={[
        {
          value: "light",
          label: (
            <Center>
              <Sun size={16} />
            </Center>
          ),
        },
        {
          value: "auto",
          label: (
            <Center>
              <Monitor size={16} />
            </Center>
          ),
        },
        {
          value: "dark",
          label: (
            <Center>
              <Moon size={16} />
            </Center>
          ),
        },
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
