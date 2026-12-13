import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { publicArea } from "./locales/areas/public";
import { appArea } from "./locales/areas/app";
import { opsArea } from "./locales/areas/ops";

const areas = [publicArea, appArea, opsArea];
const merge = (lang: "en" | "fr" | "de") =>
  Object.assign({}, ...areas.map((a) => a[lang]));

const storage = typeof localStorage !== "undefined" ? localStorage : undefined;
const saved = storage?.getItem("ictrl-language");
const detected = (typeof navigator !== "undefined" ? navigator.language : "en").split("-")[0];
const initial = saved && ["en", "fr", "de"].includes(saved) ? saved : detected;

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: merge("en") },
    fr: { translation: merge("fr") },
    de: { translation: merge("de") },
  },
  lng: ["en", "fr", "de"].includes(initial) ? initial : "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

if (typeof document !== "undefined") document.documentElement.lang = i18n.language;

i18n.on("languageChanged", (lng) => {
  storage?.setItem("ictrl-language", lng);
  if (typeof document !== "undefined") document.documentElement.lang = lng;
});

export default i18n;
