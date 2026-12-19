import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import i18n from "@/i18n";
import { notifications } from "@mantine/notifications";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, failWithServerReason } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";

/**
 * The organisation's Sentry DSN. Every member may read it (their browser reports its own
 * errors with it, and a DSN is public by design); only the master admin may change it.
 */
export interface SentrySettingsView {
  /** "" when error reporting is off. */
  dsn: string;
}

export function useSentrySettings() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.sentrySettings.for(currentOrg?.id),
    queryFn: async (): Promise<SentrySettingsView> => {
      const res = await fetch("/api/settings/sentry", { credentials: "include" });
      if (!res.ok) await failWithServerReason(res, "Failed to fetch error reporting settings");
      return res.json();
    },
    enabled: !!currentOrg,
  });
}

export function useUpdateSentrySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: SentrySettingsView) => {
      const res = await fetch("/api/settings/sentry", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to save error reporting settings");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sentrySettings.all });
      notifications.show({
        title: i18n.t("misc.saved"),
        message: i18n.t("misc.sentrySettingsUpdated"),
        color: "green",
      });
    },
    onError: (e: unknown) => {
      notifications.show({ title: i18n.t("misc.error"), message: errorMessage(e), color: "red" });
    },
  });
}
