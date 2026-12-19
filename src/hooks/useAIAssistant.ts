import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import i18n from "@/i18n";
import { notifications } from "@mantine/notifications";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, failWithServerReason } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";
import { useSettings } from "@/hooks/useInventory";

/**
 * The AI assistant is configured per organisation (endpoint, model, API key,
 * on/off) by the master admin under Configurations. GET /api/settings carries a
 * derived `ai_assistant_enabled`: true only when the assistant is switched on
 * AND fully configured, so the panels know whether to render.
 */
export const AI_ASSISTANT_KEY = "ai_assistant_enabled";

export function useAIAssistant(): { enabled: boolean; loading: boolean } {
  const { data, isLoading } = useSettings();
  return { enabled: data?.[AI_ASSISTANT_KEY] === true, loading: isLoading };
}

export interface AIAssistantConfigView {
  enabled: boolean;
  endpoint: string;
  model: string;
  /** The stored key is never returned; only whether one exists. */
  hasApiKey: boolean;
}

export function useAIAssistantConfig() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.aiAssistantConfig.for(currentOrg?.id),
    queryFn: async (): Promise<AIAssistantConfigView> => {
      const res = await fetch("/api/settings/ai-assistant", { credentials: "include" });
      if (!res.ok) await failWithServerReason(res, "Failed to fetch AI assistant settings");
      return res.json();
    },
    enabled: !!currentOrg,
  });
}

export function useUpdateAIAssistantConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: { enabled?: boolean; endpoint?: string; model?: string; apiKey?: string }) => {
      const res = await fetch("/api/settings/ai-assistant", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to save AI assistant settings");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.aiAssistantConfig.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.all });
      notifications.show({
        title: i18n.t("misc.saved"),
        message: i18n.t("misc.aiSettingsUpdated"),
        color: "green",
      });
    },
    onError: (e: unknown) => {
      notifications.show({ title: i18n.t("misc.error"), message: errorMessage(e), color: "red" });
    },
  });
}
