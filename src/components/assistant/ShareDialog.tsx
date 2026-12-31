import { Checkbox, Modal, Skeleton, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/common/LoadError";
import { useConversationShares, useToggleConversationShare } from "@/hooks/useAIConversations";
import { errorMessage } from "@/lib/api";

/** Each active member is one checkbox that saves on change. The owner is not listed. */
export function ShareDialog({
  conversationId,
  currentUserId,
  opened,
  onClose,
}: {
  conversationId: string;
  currentUserId: string;
  opened: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const shares = useConversationShares(conversationId, opened);
  const toggle = useToggleConversationShare();
  const members = (shares.data ?? []).filter((member) => member.userId !== currentUserId);

  return (
    <Modal opened={opened} onClose={onClose} title={t("misc.assistantShareTitle")}>
      {shares.isError ? (
        <LoadError message={errorMessage(shares.error)} onRetry={() => shares.refetch()} />
      ) : !shares.data ? (
        <Skeleton h={160} />
      ) : (
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {t("misc.assistantShareHint")}
          </Text>
          {members.length === 0 ? (
            <Text size="sm">{t("misc.assistantShareNoMembers")}</Text>
          ) : (
            <Stack gap="sm" aria-label={t("misc.assistantShareTitle")}>
              {members.map((member) => (
                <Checkbox
                  key={member.userId}
                  label={member.name ?? t("nav.user")}
                  checked={member.shared}
                  disabled={toggle.isPending}
                  onChange={(e) =>
                    toggle.mutate({ id: conversationId, userId: member.userId, shared: e.currentTarget.checked })
                  }
                />
              ))}
            </Stack>
          )}
        </Stack>
      )}
    </Modal>
  );
}
