import { useRef, useState } from "react";
import { Button, Modal, TextInput, Stack, Text, ScrollArea, Box } from "@mantine/core";
import { Bot, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAIAssistant } from "@/hooks/useAIAssistant";
import { streamAIAnswer, type AIChatMessage } from "@/lib/aiAssistant";

/** The server accepts at most 20 messages per question. */
const HISTORY_LIMIT = 20;

type Message = { role: "user" | "assistant"; text: string };

export function AIAssistant() {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const { enabled } = useAIAssistant();

  const handleSend = async () => {
    if (!input.trim()) return;

    const userMsg = input;
    setInput("");
    // Completed turns plus the new question; the empty assistant row below is
    // not sent.
    const history: AIChatMessage[] = [...messages, { role: "user" as const, text: userMsg }]
      .map((m) => ({ role: m.role, content: m.text }))
      .slice(-HISTORY_LIMIT);
    // The assistant row exists from the start and grows token by token, so the
    // answer appears as it is generated rather than after the full payload.
    setMessages((prev) => [...prev, { role: "user", text: userMsg }, { role: "assistant", text: "" }]);
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await streamAIAnswer(
        history,
        (delta) => {
          setMessages((prev) => {
            const next = [...prev];
            const last = next.length - 1;
            next[last] = { ...next[last], text: next[last].text + delta };
            return next;
          });
        },
        controller.signal,
      );
      if (result.ok === false && !controller.signal.aborted) {
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: "assistant", text: result.error };
          return next;
        });
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  // Closing the modal abandons the stream instead of letting tokens pile onto
  // a conversation nobody is reading.
  const handleClose = () => {
    abortRef.current?.abort();
    setOpened(false);
  };

  // Nothing at all when the feature is off: a launcher that opens a panel
  // nobody can use would be misleading.
  if (!enabled) return null;

  return (
    <>
      <Button leftSection={<Bot size={16} />} onClick={() => setOpened(true)} variant="light">
        {t("misc.aiAssistant")}
      </Button>

      <Modal opened={opened} onClose={handleClose} title={t("misc.aiAssistant")} size="lg">
        <Stack h={400}>
          <ScrollArea flex={1} p="md" bg="var(--mantine-color-body)">
            <Stack gap="md">
              {messages.map((m, i) => (
                <Box
                  key={i}
                  p="xs"
                  bg={
                    m.role === "user"
                      ? "var(--mantine-primary-color-light)"
                      : "var(--mantine-color-default-hover)"
                  }
                  style={{ borderRadius: "var(--mantine-radius-md)" }}
                >
                  <Text size="sm" fw={m.role === "user" ? 600 : 400}>
                    {m.role === "user" ? t("misc.you") : t("misc.ai")}: {m.text}
                  </Text>
                </Box>
              ))}
              {loading && (
                <Text size="sm" c="dimmed">
                  {t("misc.thinking")}
                </Text>
              )}
            </Stack>
          </ScrollArea>

          <TextInput
            placeholder={t("misc.askAboutInventory")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rightSection={
              <Button size="xs" onClick={handleSend} disabled={!input.trim() || loading}>
                <Send size={14} />
              </Button>
            }
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
          />
        </Stack>
      </Modal>
    </>
  );
}
