import { useEffect } from "react";
import { useSentrySettings } from "@/hooks/useSentrySettings";
import { setErrorReportingDsn } from "@/lib/errorReporting";

/** Points the browser's error reporter at the active organisation's Sentry project, or at nothing. */
export function ErrorReportingBridge() {
  const { data } = useSentrySettings();
  const dsn = data?.dsn ?? "";
  useEffect(() => {
    void setErrorReportingDsn(dsn);
  }, [dsn]);
  return null;
}
