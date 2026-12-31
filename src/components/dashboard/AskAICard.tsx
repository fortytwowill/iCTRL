import { useState } from "react";
import { Card, Textarea, Button, Stack, Text } from "@mantine/core";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AiMessageContent } from "@/components/assistant/AiMessageParts";
import { useAIAssistant, useAIConversation } from "@/hooks/useAIAssistant";
import { AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";

export function AskAICard() {
  const { t } = useTranslation();
  const { enabled } = useAIAssistant();
  const { messages, isAnswering, ask } = useAIConversation();
  const [prompt, setPrompt] = useState("");
  const answer = messages[messages.length - 1];

  if (!enabled) return null;

  const hasAnswer = Boolean(answer && (answer.content || answer.cards?.length || answer.drafts?.length));
  const waiting =
    isAnswering && !hasAnswer;
  const status = answer?.tool
    ? answer.tool.startsWith("draft_")
      ? t("misc.aiToolDrafting")
      : t("misc.aiToolLooking")
    : t("misc.thinking");

  return (
    <Card withBorder p="md" radius="md">
      <Stack gap="md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(prompt, { fresh: true });
          }}
        >
          <Stack gap="xs">
            <Textarea
              aria-label={t("misc.askAIPlaceholder")}
              placeholder={t("misc.askAIPlaceholder")}
              value={prompt}
              onChange={(e) => setPrompt(e.currentTarget.value)}
              disabled={isAnswering}
              maxLength={AI_CHAT_MAX_MESSAGE_CHARS}
              minRows={2}
            />
            <Button
              type="submit"
              loading={isAnswering}
              fullWidth
              rightSection={!isAnswering && <Sparkles size={14} />}
            >
              {t("misc.askAI")}
            </Button>
          </Stack>
        </form>

        {waiting && (
          <Text size="sm" c="dimmed">
            {status}
          </Text>
        )}
        {hasAnswer && answer && (
          <AiMessageContent
            content={answer.content}
            cards={answer.cards}
            total={answer.cardTotal}
            drafts={answer.drafts}
            failed={answer.failed}
          />
        )}
      </Stack>
    </Card>
  );
}
