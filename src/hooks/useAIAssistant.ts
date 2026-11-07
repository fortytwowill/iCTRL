import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import { useAuth } from "@/contexts/AuthContext";
import { loadPuterAI } from "@/lib/puterAI";

/**
 * The single place that decides whether the Puter AI integration runs.
 *
 * Two gates, answering to two different people:
 *
 * - `allowedByDeployment` comes from PUTER_AI_ENABLED on the server. The
 *   operator decides whether a third-party script may execute in this
 *   deployment's origin at all.
 * - `enabled` is the organisation's own choice, stored in the settings
 *   key/value table and off unless someone turns it on.
 *
 * Both must be true before `loadPuterAI()` is called, and nothing fetches the
 * script until then. Before this existed, index.html loaded it unconditionally
 * while the Settings switch was a literal `checked={true}` with an empty
 * handler and PUTER_AI_ENABLED was read by nothing, so all three surfaces
 * described an opt-in that did not exist.
 */

export const AI_ASSISTANT_KEY = "ai_assistant_enabled";
export const AI_ASSISTANT_AVAILABLE_KEY = "ai_assistant_available";

type SettingsResponse = Record<string, unknown> | null;

export interface AIAssistantState {
  /** The deployment permits the integration. */
  allowedByDeployment: boolean;
  /** This organisation has turned it on, and the deployment permits it. */
  enabled: boolean;
  /** The script is loaded and `puter.ai` is callable. */
  ready: boolean;
  /** Still reading the settings, so neither answer is known yet. */
  loading: boolean;
}

export function useAIAssistant(): AIAssistantState {
  const { currentOrg } = useAuth();
  const [ready, setReady] = useState(false);

  const query = useQuery<SettingsResponse>({
    queryKey: ["settings", currentOrg?.id],
    queryFn: async () => {
      if (!currentOrg) return null;
      const res = await fetch(`/api/settings?orgId=${currentOrg.id}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to fetch settings");
      return res.json();
    },
    enabled: !!currentOrg,
  });

  const allowedByDeployment = query.data?.[AI_ASSISTANT_AVAILABLE_KEY] === true;
  const enabled = allowedByDeployment && query.data?.[AI_ASSISTANT_KEY] === true;

  useEffect(() => {
    if (!enabled) {
      setReady(false);
      return;
    }
    let cancelled = false;
    loadPuterAI().then((loaded) => {
      if (!cancelled) setReady(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { allowedByDeployment, enabled, ready, loading: query.isLoading };
}

/**
 * Writes the organisation's switch. PUT /api/settings upserts only the keys it
 * is given, so this leaves every other setting alone, and the server refuses
 * `true` when the deployment forbids it.
 */
export function useUpdateAIAssistantEnabled() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (nextEnabled: boolean) => {
      const res = await fetch(`/api/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ [AI_ASSISTANT_KEY]: nextEnabled }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to update the AI assistant setting");
      }
      return res.json();
    },
    // The switch moves immediately; the server can still refuse it (a
    // deployment that forbids the assistant answers 400), and the snapshot
    // restore flips it back with the reason.
    onMutate: async (nextEnabled) => {
      await queryClient.cancelQueries({ queryKey: ["settings"] });
      const previous = queryClient.getQueriesData({ queryKey: ["settings"] });
      queryClient.setQueriesData<Record<string, unknown>>(
        { queryKey: ["settings"] },
        (old) => (old ? { ...old, [AI_ASSISTANT_KEY]: nextEnabled } : old),
      );
      return { previous };
    },
    onSuccess: (_data, nextEnabled) => {
      notifications.show({
        title: "Saved",
        message: nextEnabled ? "AI assistant enabled" : "AI assistant disabled",
        color: "green",
      });
    },
    onError: (error: unknown, _nextEnabled, context) => {
      context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
      notifications.show({
        title: "Error",
        message: error instanceof Error ? error.message : String(error),
        color: "red",
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}
