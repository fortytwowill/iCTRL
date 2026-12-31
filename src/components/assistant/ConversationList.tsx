import { useState } from "react";
import { Button, Skeleton, Stack, TextInput, NavLink as MantineNavLink } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Plus, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadError } from "@/components/common/LoadError";
import { useConversations } from "@/hooks/useAIConversations";
import { errorMessage } from "@/lib/api";
import type { ConversationSummary } from "@/lib/aiConversations";

export function ConversationList({
  selectedId,
  onSelect,
  onNew,
}: {
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 300);
  const list = useConversations(debouncedSearch);

  return (
    <Stack gap="sm" w={{ base: "100%", md: 300 }} miw={0}>
      <Button leftSection={<Plus size={16} />} onClick={onNew} fullWidth>
        {t("misc.assistantNewChat")}
      </Button>
      <TextInput
        aria-label={t("misc.assistantSearch")}
        placeholder={t("misc.assistantSearch")}
        leftSection={<Search size={14} />}
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />

      {list.isPending ? (
        <Skeleton h={200} />
      ) : list.isError ? (
        <LoadError message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState
          message={debouncedSearch.trim() ? t("misc.assistantNoMatches") : t("misc.assistantNoConversations")}
        />
      ) : (
        <Stack gap={2}>
          {list.data.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === selectedId}
              onSelect={() => onSelect(conversation.id)}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}

function ConversationRow({
  conversation,
  active,
  onSelect,
}: {
  conversation: ConversationSummary;
  active: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const updated = new Date(conversation.updatedAt).toLocaleDateString();
  return (
    <MantineNavLink
      active={active}
      label={conversation.title.trim() || t("misc.assistantUntitled")}
      description={updated}
      onClick={onSelect}
      component="button"
      type="button"
    />
  );
}
