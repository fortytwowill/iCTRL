import { Check, Circle } from "lucide-react";
import { VisuallyHidden } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { MIN_PASSWORD_LENGTH, PASSWORD_RULES } from "@shared/password";

/**
 * Plain spans: it renders inside an input description, which is a <p> and
 * already sets the size and colour.
 */
export function PasswordRules({ value }: { value: string }) {
  const { t } = useTranslation();
  return (
    <>
      {PASSWORD_RULES.map((rule) => {
        const met = rule.met(value);
        return (
          <span key={rule.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {met ? (
              <Check size={12} color="var(--mantine-color-green-filled)" aria-hidden />
            ) : (
              <Circle size={12} aria-hidden />
            )}
            <VisuallyHidden>{t(met ? "auth.passwordRules.met" : "auth.passwordRules.notMet")}</VisuallyHidden>
            {t(`auth.passwordRules.${rule.id}`, { count: MIN_PASSWORD_LENGTH })}
          </span>
        );
      })}
    </>
  );
}
