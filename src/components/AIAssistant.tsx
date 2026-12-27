import { useState } from "react";
import { Button, Modal, TextInput, Stack, Text, ScrollArea, Box } from "@mantine/core";
import { Bot, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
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
                .filter((message) => message.content)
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
                    <Text
                      size="sm"
                      fw={message.role === "user" ? 600 : 400}
                      c={message.failed ? "red" : undefined}
                      role={message.failed ? "alert" : undefined}
                    >
                      {message.role === "user" ? t("misc.you") : t("misc.ai")}: {message.content}
                    </Text>
                  </Box>
                ))}
              {isAnswering && (
                <Text size="sm" c="dimmed">
                  {t("misc.thinking")}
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
