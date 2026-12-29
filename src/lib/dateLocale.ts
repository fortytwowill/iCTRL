import type { Locale } from "date-fns";
import { es } from "date-fns/locale/es";
import { frCA } from "date-fns/locale/fr-CA";
import type { Language } from "@shared/languages";

/**
 * date-fns locale for each UI language. English is undefined on purpose: the
 * date-fns default prints the formats the app uses ("PP", "p", month and
 * weekday names) exactly as en-CA does. date-fns ships no es-419; `es` has the
 * same month and weekday names.
 */
export const dateLocales: Record<Language, Locale | undefined> = { en: undefined, fr: frCA, es };
