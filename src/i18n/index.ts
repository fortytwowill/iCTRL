import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { publicArea } from "./locales/areas/public";
import { appArea } from "./locales/areas/app";
import { opsArea } from "./locales/areas/ops";

const areas = [publicArea, appArea, opsArea];
const merge = (lang: "en" | "fr" | "es") => Object.assign({}, ...areas.map((a) => a[lang]));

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
  // ponytail: blocked storage (sandboxed iframe, cookies off) must not crash import
}
const detected = (typeof navigator !== "undefined" ? (navigator.language ?? "en") : "en").split("-")[0];
const initial = saved && ["en", "fr", "es"].includes(saved) ? saved : detected;

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: merge("en") },
    fr: { translation: merge("fr") },
    es: { translation: merge("es") },
  },
  lng: ["en", "fr", "es"].includes(initial) ? initial : "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

if (typeof document !== "undefined") document.documentElement.lang = i18n.language;

i18n.on("languageChanged", (lng) => {
  try {
    storage?.setItem("ictrl-language", lng);
  } catch {
    // ponytail: persistence is best-effort; language switch must still apply
  }
  if (typeof document !== "undefined") document.documentElement.lang = lng;
});

export default i18n;
