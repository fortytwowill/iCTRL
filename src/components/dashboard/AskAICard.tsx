import { useState } from "react";
import { Card, Textarea, Button, Stack, Text } from "@mantine/core";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAIAssistant, useAIConversation } from "@/hooks/useAIAssistant";
import { AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";

export function AskAICard() {
  const { t } = useTranslation();
  const { enabled } = useAIAssistant();
  const { messages, isAnswering, ask } = useAIConversation();
  const [prompt, setPrompt] = useState("");
  const answer = messages[messages.length - 1];

  if (!enabled) return null;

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

        {answer?.content && (
          <Text
            size="sm"
            mt="md"
            c={answer.failed ? "red" : undefined}
            role={answer.failed ? "alert" : undefined}
          >
            {answer.content}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
