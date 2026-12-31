import { useEffect, useState } from "react";
import { Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useSettings } from "@/hooks/useOrgSettings";
import { AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";

/**
 * Ctrl/Cmd+K from anywhere in the app. The typed question travels in the router state to the
 * assistant page, where it fills the composer. It is never sent from here.
 */
export function AssistantLauncher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data } = useSettings();
  const enabled = data?.ai_assistant_enabled === true;
  const [opened, setOpened] = useState(false);
  const [question, setQuestion] = useState("");

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpened(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);

  const close = () => {
    setOpened(false);
    setQuestion("");
  };

  const openAssistant = () => {
    const text = question.trim();
    if (!text) return;
    setOpened(false);
    setQuestion("");
    navigate("/assistant", { state: { draft: text } });
  };

  return (
    <Modal opened={opened} onClose={close} title={t("misc.assistantLauncherTitle")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          openAssistant();
        }}
      >
        <Stack gap="md">
          <TextInput
            autoFocus
            aria-label={t("misc.assistantLauncherTitle")}
            placeholder={t("misc.assistantLauncherPlaceholder")}
            value={question}
            onChange={(e) => setQuestion(e.currentTarget.value)}
            maxLength={AI_CHAT_MAX_MESSAGE_CHARS}
          />
          <Text size="sm" c="dimmed">
            {t("misc.assistantLauncherHint")}
          </Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!question.trim()}>
              {t("misc.assistantNav")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
