import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { asLanguage, LANGUAGES, type Language } from "@shared/languages";
import { publicArea } from "./locales/areas/public";
import { appArea } from "./locales/areas/app";
import { opsArea } from "./locales/areas/ops";

const areas = [publicArea, appArea, opsArea];
const merge = (lang: Language) => Object.assign({}, ...areas.map((a) => a[lang]));

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage !== "undefined" ? localStorage : undefined;
  } catch {
    return undefined;
  }
}
const storage = safeStorage();
let saved: string | null = null;
try {
  saved = storage?.getItem("ictrl-language") ?? null;
} catch {
  // Blocked storage (sandboxed iframe, cookies off) must not crash import
}
const detected = typeof navigator !== "undefined" ? navigator.language : null;

export const i18nReady = i18n.use(initReactI18next).init({
  resources: Object.fromEntries(LANGUAGES.map((lang) => [lang, { translation: merge(lang) }])),
  lng: asLanguage(saved) ?? asLanguage(detected) ?? "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

if (typeof document !== "undefined") document.documentElement.lang = i18n.language;

i18n.on("languageChanged", (lng) => {
  try {
    storage?.setItem("ictrl-language", lng);
  } catch {
    // Remembering is best effort; the language switch must still apply
  }
  if (typeof document !== "undefined") document.documentElement.lang = lng;
});

export default i18n;
