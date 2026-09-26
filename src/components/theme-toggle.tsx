import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

// Three-mode control replicated from Grapplr's ThemeToggle:
// stored preference (system | light | dark) shown via aria-pressed;
// System stays selected while the page renders dark.
const MODES = ["system", "light", "dark"] as const;

type Mode = (typeof MODES)[number];

const MODE_ICON: Record<Mode, typeof Sun> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

const MODE_LABEL: Record<Mode, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div
        aria-hidden
        className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-border bg-background"
      />
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme"
      className="inline-flex items-center rounded-md border border-border bg-background p-0.5"
      data-testid="theme-toggle"
    >
      {MODES.map((mode) => {
        const Icon = MODE_ICON[mode];
        const active = theme === mode;
        const label = MODE_LABEL[mode];
        return (
          <button
            key={mode}
            type="button"
            onClick={() => setTheme(mode)}
            aria-pressed={active}
            aria-label={label}
            title={label}
            className={
              "inline-flex h-9 w-9 items-center justify-center rounded-[6px] transition-colors " +
              (active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground")
            }
          >
            <Icon size={16} aria-hidden />
            <span className="sr-only">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
