import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDownLeft, Undo2 } from "lucide-react";
import { Badge, Select } from "@mantine/core";
import {
  useTransactionLogs,
  useTransactionLogDateBounds,
  useCategories,
  useProjects,
  useProjectLabel,
} from "@/hooks/useInventory";
import { LogCard } from "@/components/transactions/LogCard";
import { LogListPage } from "@/components/transactions/LogListPage";
import { type LogPeriod } from "@/lib/logPeriod";

function useEntryTypeFilter() {
  const { t } = useTranslation();
  return [
    { value: "all", label: t("logs.allTypes") },
    { value: "checkout", label: t("logs.checkoutsPlural") },
    { value: "return", label: t("logs.returnsPlural") },
    // Written when an item's amount is corrected downward from the item screen.
    { value: "adjustment_out", label: t("logs.adjustmentsPlural") },
  ];
}

export default function OutputLogs() {
  const { t } = useTranslation();
  const ENTRY_TYPE_FILTER = useEntryTypeFilter();
  const [category, setCategory] = useState<string>("");
  const [projectId, setProjectId] = useState<string>("");
  const [period, setPeriod] = useState<LogPeriod | undefined>(undefined);
  const [entryTypeFilter, setEntryTypeFilter] = useState<string>("all");

  // This screen selects by entry type alone, with no transaction_type filter,
  // which is why an outbound correction has its own entry type: a shared
  // 'adjustment' would have put upward corrections on the outgoing screen too.
  const entryTypes = useMemo((): ("checkout" | "return" | "adjustment_out")[] => {
    if (entryTypeFilter === "checkout") return ["checkout"];
    if (entryTypeFilter === "return") return ["return"];
    if (entryTypeFilter === "adjustment_out") return ["adjustment_out"];
    return ["checkout", "return", "adjustment_out"];
  }, [entryTypeFilter]);

  const nonDateFilters = useMemo(
    () => ({
      entryTypes,
      category: category && category !== "all" ? category : undefined,
      projectId: projectId && projectId !== "all" ? projectId : undefined,
    }),
    [entryTypes, category, projectId],
  );

  const logsQuery = useTransactionLogs({ ...nonDateFilters, period });
  const boundsQuery = useTransactionLogDateBounds(nonDateFilters);
  const { data: categories } = useCategories();
  const { data: projects } = useProjects();
  const { data: projectLabel } = useProjectLabel();

  const hasFilters =
    Boolean(period) ||
    (category && category !== "all") ||
    (projectId && projectId !== "all") ||
    entryTypeFilter !== "all";

  return (
    <LogListPage
      title={t("logs.outputTitle")}
      kind="output"
      noun={{ one: t("logs.transactionOne"), many: t("logs.transactionMany") }}
      filterMinWidth={180}
      filters={
        <>
          <Select
            value={entryTypeFilter}
            onChange={(v) => setEntryTypeFilter(v || "all")}
            data={ENTRY_TYPE_FILTER}
            placeholder={t("logs.allTypes")}
            allowDeselect={false}
          />

          <Select
            value={category || "all"}
            onChange={(value) => setCategory(value === "all" ? "" : value || "")}
            data={[
              { value: "all", label: t("logs.allCategories") },
              ...(categories?.map((cat) => ({ value: cat.name, label: cat.name })) || []),
            ]}
            placeholder={t("logs.allCategories")}
            allowDeselect={false}
          />

          <Select
            value={projectId || "all"}
            onChange={(value) => setProjectId(value === "all" ? "" : value || "")}
            data={[
              { value: "all", label: t("logs.allProjects", { label: projectLabel || t("logs.projects") }) },
              ...(projects?.map((proj) => ({ value: proj.project_id, label: proj.project_name })) || []),
            ]}
            placeholder={t("logs.allProjects", { label: projectLabel || t("logs.projects") })}
            allowDeselect={false}
          />
        </>
      }
      hasFilters={Boolean(hasFilters)}
      onClear={() => {
        setCategory("");
        setProjectId("");
        setPeriod(undefined);
        setEntryTypeFilter("all");
      }}
      filterKey={[category, projectId, entryTypeFilter].join("|")}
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
                {/* A correction is not a checkout, and reading it as one would
                    overstate what left the warehouse. */}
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
