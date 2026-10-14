import { useState, useMemo, useEffect } from "react";
import { format } from "date-fns";
import { Download, ArrowUpRight, Package, User, FolderKanban, Filter, X, Tag, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTransactionLogs, useTransactionLogDateBounds, useProjectLabel } from "@/hooks/useInventory";
import { LogPeriodPicker } from "@/components/common/LogPeriodPicker";
import { getLogPeriodBounds, type LogPeriod } from "@/lib/logPeriod";
import { toast } from "sonner";
import { exportLogsToExcel } from "@/lib/exportExcel";
import { cn } from "@/lib/utils";
import { EntryType, TransactionLog } from "@/types/inventory";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";
import { useAuth } from "@/contexts/AuthContext";
import { useCanWrite } from "@/hooks/useCanWrite";
import { TransactionLogEditDialog } from "@/components/transactions/TransactionLogEditDialog";
import {
  trackDateRangeChanged,
  trackExportRequested,
  trackFilterApplied,
  trackLogsViewed,
} from "@/lib/analytics";

const INPUT_LOGS_VIEWED_SESSION_KEY = "analytics_logs_viewed_input";

const ENTRY_TYPES = [
  { value: "all", label: "All Types" },
  { value: "added_item", label: "Added Item" },
  { value: "restock", label: "Restock" },
  { value: "return", label: "Return" },
];

// Helper to format entry type for display
function formatEntryType(entryType: EntryType | null): string {
  if (!entryType) return "Input";
  switch (entryType) {
    case "added_item": return "Added Item";
    case "restock": return "Restock";
    case "return": return "Return";
    default: return "Input";
  }
}

export default function InputLogs() {
  const [period, setPeriod] = useState<LogPeriod | undefined>(undefined);
  const [entryType, setEntryType] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [editingLog, setEditingLog] = useState<TransactionLog | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const { isAdmin } = useAuth();
  const { canWrite } = useCanWrite();

  // Non-date filters; a committed period rides along only in the list query.
  const nonDateFilters = useMemo(() => ({
    type: 'restock' as const,
    entryType: entryType !== "all" ? entryType : undefined,
  }), [entryType]);

  const logsQuery = useTransactionLogs({ ...nonDateFilters, period });
  const { data: logs, isLoading } = logsQuery;
  const boundsQuery = useTransactionLogDateBounds(nonDateFilters);
  const { data: projectLabel } = useProjectLabel();
  const totalLogs = logs?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalLogs / pageSize));
  const paginatedLogs = useMemo(() => {
    if (!logs) return [];
    const start = (currentPage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, currentPage, pageSize]);

  const hasFilters = Boolean(period) || entryType !== "all";

  const clearFilters = () => {
    setPeriod(undefined);
    setEntryType("all");
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [period, entryType]);

  useEffect(() => {
    const hasTrackedInSession = window.sessionStorage.getItem(INPUT_LOGS_VIEWED_SESSION_KEY) === "1";
    if (!hasTrackedInSession) {
      trackLogsViewed("input");
      window.sessionStorage.setItem(INPUT_LOGS_VIEWED_SESSION_KEY, "1");
    }
  }, []);

  useEffect(() => {
    const activeFilterCount = [period, entryType !== "all" ? entryType : ""].filter(Boolean).length;
    if (activeFilterCount === 0) return;

    trackFilterApplied({
      filterType: "input_logs",
      filterCount: activeFilterCount,
    });
  }, [period, entryType]);

  const handlePeriodChange = (next: LogPeriod | undefined) => {
    setPeriod(next);
    if (next) {
      const bounds = getLogPeriodBounds(next);
      trackDateRangeChanged({
        startDate: bounds.startInclusive,
        endDate: new Date(new Date(bounds.endExclusive).getTime() - 1).toISOString(),
      });
    }
  };

  useEffect(() => {
    setCurrentPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const exportDisabled =
    logsQuery.isPending ||
    logsQuery.isFetching ||
    logsQuery.isError ||
    isExporting ||
    !logs?.length;

  const handleExport = async () => {
    if (!logs || logs.length === 0 || isExporting) return;
    trackExportRequested({
      exportType: "excel",
      recordCount: logs.length,
      sourcePage: "input_logs",
    });
    const filename = period
      ? `input_logs_${period.startDate}_to_${period.endDate}`
      : "input_logs";
    setIsExporting(true);
    try {
      await exportLogsToExcel(logs, filename, projectLabel || undefined);
    } catch {
      toast.error("Couldn't export logs. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold gradient-text">Input Logs</h1>
          <p className="text-muted-foreground text-sm">Restocks, returns, and new additions</p>
        </div>
        <Button onClick={handleExport} disabled={exportDisabled} className="shrink-0 self-start sm:self-auto">
          <Download className="h-4 w-4 mr-2" />
          Export Excel
        </Button>
      </div>

      {/* Filters */}
      <Card className="glass-card">
        <CardContent className="pt-4">
          <div className="flex items-center gap-2 mb-3">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Filters</span>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-6 px-2 text-xs">
                <X className="h-3 w-3 mr-1" />
                Clear
              </Button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select value={entryType} onValueChange={setEntryType}>
              <SelectTrigger>
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                {ENTRY_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <LogPeriodPicker
              value={period}
              onChange={handlePeriodChange}
              bounds={boundsQuery.data}
              isLoading={boundsQuery.isLoading}
              error={boundsQuery.error}
              onRetry={() => {
                void boundsQuery.refetch();
              }}
            />
          </div>
        </CardContent>
      </Card>

      {/* Results count */}
      {!logsQuery.isError && !isLoading && logs && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Showing {logs.length} entr{logs.length !== 1 ? "ies" : "y"}
          </p>
          <PageSizeSelector
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
            className="justify-end"
          />
        </div>
      )}

      {/* Logs List */}
      <div className="space-y-3">
        {logsQuery.isError ? (
          <Card className="glass-card border-destructive/40">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <p className="text-sm text-muted-foreground">
                Couldn't load logs for the selected filters. Please try again.
              </p>
              <Button variant="outline" size="sm" onClick={() => logsQuery.refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <Card key={i} className="glass-card">
              <CardContent className="p-4">
                <Skeleton className="h-16 w-full" />
              </CardContent>
            </Card>
          ))
        ) : totalLogs === 0 ? (
          <Card className="glass-card">
            <CardContent className="py-12 text-center text-muted-foreground">
              No input transactions found
            </CardContent>
          </Card>
        ) : (
          paginatedLogs.map((log) => (
            <Card key={log.id} className="glass-card hover:border-primary/30 transition-colors">
              <CardContent className="p-4">
                <div className="flex flex-col sm:flex-row items-start gap-3 sm:gap-4">
                  {/* Icon */}
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-500/10">
                    <ArrowUpRight className="h-5 w-5 text-green-500" />
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0 w-full space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="font-medium break-words min-w-0">
                          {log.items?.description || log.item_code}
                        </span>
                        <Badge variant="secondary" className="shrink-0 bg-primary/20 text-primary">
                          +{log.quantity}
                        </Badge>
                        <Badge 
                          variant="outline" 
                          className={cn(
                            "shrink-0",
                            log.entry_type === 'added_item' && "border-blue-500 text-blue-500",
                            log.entry_type === 'restock' && "border-primary text-primary",
                            log.entry_type === 'return' && "border-orange-500 text-orange-500"
                          )}
                        >
                          <Tag className="h-3 w-3 mr-1" />
                          {formatEntryType(log.entry_type)}
                        </Badge>
                        {log.items?.abc_curve && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "shrink-0",
                              log.items.abc_curve === 'A' && "border-destructive text-destructive",
                              log.items.abc_curve === 'B' && "border-warning text-warning",
                              log.items.abc_curve === 'C' && "border-muted-foreground"
                            )}
                          >
                            {log.items.abc_curve}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(log.created_at), "MMM d, yyyy h:mm a")}
                        </span>
                        {isAdmin && canWrite && (
                          <Button variant="outline" size="sm" onClick={() => setEditingLog(log)}>
                            <Pencil className="h-3.5 w-3.5 mr-1" />
                            Edit
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="font-mono text-xs text-muted-foreground/90">
                        Transaction ID: {log.id}
                      </span>
                      <span className="flex items-center gap-1 break-words min-w-0">
                        <User className="h-3 w-3 shrink-0" />
                        {log.profile?.full_name || "System"}
                      </span>
                      {log.projects && (
                        <span className="flex items-center gap-1 break-words min-w-0">
                          <FolderKanban className="h-3 w-3 shrink-0" />
                          {log.projects.project_name}
                        </span>
                      )}
                      {log.items?.category && (
                        <span className="text-xs bg-muted px-2 py-0.5 rounded">
                          {log.items.category}
                        </span>
                      )}
                       {log.items?.locations?.name && (
                         <span className="text-xs bg-muted px-2 py-0.5 rounded">
                           {log.items.locations.name}
                         </span>
                       )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {!logsQuery.isError && !isLoading && logs && (
        <PageNavigation
          totalItems={totalLogs}
          page={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          itemLabel="entries"
        />
      )}

      <TransactionLogEditDialog
        open={Boolean(editingLog)}
        log={editingLog}
        projectLabel={projectLabel || "Project"}
        onOpenChange={(open) => {
          if (!open) setEditingLog(null);
        }}
      />
    </div>
  );
}
