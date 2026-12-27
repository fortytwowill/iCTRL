import { Select } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { LANGUAGES, type Language } from "@shared/languages";

const LANGUAGE_NAMES: Record<Language, string> = { en: "English", fr: "Français", es: "Español" };

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();
  return (
    <Select
      data={LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }))}
      value={i18n.language}
      onChange={(value) => {
        if (value) void i18n.changeLanguage(value);
      }}
      aria-label={t("misc.language")}
      size="sm"
      w={130}
    />
  );
}
