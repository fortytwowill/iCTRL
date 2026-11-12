import { useEffect, useState } from "react";
import { Save, Sparkles } from "lucide-react";
import { Button, Card, Group, PasswordInput, Stack, Switch, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useAIAssistantConfig, useUpdateAIAssistantConfig } from "@/hooks/useAIAssistant";

/**
 * The organisation's OpenAI-compatible AI provider. Rendered only on the
 * master-admin route; the server enforces the role and re-checks the endpoint
 * (aiEndpointProblem in server/lib/ai-provider.ts). The API key is never sent
 * back to the browser, so the field is never prefilled and blank keeps it.
 */
const ENDPOINT_RULE = "Endpoint must be an http(s) URL such as https://api.openai.com/v1";

function endpointProblem(value: string): string | null {
  if (value.trim() === "") return null;
  try {
    const { protocol } = new URL(value.trim());
    return protocol === "http:" || protocol === "https:" ? null : ENDPOINT_RULE;
  } catch {
    return ENDPOINT_RULE;
  }
}

export function AIAssistantSettingsCard() {
  const { data: config, isLoading } = useAIAssistantConfig();
  const updateConfig = useUpdateAIAssistantConfig();

  const [enabled, setEnabled] = useState(false);
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!config || touched) return;
    setEnabled(config.enabled);
    setEndpoint(config.endpoint);
    setModel(config.model);
    // The key is never sent back; blank keeps the stored one.
    setApiKey("");
  }, [config, touched]);

  const hasStoredKey = Boolean(config?.hasApiKey);
  const problem = endpointProblem(endpoint);

  const handleSave = () => {
    if (problem || !config) return;
    const payload: { enabled?: boolean; endpoint?: string; model?: string; apiKey?: string } = {};
    if (enabled !== config.enabled) payload.enabled = enabled;
    if (endpoint.trim() !== config.endpoint) payload.endpoint = endpoint.trim();
    if (model.trim() !== config.model) payload.model = model.trim();
    if (apiKey.trim()) payload.apiKey = apiKey.trim();

    if (Object.keys(payload).length === 0) {
      notifications.show({ message: "Nothing to save.", color: "gray" });
      return;
    }

    updateConfig.mutate(payload, {
      onSuccess: () => {
        setApiKey("");
        setTouched(false);
      },
    });
  };

  return (
    <Card withBorder>
      <Card.Section withBorder p="md">
        <Group gap="xs">
          <Sparkles size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={600}>AI assistant</Text>
        </Group>
        <Text size="sm" c="dimmed" mt={4}>
          Reads inventory data only; it cannot change anything.
        </Text>
      </Card.Section>

      <Stack p="md" gap="md">
        <Switch
          label="Enable AI assistant"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.currentTarget.checked);
            setTouched(true);
          }}
          disabled={isLoading}
        />

        <TextInput
          label="Endpoint"
          description="Any OpenAI-compatible API: OpenAI, OpenRouter, Groq, Anthropic or Gemini compatibility endpoints, or a local server such as Ollama (http://localhost:11434/v1)."
          placeholder="https://api.openai.com/v1"
          value={endpoint}
          onChange={(e) => {
            setEndpoint(e.currentTarget.value);
            setTouched(true);
          }}
          error={problem}
          disabled={isLoading}
        />

        <TextInput
          label="Model"
          placeholder="gpt-4o-mini"
          value={model}
          onChange={(e) => {
            setModel(e.currentTarget.value);
            setTouched(true);
          }}
          disabled={isLoading}
        />

        <PasswordInput
          label="API key"
          description={
            (hasStoredKey
              ? "A key is saved. Leave blank to keep it, or paste a new one to replace it."
              : "Create one with your provider, then paste it here.") +
            " Local servers that ignore keys accept any value."
          }
          placeholder={hasStoredKey ? "••••••••••••••••" : undefined}
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.currentTarget.value);
            setTouched(true);
          }}
          disabled={isLoading}
          autoComplete="off"
        />

        <Group justify="flex-end">
          <Button
            onClick={handleSave}
            loading={updateConfig.isPending}
            disabled={problem !== null}
            leftSection={<Save size={16} />}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
