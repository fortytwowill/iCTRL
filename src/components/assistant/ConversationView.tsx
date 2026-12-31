import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Box, Button, Group, Skeleton, Stack, Text, Textarea } from "@mantine/core";
import { RotateCcw, Send, Share2, Square, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/AuthContext";
import { EmptyState } from "@/components/common/EmptyState";
import { useConfirmDialog } from "@/components/common/ConfirmDialog";
import { LoadError } from "@/components/common/LoadError";
import { AiMessageContent } from "@/components/assistant/AiMessageParts";
import { ShareDialog } from "@/components/assistant/ShareDialog";
import { useConversation, useCreateConversation, useDeleteConversation } from "@/hooks/useAIConversations";
import { errorMessage } from "@/lib/api";
import { sendConversationMessage, type ConversationMessage } from "@/lib/aiConversations";
import { queryKeys } from "@/lib/queryKeys";
import { AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";
import type { AiCard, AiDraft, AiToolName } from "@shared/ai";

/** A question waiting for its answer. The server saves both turns only after the answer arrives. */
interface Pending {
  conversationId: string;
  question: string;
}

/** A failed question. Nothing was saved, so retry sends the same text again. */
interface Failure extends Pending {
  message: string;
}

interface Streaming {
  content: string;
  cards: AiCard[];
  cardTotal: number;
  drafts: AiDraft[];
  tool: AiToolName | null;
}

const SUGGESTION_KEYS = [
  "misc.assistantSuggestLowStock",
  "misc.assistantSuggestOutOfStock",
  "misc.assistantSuggestOutstanding",
  "misc.assistantSuggestRecent",
] as const;

function cardKey(card: AiCard): string {
  return `${card.kind}-${card.id}`;
}

export function ConversationView({
  conversationId,
  handoff,
  onCreated,
  onDeleted,
}: {
  /** Null: the composer for a conversation that does not exist yet. */
  conversationId: string | null;
  /** A question handed over from the launcher. It goes into the composer; it is never sent by itself. */
  handoff: { text: string } | null;
  onCreated: (id: string) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(handoff?.text ?? "");
  // Handoffs already applied; a new one (a launcher question while mounted) is applied once.
  const [seenHandoff, setSeenHandoff] = useState<typeof handoff>(handoff);
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [streaming, setStreaming] = useState<Streaming | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const active = useRef<AbortController | null>(null);
  const detail = useConversation(conversationId);
  const createConversation = useCreateConversation();
  const deleteConversation = useDeleteConversation();
  const { ask, dialog } = useConfirmDialog();

  if (handoff !== seenHandoff) {
    setSeenHandoff(handoff);
    if (handoff) setDraft(handoff.text);
  }

  // Leaving the screen stops a pending answer: nothing is left running into an unmounted view.
  useEffect(() => () => active.current?.abort(), []);

  const data = detail.data;
  const isOwner = conversationId === null || (data !== undefined && data.ownerUserId === user?.id);
  const shownPending = pending?.conversationId === conversationId ? pending : null;
  const shownFailure = failure?.conversationId === conversationId ? failure : null;

  const run = async (question: string) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setSending(true);
    setFailure(null);
    let targetId = conversationId;
    try {
      if (targetId === null) {
        try {
          targetId = (await createConversation.mutateAsync()).id;
        } catch {
          // The mutation already showed the reason.
          return;
        }
        onCreated(targetId);
      }
      setPending({ conversationId: targetId, question });
      setStreaming({ content: "", cards: [], cardTotal: 0, drafts: [], tool: null });
      const result = await sendConversationMessage(targetId, question, controller.signal, (event) => {
        if (controller.signal.aborted) return;
        if (event.type === "delta") {
          setStreaming((prev) => (prev ? { ...prev, content: prev.content + event.text } : prev));
        } else if (event.type === "tool") {
          setStreaming((prev) => (prev ? { ...prev, tool: event.name } : prev));
        } else if (event.type === "cards") {
          setStreaming((prev) => {
            if (!prev) return prev;
            const seen = new Set(prev.cards.map(cardKey));
            const added = event.items.filter((card) => !seen.has(cardKey(card)));
            return {
              ...prev,
              cards: [...prev.cards, ...added].slice(0, 20),
              cardTotal: event.total,
            };
          });
        } else if (event.type === "draft") {
          setStreaming((prev) => (prev ? { ...prev, drafts: [...prev.drafts, event.draft] } : prev));
        }
      });
      // Stop already cleared the screen.
      if (controller.signal.aborted) return;
      if (result.ok === false) {
        setPending(null);
        setStreaming(null);
        setFailure({ conversationId: targetId, question, message: result.error });
        return;
      }
      const refreshed = Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.aiConversation.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.aiConversations.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.aiUsage.all }),
      ]);
      setPending(null);
      setStreaming(null);
      await refreshed;
    } catch (error) {
      if (controller.signal.aborted || targetId === null) return;
      setPending(null);
      setStreaming(null);
      setFailure({ conversationId: targetId, question, message: errorMessage(error) });
    } finally {
      if (active.current === controller) {
        active.current = null;
        setSending(false);
      }
    }
  };

  const stop = () => {
    active.current?.abort();
    active.current = null;
    setPending(null);
    setStreaming(null);
    setSending(false);
    void queryClient.invalidateQueries({ queryKey: queryKeys.aiConversation.all });
  };

  const send = () => {
    const text = draft.trim();
    if (!text || sending) return;
    setDraft("");
    void run(text);
  };

  const askDelete = () => {
    if (!conversationId) return;
    ask({
      title: t("misc.assistantDeleteTitle"),
      message: t("misc.assistantDeleteMessage"),
      confirmLabel: t("misc.assistantDelete"),
      cancelLabel: t("common.cancel"),
      onConfirm: () => deleteConversation.mutate(conversationId, { onSuccess: onDeleted }),
    });
  };

  if (conversationId !== null && detail.isError) {
    return <LoadError message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />;
  }
  if (conversationId !== null && detail.isPending) return <Skeleton h={320} />;

  const title = data?.title.trim() || t("misc.assistantUntitled");
  const streamingHasParts = Boolean(
    streaming && (streaming.content || streaming.cards.length > 0 || streaming.drafts.length > 0),
  );
  const toolStatus = streaming?.tool
    ? streaming.tool.startsWith("draft_")
      ? t("misc.aiToolDrafting")
      : t("misc.aiToolLooking")
    : t("misc.thinking");
  const showSuggestions =
    conversationId === null && draft.trim() === "" && !shownPending && !shownFailure && !sending;

  return (
    <Stack gap="md" flex={1} miw={0} w="100%">
      {conversationId !== null && data && (
        <Group justify="space-between" align="flex-start" gap="sm">
          <Text fw={600} truncate="end" miw={0}>
            {title}
          </Text>
          {isOwner && (
            <Group gap="xs" wrap="nowrap">
              <Button variant="default" size="xs" leftSection={<Share2 size={14} />} onClick={() => setShareOpen(true)}>
                {t("misc.assistantShare")}
              </Button>
              <Button color="red" variant="light" size="xs" leftSection={<Trash2 size={14} />} onClick={askDelete}>
                {t("misc.assistantDelete")}
              </Button>
            </Group>
          )}
        </Group>
      )}

      <Stack gap="sm">
        {conversationId === null || (data?.messages.length ?? 0) > 0 || shownPending ? null : (
          <EmptyState message={t("misc.assistantEmptyTranscript")} />
        )}
        {showSuggestions && (
          <Group gap="xs" wrap="wrap">
            {SUGGESTION_KEYS.map((key) => {
              const label = t(key);
              return (
                <Button
                  key={key}
                  variant="default"
                  size="xs"
                  onClick={() => void run(label)}
                  disabled={sending}
                >
                  {label}
                </Button>
              );
            })}
          </Group>
        )}
        {data?.messages.map((message) => (
          <Bubble
            key={message.id}
            role={message.role}
            content={message.content}
            cards={message.data?.cards}
            total={message.data?.cardTotal}
            drafts={message.data?.drafts}
          />
        ))}
        {shownPending && (
          <>
            <Bubble role="user" content={shownPending.question} />
            <Box
              p="sm"
              mr="xl"
              bg="var(--mantine-color-default-hover)"
              style={{ borderRadius: "var(--mantine-radius-md)" }}
            >
              <Text size="xs" fw={600} c="dimmed">
                {t("misc.ai")}
              </Text>
              {streamingHasParts ? (
                <AiMessageContent
                  content={streaming?.content ?? ""}
                  cards={streaming?.cards}
                  total={streaming?.cardTotal}
                  drafts={streaming?.drafts}
                />
              ) : (
                <Text size="sm" c="dimmed">
                  {toolStatus}
                </Text>
              )}
            </Box>
          </>
        )}
        {shownFailure && (
          <Group gap="sm" role="alert" align="center">
            <Text size="sm" c="red" style={{ flex: 1 }}>
              {shownFailure.message}
            </Text>
            <Button
              variant="default"
              size="xs"
              leftSection={<RotateCcw size={14} />}
              onClick={() => void run(shownFailure.question)}
            >
              {t("misc.assistantRetry")}
            </Button>
          </Group>
        )}
      </Stack>

      {!isOwner ? (
        <Text size="sm" c="dimmed">
          {t("misc.assistantReadOnly")}
        </Text>
      ) : (
        <Group align="flex-end" gap="sm" wrap="nowrap">
          <Textarea
            aria-label={t("misc.askAboutInventory")}
            placeholder={t("misc.askAboutInventory")}
            value={draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            maxLength={AI_CHAT_MAX_MESSAGE_CHARS}
            autosize
            minRows={1}
            maxRows={6}
            style={{ flex: 1 }}
          />
          {sending ? (
            <Button variant="default" leftSection={<Square size={14} />} onClick={stop}>
              {t("misc.assistantStop")}
            </Button>
          ) : (
            <Button leftSection={<Send size={14} />} onClick={send} disabled={!draft.trim()}>
              {t("misc.send")}
            </Button>
          )}
        </Group>
      )}

      {dialog}
      {conversationId !== null && isOwner && data && (
        <ShareDialog
          conversationId={conversationId}
          currentUserId={user?.id ?? ""}
          opened={shareOpen}
          onClose={() => setShareOpen(false)}
        />
      )}
    </Stack>
  );
}

function Bubble({
  role,
  content,
  cards,
  total,
  drafts,
}: {
  role: ConversationMessage["role"];
  content: string;
  cards?: AiCard[];
  total?: number;
  drafts?: AiDraft[];
}) {
  const { t } = useTranslation();
  const isUser = role === "user";
  return (
    <Box
      p="sm"
      ml={isUser ? "xl" : undefined}
      mr={isUser ? undefined : "xl"}
      bg={isUser ? "var(--mantine-primary-color-light)" : "var(--mantine-color-default-hover)"}
      style={{ borderRadius: "var(--mantine-radius-md)" }}
    >
      <Text size="xs" fw={600} c="dimmed">
        {isUser ? t("misc.you") : t("misc.ai")}
      </Text>
      {isUser ? (
        <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {content}
        </Text>
      ) : (
        <AiMessageContent content={content} cards={cards} total={total} drafts={drafts} />
      )}
    </Box>
  );
}
