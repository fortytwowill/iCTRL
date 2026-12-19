import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Download, Filter, X } from "lucide-react";
import { Button, Card, Group, Skeleton, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import { LogPeriodPicker } from "@/components/common/LogPeriodPicker";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";
import { TransactionLogEditDialog } from "@/components/transactions/TransactionLogEditDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useCanWrite } from "@/hooks/useCanWrite";
import { useProjectLabel } from "@/hooks/useInventory";
import type { LogDateBounds, LogPeriod } from "@/lib/logPeriod";
import type { TransactionLog } from "@/types/inventory";
import { EmptyState } from "@/components/common/EmptyState";
import surfaces from "@/components/ui/surfaces.module.css";
import motionClasses from "@/components/ui/motion.module.css";
import { BRAND_GRADIENT } from "@/theme";

interface LogListPageProps {
  title: string;
  /** Names the export file and the empty message: "input" or "output". */
  kind: "input" | "output";
  /** What one row is called, for the results count and the page navigation. */
  noun: { one: string; many: string };
  /** Narrowest a filter control may get before the grid wraps. */
  filterMinWidth: number;
  /** The page's own filter controls; the period picker follows them. */
  filters: ReactNode;
  hasFilters: boolean;
  onClear: () => void;
  /** Changes whenever any of the page's own filters changes, to send the list back to page 1. */
  filterKey: string;
  period: LogPeriod | undefined;
  onPeriodChange: (period: LogPeriod | undefined) => void;
  logsQuery: UseQueryResult<TransactionLog[]>;
  boundsQuery: UseQueryResult<LogDateBounds | null>;
  /** `onEdit` is undefined when the viewer may not edit. */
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
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [editingLog, setEditingLog] = useState<TransactionLog | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const { isAdmin } = useAuth();
  const { canWrite } = useCanWrite();
  const { data: projectLabel } = useProjectLabel();

  const { data: logs, isLoading } = logsQuery;
  const totalLogs = logs?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalLogs / pageSize));
  const paginatedLogs = useMemo(() => {
    if (!logs) return [];
    const start = (currentPage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [period, filterKey]);

  useEffect(() => {
    setCurrentPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const exportDisabled =
    logsQuery.isPending || logsQuery.isFetching || logsQuery.isError || isExporting || !logs?.length;

  const handleExport = async () => {
    if (!logs || logs.length === 0 || isExporting) return;
    // Named by the calendar days the user picked, not by the instants sent to
    // the API: the filename should read in the same days the picker showed,
    // while the query itself uses local-midnight instants (getLogPeriodBounds).
    const filename = period ? `${kind}_logs_${period.startDate}_to_${period.endDate}` : `${kind}_logs`;
    setIsExporting(true);
    try {
      // ExcelJS is ~277 kB gzipped; load it only when an export is asked for.
      const { exportLogsToExcel } = await import("@/lib/exportExcel");
      await exportLogsToExcel(logs, filename, projectLabel || undefined);
    } catch {
      notifications.show({
        title: t("logs.exportFailedTitle"),
        message: t("logs.exportFailedMessage"),
        color: "red",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const canEdit = isAdmin && canWrite;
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
          <PageSizeSelector
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
          />
        </Group>
      )}

      <Stack gap="sm">
        {logsQuery.isError ? (
          <Card withBorder padding="xl" style={{ borderColor: "var(--mantine-color-red-outline)" }}>
            <Stack align="center" gap="sm" py="xl">
              <Text size="sm" c="dimmed" ta="center">
                {t("logs.loadFailed")}
              </Text>
              <Button
                variant="default"
                size="xs"
                onClick={() => logsQuery.refetch()}
                className={surfaces.touchTarget}
              >
                {t("logs.retry")}
              </Button>
            </Stack>
          </Card>
        ) : isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <Card key={i} withBorder padding="md">
              <Skeleton height={64} />
            </Card>
          ))
        ) : totalLogs === 0 ? (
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
          paginatedLogs.map((log, index) => (
            <div key={log.id} className={motionClasses.staggerItem} style={{ "--i": index } as CSSProperties}>
              {renderLog(log, canEdit ? () => setEditingLog(log) : undefined)}
            </div>
          ))
        )}
      </Stack>

      {showList && (
        <PageNavigation
          totalItems={totalLogs}
          page={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          itemLabel={noun.many}
        />
      )}

      <TransactionLogEditDialog
        open={Boolean(editingLog)}
        log={editingLog}
        projectLabel={projectLabel || t("logs.projectFallback")}
        onOpenChange={(open) => {
          if (!open) setEditingLog(null);
        }}
      />
    </Stack>
  );
}
