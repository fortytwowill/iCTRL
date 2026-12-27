import { useState, type CSSProperties, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Download, Filter, X } from "lucide-react";
import { Button, Card, Group, Skeleton, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/common/LoadError";
import { LogPeriodPicker } from "@/components/common/LogPeriodPicker";
import { PageNavigation, PageSizeSelector } from "@/components/common/ListPaginationControls";
import { usePagination } from "@/components/common/usePagination";
import { TransactionLogEditDialog } from "@/components/transactions/TransactionLogEditDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useProjectLabel } from "@/hooks/useOrgSettings";
import type { LogDateBounds, LogPeriod } from "@/lib/logPeriod";
import { notifyError } from "@/lib/notify";
import type { TransactionLog } from "@/types/inventory";
import { EmptyState } from "@/components/common/EmptyState";
import surfaces from "@/components/ui/surfaces.module.css";
import motionClasses from "@/components/ui/motion.module.css";
import { BRAND_GRADIENT } from "@/theme";

interface LogListPageProps {
  title: string;
  kind: "input" | "output";
  noun: { one: string; many: string };
  filterMinWidth: number;
  filters: ReactNode;
  hasFilters: boolean;
  onClear: () => void;
  filterKey: string;
  period: LogPeriod | undefined;
  onPeriodChange: (period: LogPeriod | undefined) => void;
  logsQuery: UseQueryResult<TransactionLog[]>;
  boundsQuery: UseQueryResult<LogDateBounds | null>;
  renderLog: (log: TransactionLog, onEdit: (() => void) | undefined) => ReactNode;
}

export function LogListPage({
  title,
  kind,
  noun,
  filterMinWidth,
  filters,
  hasFilters,
  onClear,
  filterKey,
  period,
  onPeriodChange,
  logsQuery,
  boundsQuery,
  renderLog,
}: LogListPageProps) {
  const { t } = useTranslation();
  const [editingLog, setEditingLog] = useState<TransactionLog | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const { isAdmin } = useAuth();
  const { data: projectLabel } = useProjectLabel();

  const { data: logs, isLoading } = logsQuery;
  const { pageItems, sizeProps, navigationProps } = usePagination(
    logs ?? [],
    [period?.startDate, period?.endDate, filterKey].join("|"),
  );

  const exportDisabled =
    logsQuery.isPending || logsQuery.isFetching || logsQuery.isError || isExporting || !logs?.length;

  const handleExport = async () => {
    if (!logs || logs.length === 0 || isExporting) return;
    // Named by the calendar days the user picked, not by the instants sent to
    // the API.
    const filename = period ? `${kind}_logs_${period.startDate}_to_${period.endDate}` : `${kind}_logs`;
    setIsExporting(true);
    try {
      // ExcelJS is ~277 kB gzipped; load it only when an export is asked for.
      const { exportLogsToExcel } = await import("@/lib/exportExcel");
      await exportLogsToExcel(logs, filename, projectLabel);
    } catch {
      notifyError(t("logs.exportFailedMessage"), t("logs.exportFailedTitle"));
    } finally {
      setIsExporting(false);
    }
  };

  const showList = !logsQuery.isError && !isLoading && logs;

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div style={{ minWidth: 0 }}>
          <Text size="xl" fw={700} variant="gradient" gradient={BRAND_GRADIENT}>
            {title}
          </Text>
        </div>
        <Button
          onClick={handleExport}
          loading={isExporting}
          disabled={exportDisabled}
          leftSection={<Download size={16} />}
          style={{ flexShrink: 0 }}
        >
          {t("logs.exportExcel")}
        </Button>
      </Group>

      <Card withBorder padding="md">
        <Stack gap="sm">
          <Group gap="xs">
            <Filter size={16} color="var(--mantine-color-dimmed)" />
            <Text size="sm" fw={500}>
              {t("logs.filters")}
            </Text>
            {hasFilters && (
              <Button
                variant="subtle"
                size="compact-sm"
                onClick={onClear}
                leftSection={<X size={12} />}
                className={surfaces.touchTarget}
              >
                {t("logs.clear")}
              </Button>
            )}
          </Group>
          <div
            style={{
              display: "grid",
              gap: "var(--mantine-spacing-sm)",
              gridTemplateColumns: `repeat(auto-fit, minmax(${filterMinWidth}px, 1fr))`,
            }}
          >
            {filters}
            <LogPeriodPicker
              value={period}
              onChange={onPeriodChange}
              bounds={boundsQuery.data}
              isLoading={boundsQuery.isLoading}
              error={boundsQuery.error}
              onRetry={() => {
                void boundsQuery.refetch();
              }}
            />
          </div>
        </Stack>
      </Card>

      {showList && (
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Text size="sm" c="dimmed">
            {t("logs.showingCount", { count: logs.length, noun: logs.length === 1 ? noun.one : noun.many })}
          </Text>
          <PageSizeSelector {...sizeProps} />
        </Group>
      )}

      <Stack gap="sm">
        {logsQuery.isError ? (
          <LoadError message={t("logs.loadFailed")} onRetry={() => logsQuery.refetch()} />
        ) : isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <Card key={i} withBorder padding="md">
              <Skeleton height={64} />
            </Card>
          ))
        ) : !logs?.length ? (
          <Card withBorder padding="md">
            <EmptyState
              message={
                kind === "input" ? t("logs.noInputTransactionsFound") : t("logs.noOutputTransactionsFound")
              }
              action={
                hasFilters ? (
                  <Button variant="default" onClick={onClear}>
                    {t("logs.clearFilters")}
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          pageItems.map((log, index) => (
            <div key={log.id} className={motionClasses.staggerItem} style={{ "--i": index } as CSSProperties}>
              {renderLog(log, isAdmin ? () => setEditingLog(log) : undefined)}
            </div>
          ))
        )}
      </Stack>

      {showList && <PageNavigation {...navigationProps} itemLabel={noun.many} />}

      {editingLog && (
        <TransactionLogEditDialog
          key={editingLog.id}
          log={editingLog}
          projectLabel={projectLabel}
          onClose={() => setEditingLog(null)}
        />
      )}
    </Stack>
  );
}
