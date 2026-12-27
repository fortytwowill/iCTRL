import { useState } from "react";
import { Save } from "lucide-react";
import { Alert, Button, Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { TransactionLog } from "@/types/inventory";
import { useProjects, useUpdateTransactionLog } from "@/hooks/useInventory";
import { entryTypeLabelKey } from "@/lib/entryTypeLabel";
import { movesProjectAllocation } from "@shared/entry-types";

interface TransactionLogEditDialogProps {
  log: TransactionLog;
  projectLabel: string;
  onClose: () => void;
}

/** `datetime-local` wants the viewer's wall clock, not a UTC instant. */
function toLocalDateTimeInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/**
 * Edits the two fields of a ledger row that may change, its project and its time. Stock is
 * derived from the others, so the server refuses them and they are shown as context.
 */
export function TransactionLogEditDialog({ log, projectLabel, onClose }: TransactionLogEditDialogProps) {
  const { t } = useTranslation();
  const { data: projects } = useProjects();
  const updateTransactionLog = useUpdateTransactionLog();

  const initialCreatedAt = toLocalDateTimeInput(log.created_at);
  const [projectId, setProjectId] = useState(log.project_id ?? "");
  const [createdAtLocal, setCreatedAtLocal] = useState(initialCreatedAt);
  const isProjectEditable = movesProjectAllocation(log.entry_type);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    const createdAt = new Date(createdAtLocal);
    if (Number.isNaN(createdAt.getTime())) return;
    if (isProjectEditable && !projectId) return;

    updateTransactionLog.mutate(
      {
        id: log.id,
        project_id: projectId || null,
        // The input drops the seconds, so an untouched time must not be sent back.
        ...(createdAtLocal === initialCreatedAt ? {} : { created_at: createdAt.toISOString() }),
      },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal opened onClose={onClose} title={t("logs.editTransactionLog")} size="lg">
      <form onSubmit={handleSubmit}>
        <Stack gap="md">
          <Alert color="blue" variant="light">
            {t("logs.editLogNotice")}
          </Alert>

          <Group grow align="flex-start">
            <div>
              <Text size="xs" c="dimmed">
                {t("logs.item")}
              </Text>
              <Text size="sm" fw={500}>
                {log.item_code}
                {log.items?.description ? ` — ${log.items.description}` : ""}
              </Text>
            </div>
            <div>
              <Text size="xs" c="dimmed">
                {t("logs.category")}
              </Text>
              <Text size="sm" fw={500}>
                {log.items?.category || "—"}
              </Text>
            </div>
          </Group>

          <Group grow align="flex-start">
            <div>
              <Text size="xs" c="dimmed">
                {t("logs.quantity")}
              </Text>
              <Text size="sm" fw={500}>
                {log.quantity}
              </Text>
            </div>
            <div>
              <Text size="xs" c="dimmed">
                {t("logs.entryType")}
              </Text>
              <Text size="sm" fw={500}>
                {t(entryTypeLabelKey(log))}
              </Text>
            </div>
          </Group>

          <TextInput
            label={t("logs.createdAt")}
            type="datetime-local"
            value={createdAtLocal}
            onChange={(e) => setCreatedAtLocal(e.target.value)}
            required
          />

          <Select
            label={projectLabel}
            value={projectId || null}
            onChange={(v) => setProjectId(v || "")}
            data={projects?.map((p) => ({ value: p.project_id, label: p.project_name })) || []}
            searchable
            clearable={!isProjectEditable}
            required={isProjectEditable}
            disabled={!isProjectEditable}
            description={isProjectEditable ? undefined : t("logs.onlyCheckoutReturnProject")}
          />

          <Group justify="flex-end" gap="sm" mt="md">
            <Button variant="default" type="button" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={updateTransactionLog.isPending} leftSection={<Save size={16} />}>
              {t("logs.saveChanges")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
