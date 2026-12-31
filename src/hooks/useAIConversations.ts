import { useOrgQuery } from "@/hooks/useOrgQuery";
import { useSavingMutation } from "@/hooks/useSavingMutation";
import { request } from "@/lib/api";
import type { AIUsageSummary, ConversationDetail, ConversationShare, ConversationSummary } from "@/lib/aiConversations";
import { queryKeys } from "@/lib/queryKeys";

export function useAIUsage(enabled: boolean) {
  return useOrgQuery<AIUsageSummary>(queryKeys.aiUsage, "/ai/usage", { enabled });
}

/** Own and shared conversations, newest first, filtered by title or message text on the server. */
export function useConversations(search: string) {
  const query = search.trim();
  const params = query ? `?q=${encodeURIComponent(query)}` : "";
  return useOrgQuery<ConversationSummary[]>(queryKeys.aiConversations, `/ai/conversations${params}`, {
    params: [query],
  });
}

/** Null id: the new-conversation composer, nothing to load. */
export function useConversation(id: string | null) {
  return useOrgQuery<ConversationDetail>(queryKeys.aiConversation, `/ai/conversations/${encodeURIComponent(id ?? "")}`, {
    params: [id],
    enabled: id !== null,
  });
}

export function useConversationShares(id: string, enabled: boolean) {
  return useOrgQuery<ConversationShare[]>(
    queryKeys.aiConversationShares,
    `/ai/conversations/${encodeURIComponent(id)}/shares`,
    { params: [id], enabled },
  );
}

export function useCreateConversation() {
  return useSavingMutation<void, ConversationSummary>({
    save: () => request<ConversationSummary>("/ai/conversations", { method: "POST", timeout: true }),
    invalidates: [queryKeys.aiConversations.all],
  });
}

export function useDeleteConversation() {
  return useSavingMutation<string, unknown>({
    save: (id) =>
      request<unknown>(`/ai/conversations/${encodeURIComponent(id)}`, { method: "DELETE", timeout: true }),
    invalidates: [queryKeys.aiConversations.all, queryKeys.aiConversation.all, queryKeys.aiConversationShares.all],
    saved: "misc.assistantDeleted",
  });
}

/** One recipient at a time: the server adds or removes a single share per call. */
export function useToggleConversationShare() {
  return useSavingMutation<{ id: string; userId: string; shared: boolean }, unknown>({
    save: ({ id, userId, shared }) => {
      const path = `/ai/conversations/${encodeURIComponent(id)}/shares`;
      return shared
        ? request<unknown>(path, { method: "POST", body: { userId }, timeout: true })
        : request<unknown>(`${path}/${encodeURIComponent(userId)}`, { method: "DELETE", timeout: true });
    },
    invalidates: [queryKeys.aiConversationShares.all],
  });
}
