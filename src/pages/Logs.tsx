import { useState } from "react";
import { format } from "date-fns";
import { Search, ArrowDownLeft, ArrowUpRight, Package, User, FolderKanban } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useTransactionLogs } from "@/hooks/useInventory";

export default function Logs() {
  const [search, setSearch] = useState("");
  const { data: logs, isLoading } = useTransactionLogs();

  const filteredLogs = logs?.filter(
    (log) =>
      log.item_code.toLowerCase().includes(search.toLowerCase()) ||
      log.personnel?.name.toLowerCase().includes(search.toLowerCase()) ||
      log.projects?.project_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold gradient-text">Transaction Logs</h1>
        <p className="text-muted-foreground">History of all checkouts</p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search by item, person, or project..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-10"
        />
      </div>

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
        ) : filteredLogs?.length === 0 ? (
          <Card className="glass-card">
            <CardContent className="py-12 text-center text-muted-foreground">
              {search ? "No transactions match your search" : "No transactions yet"}
            </CardContent>
          </Card>
        ) : (
          filteredLogs?.map((log) => (
            <Card key={log.id} className="glass-card hover:border-primary/30 transition-colors">
              <CardContent className="p-4">
                <div className="flex items-start gap-4">
                  {/* Icon */}
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <ArrowDownLeft className="h-5 w-5 text-primary" />
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium truncate">
                          {log.items?.description || log.item_code}
                        </span>
                        <Badge variant="secondary" className="shrink-0">
                          x{log.quantity}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {format(new Date(log.created_at), "MMM d, h:mm a")}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {log.personnel?.name || "Unknown"}
                      </span>
                      <span className="flex items-center gap-1">
                        <FolderKanban className="h-3 w-3" />
                        {log.projects?.project_name || "Unknown"}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
