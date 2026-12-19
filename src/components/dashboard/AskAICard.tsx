import { useRef, useState } from "react";
import { Card, Textarea, Button, Stack, Text } from "@mantine/core";
import { Sparkles } from "lucide-react";
import { streamAIAnswer } from "@/lib/aiAssistant";
import { useAIAssistant } from "@/hooks/useAIAssistant";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";

export function AskAICard() {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const { enabled } = useAIAssistant();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setLoading(true);
    setResponse(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await streamAIAnswer(
        [{ role: "user", content: prompt }],
        // Render each delta as it lands: the answer grows in place instead of
        // appearing once the full completion has been buffered.
        (delta) => setResponse((prev) => (prev ?? "") + delta),
        controller.signal,
      );
      if (result.ok === false) {
        notifications.show({ title: t("misc.error"), message: result.error, color: "red" });
        setResponse(null);
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  // Switched off is not a fault, so it renders nothing at all rather than an
  // alert telling people about a feature their organisation has not set up.
  if (!enabled) return null;

  return (
    <Card withBorder p="md" radius="md">
      <Stack gap="md">
        <form onSubmit={handleSubmit}>
          <Stack gap="xs">
            <Textarea
              placeholder={t("misc.askAIPlaceholder")}
              value={prompt}
              onChange={(e) => setPrompt(e.currentTarget.value)}
              disabled={loading}
              minRows={2}
            />
            <Button
              type="submit"
              loading={loading}
              fullWidth
              rightSection={!loading && <Sparkles size={14} />}
            >
              {t("misc.askAI")}
            </Button>
          </Stack>
        </form>

        {response && (
          <Text size="sm" mt="md">
            {response}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
