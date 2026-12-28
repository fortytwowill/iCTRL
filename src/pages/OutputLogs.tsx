import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDownLeft, Undo2 } from "lucide-react";
import { Badge, Select } from "@mantine/core";
import {
  useTransactionLogs,
  useTransactionLogDateBounds,
  useCategories,
  useProjects,
} from "@/hooks/useInventory";
import { useProjectLabel } from "@/hooks/useOrgSettings";
import { LogCard } from "@/components/transactions/LogCard";
import { LogListPage } from "@/components/transactions/LogListPage";
import { type LogPeriod } from "@/lib/logPeriod";
import type { EntryType } from "@shared/entry-types";

/** What this screen lists, returns included: they undo a checkout. */
const OUTPUT_KINDS = [
  { kind: "checkout", labelKey: "logs.checkoutsPlural" },
  { kind: "return", labelKey: "logs.returnsPlural" },
  { kind: "adjustment_out", labelKey: "logs.adjustmentsPlural" },
] as const satisfies readonly { kind: EntryType; labelKey: string }[];

type OutputKind = (typeof OUTPUT_KINDS)[number]["kind"];

export default function OutputLogs() {
  const { t } = useTranslation();
  // "" for "all": a category can have any name, "all" included, but never an empty one.
  const [category, setCategory] = useState("");
  const [projectId, setProjectId] = useState("");
  const [period, setPeriod] = useState<LogPeriod | undefined>(undefined);
  const [entryType, setEntryType] = useState<OutputKind | "all">("all");

  const nonDateFilters = {
    entryTypes: entryType === "all" ? OUTPUT_KINDS.map(({ kind }) => kind) : [entryType],
    category: category || undefined,
    projectId: projectId || undefined,
  };

  const logsQuery = useTransactionLogs({ ...nonDateFilters, period });
  const boundsQuery = useTransactionLogDateBounds(nonDateFilters);
  const { data: categories } = useCategories();
  const { data: projects } = useProjects();
  const { data: projectLabel } = useProjectLabel();

  const hasFilters =
    Boolean(period) || category !== "" || projectId !== "" || entryType !== "all";

  return (
    <LogListPage
      title={t("logs.outputTitle")}
      kind="output"
      noun={{ one: t("logs.transactionOne"), many: t("logs.transactionMany") }}
      filterMinWidth={180}
      filters={
        <>
          <Select
            value={entryType}
            onChange={(value) => setEntryType(value as OutputKind | "all")}
            data={[
              { value: "all", label: t("logs.allTypes") },
              ...OUTPUT_KINDS.map(({ kind, labelKey }) => ({ value: kind, label: t(labelKey) })),
            ]}
            aria-label={t("logs.entryType")}
          />

          <Select
            value={category}
            onChange={(value) => setCategory(value ?? "")}
            data={[
              { value: "", label: t("logs.allCategories") },
              ...(categories?.map((cat) => ({ value: cat.name, label: cat.name })) ?? []),
            ]}
            aria-label={t("logs.category")}
          />

          <Select
            value={projectId}
            onChange={(value) => setProjectId(value ?? "")}
            data={[
              { value: "", label: t("logs.allProjects", { label: projectLabel }) },
              ...(projects?.map((proj) => ({ value: proj.project_id, label: proj.project_name })) ?? []),
            ]}
            aria-label={projectLabel}
          />
        </>
      }
      hasFilters={hasFilters}
      onClear={() => {
        setCategory("");
        setProjectId("");
        setPeriod(undefined);
        setEntryType("all");
      }}
      filterKey={[category, projectId, entryType].join("|")}
      period={period}
      onPeriodChange={setPeriod}
      logsQuery={logsQuery}
      boundsQuery={boundsQuery}
      renderLog={(log, onEdit) => {
        const isReturn = log.entry_type === "return";
        const isAdjustment = log.entry_type === "adjustment_out";
        return (
          <LogCard
            log={log}
            tone={isReturn ? "green" : "red"}
            icon={
              isReturn ? (
                <Undo2 size={20} color="var(--mantine-color-green-light-color)" />
              ) : (
                <ArrowDownLeft size={20} color="var(--mantine-color-red-light-color)" />
              )
            }
            badges={
              <>
                <Badge color={isReturn ? "green" : "gray"} variant="light">
                  {isReturn ? t("logs.returned", { count: log.quantity }) : `x${log.quantity}`}
                </Badge>
                {isReturn && (
                  <Badge color="green" variant="outline" leftSection={<Undo2 size={12} />}>
                    {t("logs.entryTypes.return")}
                  </Badge>
                )}
                {isAdjustment && (
                  <Badge color="grape" variant="outline">
                    {t("logs.entryTypes.adjustment_out")}
                  </Badge>
                )}
              </>
            }
            userFallback={t("logs.unknown")}
            projectFallback={t("logs.unknown")}
            onEdit={onEdit}
          />
        );
      }}
    />
  );
}
