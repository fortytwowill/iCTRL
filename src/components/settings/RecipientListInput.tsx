import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, X } from "lucide-react";
import { ActionIcon, Button, Group, Stack, Text, TextInput } from "@mantine/core";
import surfaces from "@/components/ui/surfaces.module.css";

/** Mirrors MAX_ALERT_RECIPIENTS in server/lib/recipients.ts. */
export const MAX_ALERT_RECIPIENTS = 20;

interface RecipientListInputProps {
  label: string;
  description?: string;
  placeholder?: string;
  values: string[];
  onChange: (values: string[]) => void;
  /** Returns the reason an entry is unacceptable, or null when it is fine. */
  validate: (entry: string) => string | null;
  /** True while something is typed but not yet added, so the parent can hold Save. */
  onPendingChange?: (pending: boolean) => void;
  /** A problem with the list as a whole (for example, empty while a channel is on). */
  error?: string | null;
  disabled?: boolean;
}

/**
 * An editable list of recipients: type one, press Add (or Enter), remove with
 * the X. Nothing is saved here; the parent's Save sends the whole list.
 */
export function RecipientListInput({
  label,
  description,
  placeholder,
  values,
  onChange,
  validate,
  onPendingChange,
  error,
  disabled,
}: RecipientListInputProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);

  const updateDraft = (value: string) => {
    setDraft(value);
    setDraftError(null);
    onPendingChange?.(value.trim() !== "");
  };

  const add = () => {
    const entry = draft.trim();
    if (!entry) return;
    const problem =
      validate(entry) ??
      (values.some((v) => v.toLowerCase() === entry.toLowerCase())
        ? t("configuration.recipients.alreadyAdded")
        : null) ??
      (values.length >= MAX_ALERT_RECIPIENTS
        ? t("configuration.recipients.atMostRecipients", { max: MAX_ALERT_RECIPIENTS })
        : null);
    if (problem) {
      setDraftError(problem);
      return;
    }
    onChange([...values, entry]);
    updateDraft("");
  };

  const remove = (entry: string) => onChange(values.filter((v) => v !== entry));

  return (
    <Stack gap={6}>
      <TextInput
        label={label}
        description={description}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => updateDraft(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
        error={draftError}
        disabled={disabled}
        rightSectionWidth={110}
        rightSection={
          <Button
            size="compact-sm"
            variant="light"
            onClick={add}
            disabled={disabled || draft.trim() === ""}
            leftSection={<Plus size={14} />}
          >
            {t("configuration.recipients.add")}
          </Button>
        }
      />
      {draft.trim() !== "" && !draftError && (
        <Text size="xs" c="dimmed">
          {t("configuration.recipients.pressAddHint")}
        </Text>
      )}

      {values.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t("configuration.recipients.noneAdded")}
        </Text>
      ) : (
        <Stack gap={4} role="list">
          {values.map((entry) => (
            <Group key={entry} justify="space-between" wrap="nowrap" role="listitem">
              <Text size="sm">{entry}</Text>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label={t("configuration.recipients.removeEntry", { entry })}
                onClick={() => remove(entry)}
                className={surfaces.touchTarget}
                disabled={disabled}
              >
                <X size={14} />
              </ActionIcon>
            </Group>
          ))}
        </Stack>
      )}
      {error && (
        <Text size="sm" c="red">
          {error}
        </Text>
      )}
    </Stack>
  );
}
