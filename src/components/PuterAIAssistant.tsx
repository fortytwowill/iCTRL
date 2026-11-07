import { useRef, useState } from "react";
import { Button, Modal, TextInput, Stack, Text, ScrollArea, Box } from "@mantine/core";
import { IconRobot, IconSend } from "@tabler/icons-react";
import { useAIAssistant } from "@/hooks/useAIAssistant";
import { streamPuterAI } from "@/lib/puterAI";

export function PuterAIAssistant() {
  const [opened, setOpened] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "ai"; text: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Both gates, and the hook is also what fetches the script now that
  // index.html no longer loads it for every deployment.
  const { enabled } = useAIAssistant();

  const handleSend = async () => {
    if (!input.trim()) return;

    const userMsg = input;
    setInput("");
    // The assistant row exists from the start and grows token by token, so the
    // answer appears as it is generated rather than after the full payload.
    setMessages((prev) => [...prev, { role: "user", text: userMsg }, { role: "ai", text: "" }]);
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await streamPuterAI(
        userMsg,
        undefined,
        (token) => {
          setMessages((prev) => {
            const next = [...prev];
            const last = next.length - 1;
            next[last] = { ...next[last], text: next[last].text + token };
            return next;
          });
        },
        controller.signal,
      );
      if (!result.success && !controller.signal.aborted) {
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: "ai", text: result.message };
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
  // nobody can use is the misinformation this whole change removes.
  if (!enabled) return null;

  return (
    <>
      <Button
        leftSection={<IconRobot size={16} />}
        onClick={() => setOpened(true)}
        variant="light"
      >
        AI Assistant
      </Button>

      <Modal opened={opened} onClose={handleClose} title="iCTRL AI Assistant" size="lg">
        <Stack h={400}>
          <ScrollArea flex={1} p="md" bg="var(--mantine-color-body)">
            <Stack gap="md">
              {messages.map((m, i) => (
                <Box key={i} p="xs" bg={m.role === "user" ? "blue.0" : "gray.0"} style={{ borderRadius: 8 }}>
                  <Text size="sm" fw={m.role === "user" ? 600 : 400}>
                    {m.role === "user" ? "You" : "AI"}: {m.text}
                  </Text>
                </Box>
              ))}
              {loading && (
                <Text size="sm" c="dimmed">Thinking…</Text>
              )}
            </Stack>
          </ScrollArea>
          
          <TextInput
            placeholder="Ask about your inventory..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rightSection={
              <Button size="xs" onClick={handleSend} disabled={!input.trim() || loading}>
                <IconSend size={14} />
              </Button>
            }
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
          />
        </Stack>
      </Modal>
    </>
  );
}