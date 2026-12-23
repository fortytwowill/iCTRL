import type { Locale } from "date-fns";
import { es } from "date-fns/locale/es";
import { frCA } from "date-fns/locale/fr-CA";

/**
 * date-fns locale for each UI language. English is absent on purpose: the
 * date-fns default prints the formats the app uses ("PP", "p", month and
 * weekday names) exactly as en-CA does. date-fns ships no es-419; `es` has the
 * same month and weekday names.
 */
export const dateLocales: Record<string, Locale | undefined> = { fr: frCA, es };
