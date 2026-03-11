import { useState, useMemo, useEffect } from "react";
import { format } from "date-fns";
import { Download, ArrowDownLeft, Package, User, FolderKanban, Filter, X, Pencil, Undo2 } from "lucide-react";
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
import { useTransactionLogs, useCategories, useProjects, useProjectLabel } from "@/hooks/useInventory";
import { exportLogsToExcel } from "@/lib/exportExcel";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";
import { useAuth } from "@/contexts/AuthContext";
import { useCanWrite } from "@/hooks/useCanWrite";
import { TransactionLog } from "@/types/inventory";
import { TransactionLogEditDialog } from "@/components/transactions/TransactionLogEditDialog";
import {
  trackDateRangeChanged,
  trackExportRequested,
  trackFilterApplied,
  trackLogsViewed,
} from "@/lib/analytics";

const OUTPUT_LOGS_VIEWED_SESSION_KEY = "analytics_logs_viewed_output";

const MONTHS = [
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

const currentYear = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => ({
  value: String(currentYear - i),
  label: String(currentYear - i),
}));

const ENTRY_TYPE_FILTER = [
  { value: "all", label: "All Types" },
  { value: "checkout", label: "Checkouts" },
  { value: "return", label: "Returns" },
];

export default function OutputLogs() {
  const [category, setCategory] = useState<string>("");
  const [projectId, setProjectId] = useState<string>("");
  const [month, setMonth] = useState<string>("");
  const [year, setYear] = useState<string>("");
  const [entryTypeFilter, setEntryTypeFilter] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [editingLog, setEditingLog] = useState<TransactionLog | null>(null);
  const { isAdmin } = useAuth();
  const { canWrite } = useCanWrite();

  const entryTypes = useMemo((): ('checkout' | 'return')[] => {
    if (entryTypeFilter === "checkout") return ["checkout"];
    if (entryTypeFilter === "return") return ["return"];
    return ["checkout", "return"];
  }, [entryTypeFilter]);

  const filters = useMemo(() => ({
    entryTypes,
    category: category && category !== "all" ? category : undefined,
    projectId: projectId && projectId !== "all" ? projectId : undefined,
    month: month && month !== "all" ? parseInt(month) : undefined,
    year: year && year !== "all" ? parseInt(year) : undefined,
  }), [entryTypes, category, projectId, month, year]);

  const { data: logs, isLoading } = useTransactionLogs(filters);
  const { data: categories } = useCategories();
  const { data: projects } = useProjects();
  const { data: projectLabel } = useProjectLabel();
  const totalLogs = logs?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalLogs / pageSize));
  const paginatedLogs = useMemo(() => {
    if (!logs) return [];
    const start = (currentPage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, currentPage, pageSize]);

  const hasFilters = (category && category !== "all") || 
                     (projectId && projectId !== "all") || 
                     (month && month !== "all") || 
                     (year && year !== "all") ||
                     entryTypeFilter !== "all";

  const clearFilters = () => {
    setCategory("");
    setProjectId("");
    setMonth("");
    setYear("");
    setEntryTypeFilter("all");
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [category, projectId, month, year, entryTypeFilter]);

  useEffect(() => {
    const hasTrackedInSession = window.sessionStorage.getItem(OUTPUT_LOGS_VIEWED_SESSION_KEY) === "1";
    if (!hasTrackedInSession) {
      trackLogsViewed("output");
      window.sessionStorage.setItem(OUTPUT_LOGS_VIEWED_SESSION_KEY, "1");
    }
  }, []);

  useEffect(() => {
    const activeFilterCount = [category, projectId, month, year, entryTypeFilter !== "all" ? entryTypeFilter : ""]
      .filter(Boolean)
      .length;
    if (activeFilterCount === 0) return;

    trackFilterApplied({
      filterType: "output_logs",
      filterCount: activeFilterCount,
    });
  }, [category, projectId, month, year, entryTypeFilter]);

  useEffect(() => {
    if (!year || year === "all") return;

    const parsedYear = parseInt(year, 10);
    const parsedMonth = month && month !== "all" ? parseInt(month, 10) : 1;
    const endMonth = month && month !== "all" ? parseInt(month, 10) : 12;
    const startDate = new Date(parsedYear, parsedMonth - 1, 1);
    const endDate = new Date(parsedYear, endMonth, 0, 23, 59, 59);

    trackDateRangeChanged({
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    });
  }, [month, year]);

  useEffect(() => {
    setCurrentPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const handleExport = async () => {
    if (logs && logs.length > 0) {
      trackExportRequested({
        exportType: "excel",
        recordCount: logs.length,
        sourcePage: "output_logs",
      });
      await exportLogsToExcel(logs, 'output_logs', projectLabel || undefined);
    }
  };

  // Handle filter changes - reset to empty when "all" is selected
  const handleCategoryChange = (value: string) => {
    setCategory(value === "all" ? "" : value);
  };

  const handleProjectChange = (value: string) => {
    setProjectId(value === "all" ? "" : value);
  };

  const handleMonthChange = (value: string) => {
    setMonth(value === "all" ? "" : value);
  };

  const handleYearChange = (value: string) => {
    setYear(value === "all" ? "" : value);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold gradient-text">Output Logs</h1>
          <p className="text-muted-foreground text-sm">Item withdrawals, checkouts, and returns</p>
        </div>
        <Button onClick={handleExport} disabled={!logs?.length} className="shrink-0 self-start sm:self-auto">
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
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Select value={entryTypeFilter} onValueChange={setEntryTypeFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                {ENTRY_TYPE_FILTER.map((entryType) => (
                  <SelectItem key={entryType.value} value={entryType.value}>
                    {entryType.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={category || "all"} onValueChange={handleCategoryChange}>
              <SelectTrigger>
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories?.map((cat) => (
                  <SelectItem key={cat.id} value={cat.name}>{cat.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={projectId || "all"} onValueChange={handleProjectChange}>
              <SelectTrigger>
                <SelectValue placeholder={`All ${projectLabel || "Projects"}`} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All {projectLabel || "Projects"}</SelectItem>
                {projects?.map((proj) => (
                  <SelectItem key={proj.project_id} value={proj.project_id}>
                    {proj.project_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={month || "all"} onValueChange={handleMonthChange}>
              <SelectTrigger>
                <SelectValue placeholder="All Months" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Months</SelectItem>
                {MONTHS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={year || "all"} onValueChange={handleYearChange}>
              <SelectTrigger>
                <SelectValue placeholder="All Years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Years</SelectItem>
                {YEARS.map((y) => (
                  <SelectItem key={y.value} value={y.value}>{y.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Results count */}
      {!isLoading && logs && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Showing {logs.length} transaction{logs.length !== 1 ? "s" : ""}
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
        {isLoading ? (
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
              No output transactions found
            </CardContent>
          </Card>
        ) : (
          paginatedLogs.map((log) => {
            const isReturn = log.entry_type === "return";
            return (
              <Card key={log.id} className="glass-card hover:border-primary/30 transition-colors">
                <CardContent className="p-4">
                  <div className="flex flex-col sm:flex-row items-start gap-3 sm:gap-4">
                    <div className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                      isReturn ? "bg-green-500/10" : "bg-destructive/10"
                    )}>
                      {isReturn ? (
                        <Undo2 className="h-5 w-5 text-green-500" />
                      ) : (
                        <ArrowDownLeft className="h-5 w-5 text-destructive" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 w-full space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="font-medium break-words min-w-0">
                            {log.items?.description || log.item_code}
                          </span>
                          <Badge
                            variant="secondary"
                            className={cn("shrink-0", isReturn && "bg-green-500/20 text-green-700 dark:text-green-400")}
                          >
                            {isReturn ? `+${log.quantity} returned` : `x${log.quantity}`}
                          </Badge>
                          {isReturn && (
                            <Badge variant="outline" className="shrink-0 border-green-500 text-green-600 dark:text-green-400">
                              <Undo2 className="h-3 w-3 mr-1" />
                              Return
                            </Badge>
                          )}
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
                          {log.profile?.full_name || "Unknown"}
                        </span>
                        <span className="flex items-center gap-1 break-words min-w-0">
                          <FolderKanban className="h-3 w-3 shrink-0" />
                          {log.projects?.project_name || "Unknown"}
                        </span>
                        {log.items?.category && (
                          <span className="text-xs bg-muted px-2 py-0.5 rounded">
                            {log.items.category}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {!isLoading && logs && (
        <PageNavigation
          totalItems={totalLogs}
          page={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          itemLabel="transactions"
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
