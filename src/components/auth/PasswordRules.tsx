import { Check, Circle } from "lucide-react";
import { VisuallyHidden } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { MIN_PASSWORD_LENGTH, PASSWORD_RULES } from "@/lib/passwordPolicy";

interface PasswordRulesProps {
  value: string;
  /** Sign-up enforces the length only; see passwordLengthBreach. */
  lengthOnly?: boolean;
}

/**
 * The password policy as a checklist that ticks off while the user types.
 * Plain spans: it renders inside an input description, which is a <p> and
 * already sets the size and colour.
 */
export function PasswordRules({ value, lengthOnly = false }: PasswordRulesProps) {
  const { t } = useTranslation();
  const rules = lengthOnly ? PASSWORD_RULES.slice(0, 1) : PASSWORD_RULES;
  return (
    <>
      {rules.map((rule) => {
        const met = rule.met(value);
        return (
          <span key={rule.label} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {met ? (
              <Check size={12} color="var(--mantine-color-green-filled)" aria-hidden />
            ) : (
              <Circle size={12} aria-hidden />
            )}
            <VisuallyHidden>{t(met ? "auth.passwordRules.met" : "auth.passwordRules.notMet")}</VisuallyHidden>
            {t(`auth.passwordRules.${rule.id}`, { count: MIN_PASSWORD_LENGTH, defaultValue: rule.label })}
          </span>
        );
      })}
    </>
  );
}
