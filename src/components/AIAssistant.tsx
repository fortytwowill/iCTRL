import { useState } from "react";
import { Button, Modal, TextInput, Stack, Text, ScrollArea, Box } from "@mantine/core";
import { Bot, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AiMessageContent } from "@/components/assistant/AiMessageParts";
import { useAIAssistant, useAIConversation } from "@/hooks/useAIAssistant";
import { AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";

export function AIAssistant() {
  const { t } = useTranslation();
  const { enabled } = useAIAssistant();
  const { messages, isAnswering, ask, stop } = useAIConversation();
  const [opened, setOpened] = useState(false);
  const [input, setInput] = useState("");

  const send = () => {
    if (!input.trim() || isAnswering) return;
    setInput("");
    void ask(input);
  };

  if (!enabled) return null;

  const last = messages[messages.length - 1];
  const waiting =
    isAnswering &&
    last?.role === "assistant" &&
    !last.content &&
    !last.cards?.length &&
    !last.drafts?.length;
  const status = last?.tool
    ? last.tool.startsWith("draft_")
      ? t("misc.aiToolDrafting")
      : t("misc.aiToolLooking")
    : t("misc.thinking");

  return (
    <>
      <Button leftSection={<Bot size={16} />} onClick={() => setOpened(true)} variant="light">
        {t("misc.aiAssistant")}
      </Button>

      <Modal
        opened={opened}
        onClose={() => {
          stop();
          setOpened(false);
        }}
        title={t("misc.aiAssistant")}
        size="lg"
      >
        <Stack h={400}>
          <ScrollArea flex={1} p="md" bg="var(--mantine-color-body)">
            <Stack gap="md">
              {messages
                .filter(
                  (message) => message.content || message.cards?.length || message.drafts?.length,
                )
                .map((message, i) => (
                  <Box
                    key={i}
                    p="xs"
                    bg={
                      message.role === "user"
                        ? "var(--mantine-primary-color-light)"
                        : "var(--mantine-color-default-hover)"
                    }
                    style={{ borderRadius: "var(--mantine-radius-md)" }}
                  >
                    <Text size="xs" fw={600} c="dimmed">
                      {message.role === "user" ? t("misc.you") : t("misc.ai")}
                    </Text>
                    {message.role === "user" ? (
                      <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                        {message.content}
                      </Text>
                    ) : (
                      <AiMessageContent
                        content={message.content}
                        cards={message.cards}
                        total={message.cardTotal}
                        drafts={message.drafts}
                        failed={message.failed}
                      />
                    )}
                  </Box>
                ))}
              {waiting && (
                <Text size="sm" c="dimmed">
                  {status}
                </Text>
              )}
            </Stack>
          </ScrollArea>

          <TextInput
            aria-label={t("misc.askAboutInventory")}
            placeholder={t("misc.askAboutInventory")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={AI_CHAT_MAX_MESSAGE_CHARS}
            rightSection={
              <Button
                size="xs"
                onClick={send}
                disabled={!input.trim() || isAnswering}
                aria-label={t("misc.send")}
              >
                <Send size={14} />
              </Button>
            }
            onKeyDown={(e) => e.key === "Enter" && send()}
          />
        </Stack>
      </Modal>
    </>
  );
}
