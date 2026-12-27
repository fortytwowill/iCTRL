import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Tag } from "lucide-react";
import { Badge, Select } from "@mantine/core";
import { useTransactionLogs, useTransactionLogDateBounds } from "@/hooks/useInventory";
import { LogCard } from "@/components/transactions/LogCard";
import { LogListPage } from "@/components/transactions/LogListPage";
import { entryTypeLabelKey } from "@/lib/entryTypeLabel";
import { type LogPeriod } from "@/lib/logPeriod";
import { ENTRY_TYPES, type EntryType } from "@shared/entry-types";

const INPUT_KINDS = (Object.keys(ENTRY_TYPES) as EntryType[]).filter(
  (kind) => ENTRY_TYPES[kind].side === "restock",
);

const KIND_COLORS: Partial<Record<EntryType, string>> = {
  added_item: "blue",
  restock: "teal",
  return: "orange",
  adjustment_in: "grape",
};

export default function InputLogs() {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<LogPeriod | undefined>(undefined);
  const [entryType, setEntryType] = useState<EntryType | "all">("all");

  // "All" selects by side, so it also lists the rows from before entry_type existed.
  const nonDateFilters = {
    type: "restock" as const,
    entryTypes: entryType === "all" ? undefined : [entryType],
  };

  const logsQuery = useTransactionLogs({ ...nonDateFilters, period });
  const boundsQuery = useTransactionLogDateBounds(nonDateFilters);

  return (
    <LogListPage
      title={t("logs.inputTitle")}
      kind="input"
      noun={{ one: t("logs.entryOne"), many: t("logs.entryMany") }}
      filterMinWidth={200}
      filters={
        <Select
          value={entryType}
          onChange={(value) => setEntryType(value as EntryType | "all")}
          data={[
            { value: "all", label: t("logs.allTypes") },
            ...INPUT_KINDS.map((kind) => ({ value: kind, label: t(`logs.entryTypes.${kind}`) })),
          ]}
          aria-label={t("logs.entryType")}
        />
      }
      hasFilters={Boolean(period) || entryType !== "all"}
      onClear={() => {
        setPeriod(undefined);
        setEntryType("all");
      }}
      filterKey={entryType}
      period={period}
      onPeriodChange={setPeriod}
      logsQuery={logsQuery}
      boundsQuery={boundsQuery}
      renderLog={(log, onEdit) => (
        <LogCard
          log={log}
          tone="green"
          icon={<ArrowUpRight size={20} color="var(--mantine-color-green-light-color)" />}
          badges={
            <>
              <Badge color="teal" variant="light">
                +{log.quantity}
              </Badge>
              <Badge
                color={(log.entry_type && KIND_COLORS[log.entry_type]) || "gray"}
                variant="outline"
                leftSection={<Tag size={12} />}
              >
                {t(entryTypeLabelKey(log))}
              </Badge>
            </>
          }
          userFallback={t("logs.systemUser")}
          onEdit={onEdit}
        />
      )}
    />
  );
}
