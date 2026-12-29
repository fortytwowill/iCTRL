import { useEffect } from "react";
import { useSentrySettings } from "@/hooks/useOrgSettings";
import { setErrorReportingDsn } from "@/lib/errorReporting";

export function ErrorReportingBridge() {
  const { data } = useSentrySettings();
  const dsn = data?.dsn ?? "";
  useEffect(() => {
    void setErrorReportingDsn(dsn);
  }, [dsn]);
  return null;
}
