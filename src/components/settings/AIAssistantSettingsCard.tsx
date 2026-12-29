import { PasswordInput, Switch, TextInput } from "@mantine/core";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SaveRow, SettingsCard } from "@/components/settings/SettingsCard";
import { useSettingsDraft } from "@/components/settings/useSettingsDraft";
import {
  useAIAssistantConfig,
  useUpdateAIAssistantConfig,
  type AIAssistantConfigView,
} from "@/hooks/useOrgSettings";
import { sameEndpointOrigin } from "@shared/ai-endpoint";

export function AIAssistantSettingsCard() {
  const { t } = useTranslation();
  const query = useAIAssistantConfig();
  return (
    <SettingsCard
      icon={Sparkles}
      title={t("configuration.ai.title")}
      description={t("configuration.ai.description")}
      query={query}
    >
      {(config) => <AIAssistantSettingsForm config={config} />}
    </SettingsCard>
  );
}

function AIAssistantSettingsForm({ config: { hasApiKey, ...stored } }: { config: AIAssistantConfigView }) {
  const { t } = useTranslation();
  const { values, edit, save, saving, saved } = useSettingsDraft(
    { ...stored, apiKey: "" },
    useUpdateAIAssistantConfig(),
  );

  const endpoint = values.endpoint.trim();
  const endpointProblem =
    endpoint === "" || (URL.canParse(endpoint) && /^https?:$/.test(new URL(endpoint).protocol))
      ? null
      : t("configuration.ai.endpointRule");
  // The server refuses to send a saved key to another server than it was entered for.
  const keyProblem =
    hasApiKey &&
    !endpointProblem &&
    endpoint !== "" &&
    values.apiKey.trim() === "" &&
    !sameEndpointOrigin(endpoint, stored.endpoint)
      ? t("configuration.ai.apiKeyNewEndpoint")
      : null;

  return (
    <>
      <Switch
        label={t("configuration.ai.enable")}
        checked={values.enabled}
        onChange={(e) => edit({ enabled: e.currentTarget.checked })}
      />
      <TextInput
        label={t("configuration.ai.endpoint")}
        description={t("configuration.ai.endpointDescription")}
        placeholder="https://api.openai.com/v1"
        value={values.endpoint}
        onChange={(e) => edit({ endpoint: e.currentTarget.value })}
        error={endpointProblem}
      />
      <TextInput
        label={t("configuration.ai.model")}
        placeholder="gpt-4o-mini"
        value={values.model}
        onChange={(e) => edit({ model: e.currentTarget.value })}
      />
      <PasswordInput
        label={t("configuration.ai.apiKey")}
        description={`${hasApiKey ? t("configuration.ai.apiKeySaved") : t("configuration.ai.apiKeyCreate")} ${t("configuration.ai.apiKeyLocalNote")}`}
        placeholder={hasApiKey ? "••••••••••••••••" : undefined}
        value={values.apiKey}
        onChange={(e) => edit({ apiKey: e.currentTarget.value })}
        error={keyProblem}
        autoComplete="off"
      />
      <SaveRow
        onSave={save}
        saving={saving}
        saved={saved}
        disabled={endpointProblem !== null || keyProblem !== null}
      />
    </>
  );
}
