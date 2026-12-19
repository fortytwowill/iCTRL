import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Tag } from "lucide-react";
import { Badge, Select } from "@mantine/core";
import { useTransactionLogs, useTransactionLogDateBounds } from "@/hooks/useInventory";
import { LogCard } from "@/components/transactions/LogCard";
import { LogListPage } from "@/components/transactions/LogListPage";
import i18n from "@/i18n";
import { type LogPeriod } from "@/lib/logPeriod";
import { ENTRY_TYPES, EntryType, entryTypeInfo } from "@/types/inventory";

// This screen lists the restock side of the ledger, so it filters by the kinds
// on that side: additions, restocks, returns and upward corrections.
function useEntryTypeOptions() {
  const { t } = useTranslation();
  return [
    { value: "all", label: t("logs.allTypes") },
    ...(Object.keys(ENTRY_TYPES) as EntryType[])
      .filter((kind) => ENTRY_TYPES[kind].side === "restock")
      .map((kind) => ({ value: kind, label: t(`logs.entryTypes.${kind}`) })),
  ];
}

/** A row from before entry_type existed has none, and reads as a plain input. */
function formatEntryType(entryType: EntryType | null): string {
  return entryType ? i18n.t(`logs.entryTypes.${entryType}`) : i18n.t("logs.inputFallback");
}

function entryTypeBadgeColor(entryType: EntryType | null): string {
  switch (entryType) {
    case "added_item":
      return "blue";
    case "restock":
      return "teal";
    case "return":
      return "orange";
    case "adjustment_in":
      return "grape";
    default:
      return "gray";
  }
}

export default function InputLogs() {
  const { t } = useTranslation();
  const ENTRY_TYPE_OPTIONS = useEntryTypeOptions();
  const [period, setPeriod] = useState<LogPeriod | undefined>(undefined);
  const [entryType, setEntryType] = useState<string>("all");

  const nonDateFilters = useMemo(
    () => ({
      type: "restock" as const,
      entryType: entryType !== "all" ? entryType : undefined,
    }),
    [entryType],
  );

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
          onChange={(v) => setEntryType(v || "all")}
          data={ENTRY_TYPE_OPTIONS}
          placeholder={t("logs.allTypes")}
          allowDeselect={false}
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
                color={entryTypeBadgeColor(log.entry_type)}
                variant="outline"
                leftSection={<Tag size={12} />}
              >
                {formatEntryType(log.entry_type)}
              </Badge>
            </>
          }
          userFallback="System"
          onEdit={onEdit}
        />
      )}
    />
  );
}
