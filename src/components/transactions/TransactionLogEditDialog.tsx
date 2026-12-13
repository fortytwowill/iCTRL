import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Alert, Button, Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { TransactionLog, entryTypeInfo } from "@/types/inventory";
import { useProjects, useUpdateTransactionLog } from "@/hooks/useInventory";

/**
 * Edits the two fields of a ledger row that a user is allowed to change.
 *
 * `items.amount` is derived from this ledger, so rewriting a quantity, an item
 * code or an entry type moves the history without moving the stock, and then
 * nothing says which of the two is right. `PATCH /api/inventory/logs/:id`
 * therefore refuses all three outright and accepts only `project_id` and
 * `created_at` (server/routes/inventory.ts).
 *
 * This dialog used to offer every field and send `item_code`, `quantity` and
 * `entry_type` on every save, so the request was refused every single time:
 * the endpoint answered 400 and the user saw "Failed to update transaction
 * log". Not one edit could ever be saved, including a change to the project or
 * the timestamp, which the endpoint does accept. The fields that cannot move
 * are now shown as context rather than offered as inputs.
 */

interface TransactionLogEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  log: TransactionLog | null;
  projectLabel?: string;
}

/** `datetime-local` wants the viewer's wall clock, not a UTC instant. */
function toLocalDateTimeInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function TransactionLogEditDialog({
  open,
  onOpenChange,
  log,
  projectLabel,
}: TransactionLogEditDialogProps) {
  const { t } = useTranslation();
  const { data: projects } = useProjects();
  const updateTransactionLog = useUpdateTransactionLog();

  const [projectId, setProjectId] = useState("");
  const [createdAtLocal, setCreatedAtLocal] = useState("");
  // The input holds minutes, the stored instant has seconds: sending it back
  // unchanged rewrote created_at to :00, so a project-only edit moved the
  // timestamp by up to a minute. Only a value the user actually typed is sent.
  const [initialCreatedAt, setInitialCreatedAt] = useState("");

  useEffect(() => {
    if (log && open) {
      setProjectId(log.project_id || "");
      const local = toLocalDateTimeInput(log.created_at);
      setCreatedAtLocal(local);
      setInitialCreatedAt(local);
    }
  }, [log, open]);

  if (!log) return null;

  // A checkout or a return belongs to a project; a stock addition does not, so
  // there is nothing to reassign it to. Mirrors the server's own check in
  // PATCH /api/inventory/logs/:id (movesProjectAllocation).
  const isProjectEditable = entryTypeInfo(log.entry_type)?.project === true;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const createdAt = new Date(createdAtLocal);
    if (Number.isNaN(createdAt.getTime())) return;
    if (isProjectEditable && !projectId) return;

    // Only the editable fields. Sending any of the others makes the endpoint
    // refuse the whole request, which is the bug this dialog had.
    await updateTransactionLog.mutateAsync({
      id: log.id,
      project_id: projectId || null,
      ...(createdAtLocal === initialCreatedAt ? {} : { created_at: createdAt.toISOString() }),
    });

    onOpenChange(false);
  };

  const entryTypeLabel: Record<string, string> = {
    added_item: t("logs.entryTypes.added_item"),
    restock: t("logs.entryTypes.restock"),
    return: t("logs.entryTypes.return"),
    checkout: t("logs.entryTypes.checkout"),
    adjustment_in: t("logs.entryTypes.adjustment_in"),
    adjustment_out: t("logs.entryTypes.adjustment_out"),
  };

  return (
    <Modal opened={open} onClose={() => onOpenChange(false)} title={t("logs.editTransactionLog")} size="lg">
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
                {entryTypeLabel[log.entry_type] ?? log.entry_type}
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
            // `required` renders the asterisk; adding one here printed "Projects * *".
            label={projectLabel || t("logs.projectFallback")}
            value={projectId || null}
            onChange={(v) => setProjectId(v || "")}
            data={projects?.map((p) => ({ value: p.project_id, label: p.project_name })) || []}
            searchable
            clearable
            clearButtonProps={{ size: "md" }}
            required={isProjectEditable}
            disabled={!isProjectEditable}
            description={
              isProjectEditable
                ? undefined
                : t("logs.onlyCheckoutReturnProject")
            }
          />

          <Group justify="flex-end" gap="sm" mt="md">
            <Button variant="default" type="button" onClick={() => onOpenChange(false)}>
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
