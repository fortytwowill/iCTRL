import { useEffect, useState } from "react";
import { Card, Flex, Skeleton, Stack, Text, Title } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { LoadError } from "@/components/common/LoadError";
import { ConversationList } from "@/components/assistant/ConversationList";
import { ConversationView } from "@/components/assistant/ConversationView";
import { useSettings } from "@/hooks/useOrgSettings";
import { useAIUsage } from "@/hooks/useAIConversations";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage } from "@/lib/api";

export default function Assistant() {
  const { t, i18n } = useTranslation();
  const { currentOrgUser } = useAuth();
  const canSeeUsage = currentOrgUser?.role === "master_admin";
  const usage = useAIUsage(canSeeUsage);
  const location = useLocation();
  const navigate = useNavigate();
  const settings = useSettings();
  const enabled = settings.data?.ai_assistant_enabled === true;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<{ text: string } | null>(null);
  const [handoffKey, setHandoffKey] = useState<string | null>(null);

  // A question from the launcher fills the composer and leaves the history entry; it is never sent here.
  const routeDraft = (location.state as { draft?: unknown } | null)?.draft;
  const routeText = typeof routeDraft === "string" && routeDraft.trim() ? routeDraft : null;
  if (routeText !== null && location.key !== handoffKey) {
    setHandoffKey(location.key);
    setHandoff({ text: routeText });
  }
  useEffect(() => {
    if (routeText !== null) navigate(location.pathname, { replace: true, state: null });
  }, [routeText, location.pathname, navigate]);

  return (
    <Stack gap="lg">
      <Stack gap={4}>
        <Title order={2}>{t("misc.assistantTitle")}</Title>
        <Text c="dimmed" size="sm">
          {t("misc.assistantIntro")}
        </Text>
        <Text c="dimmed" size="xs">
          {t("misc.assistantPrivacyNote")}
        </Text>
        <Text c="dimmed" size="xs">
          {t("misc.assistantHelp")}
        </Text>
      </Stack>

      {canSeeUsage && (
        <Card withBorder padding="sm">
          {usage.isPending ? (
            <Skeleton h={18} />
          ) : usage.isError ? (
            <LoadError message={errorMessage(usage.error)} onRetry={() => usage.refetch()} />
          ) : usage.data ? (
            <Text size="sm">
              {t("misc.assistantUsage", {
                used: new Intl.NumberFormat(i18n.language).format(usage.data.usedTokens),
                cap: new Intl.NumberFormat(i18n.language).format(usage.data.cap),
              })}
            </Text>
          ) : null}
        </Card>
      )}

      {settings.isPending ? (
        <Skeleton h={320} />
      ) : settings.isError ? (
        <LoadError message={errorMessage(settings.error)} onRetry={() => settings.refetch()} />
      ) : !enabled ? (
        <Card withBorder padding="lg">
          <Text size="sm">{t("misc.assistantDisabled")}</Text>
        </Card>
      ) : (
        <Flex direction={{ base: "column", md: "row" }} gap="lg" align="flex-start">
          <ConversationList selectedId={selectedId} onSelect={setSelectedId} onNew={() => setSelectedId(null)} />
          <ConversationView
            conversationId={selectedId}
            handoff={handoff}
            onCreated={setSelectedId}
            onDeleted={() => setSelectedId(null)}
          />
        </Flex>
      )}
    </Stack>
  );
}
