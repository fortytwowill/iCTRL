import { Select } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { CSSProperties } from "react";

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "fr", label: "Français" },
  { value: "es", label: "Español" },
];

export function LanguageSwitcher({ style, width }: { style?: CSSProperties; width?: number }) {
  const { i18n, t } = useTranslation();
  return (
    <Select
      data={LANGUAGES}
      value={i18n.language}
      onChange={(v) => {
        if (v) void i18n.changeLanguage(v);
      }}
      aria-label={t("misc.language")}
      allowDeselect={false}
      size="sm"
      w={width ?? 130}
      style={style}
    />
  );
}
