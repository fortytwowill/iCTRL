import { useEffect, useState } from "react";
import { Save, Sparkles } from "lucide-react";
import { Button, Card, Group, PasswordInput, Stack, Switch, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useAIAssistantConfig, useUpdateAIAssistantConfig } from "@/hooks/useAIAssistant";

/** Mirrors sameEndpointOrigin in server/lib/ai-provider.ts. */
function sameOrigin(a: string, b: string): boolean {
  return URL.canParse(a) && URL.canParse(b) && new URL(a).origin === new URL(b).origin;
}

/**
 * The organisation's OpenAI-compatible AI provider. Rendered only on the
 * master-admin route; the server enforces the role and re-checks the endpoint
 * (aiEndpointProblem in server/lib/ai-provider.ts). The API key is never sent
 * back to the browser, so the field is never prefilled and blank keeps it.
 */
export function AIAssistantSettingsCard() {
  const { t } = useTranslation();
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
  const problem = (() => {
    if (endpoint.trim() === "") return null;
    try {
      const { protocol } = new URL(endpoint.trim());
      return protocol === "http:" || protocol === "https:" ? null : t("configuration.ai.endpointRule");
    } catch {
      return t("configuration.ai.endpointRule");
    }
  })();

  // The server refuses to send a saved key to another server than it was entered for.
  const keyProblem =
    hasStoredKey &&
    !problem &&
    endpoint.trim() !== "" &&
    apiKey.trim() === "" &&
    !sameOrigin(endpoint.trim(), config?.endpoint ?? "")
      ? t("configuration.ai.apiKeyNewEndpoint")
      : null;

  const handleSave = () => {
    if (problem || keyProblem || !config) return;
    const payload: { enabled?: boolean; endpoint?: string; model?: string; apiKey?: string } = {};
    if (enabled !== config.enabled) payload.enabled = enabled;
    if (endpoint.trim() !== config.endpoint) payload.endpoint = endpoint.trim();
    if (model.trim() !== config.model) payload.model = model.trim();
    if (apiKey.trim()) payload.apiKey = apiKey.trim();

    if (Object.keys(payload).length === 0) {
      notifications.show({ message: t("misc.nothingToSave"), color: "gray" });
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
          <Text fw={600}>{t("configuration.ai.title")}</Text>
        </Group>
        <Text size="sm" c="dimmed" mt={4}>
          {t("configuration.ai.description")}
        </Text>
      </Card.Section>

      <Stack p="md" gap="md">
        <Switch
          label={t("configuration.ai.enable")}
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.currentTarget.checked);
            setTouched(true);
          }}
          disabled={isLoading}
        />

        <TextInput
          label={t("configuration.ai.endpoint")}
          description={t("configuration.ai.endpointDescription")}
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
          label={t("configuration.ai.model")}
          placeholder="gpt-4o-mini"
          value={model}
          onChange={(e) => {
            setModel(e.currentTarget.value);
            setTouched(true);
          }}
          disabled={isLoading}
        />

        <PasswordInput
          label={t("configuration.ai.apiKey")}
          description={`${hasStoredKey ? t("configuration.ai.apiKeySaved") : t("configuration.ai.apiKeyCreate")} ${t("configuration.ai.apiKeyLocalNote")}`}
          placeholder={hasStoredKey ? "••••••••••••••••" : undefined}
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.currentTarget.value);
            setTouched(true);
          }}
          error={keyProblem}
          disabled={isLoading}
          autoComplete="off"
        />

        <Group justify="flex-end">
          <Button
            onClick={handleSave}
            loading={updateConfig.isPending}
            disabled={problem !== null || keyProblem !== null}
            leftSection={<Save size={16} />}
          >
            {t("misc.save")}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
