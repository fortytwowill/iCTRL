import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Mail, Clock, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import type { ScheduledReport } from "@/types/inventory";
import { toast } from "sonner";

// ponytail: inline hooks — scheduled report queries are simple, avoids cross-file coordination.
// Upgrade to useInventory.ts if reused elsewhere.

const REPORT_TYPES = [
  { value: "inventory_summary", label: "Inventory Summary" },
  { value: "low_stock", label: "Low Stock Alert" },
  { value: "transaction_log", label: "Transaction Log" },
] as const;

const FREQUENCIES = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
] as const;

function useScheduledReports() {
  return useQuery({
    queryKey: ["scheduled_reports"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scheduled_reports")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as ScheduledReport[];
    },
  });
}

interface CreateScheduledReportInput {
  report_type: ScheduledReport["report_type"];
  frequency: ScheduledReport["frequency"];
  email_recipients: string[];
}

function useCreateScheduledReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateScheduledReportInput) => {
      const { data: orgId, error: orgError } = await supabase.rpc(
        "get_current_organization_id"
      );
      if (orgError) throw orgError;
      if (!orgId) throw new Error("No organization found");

      const { data: user } = await supabase.auth.getUser();
      if (!user.data.user) throw new Error("Not authenticated");

      const { data, error } = await supabase
        .from("scheduled_reports")
        .insert({
          organization_id: orgId,
          user_id: user.data.user.id,
          report_type: input.report_type,
          frequency: input.frequency,
          email_recipients: input.email_recipients,
          is_active: true,
        })
        .select()
        .single();
      if (error) throw error;
      return data as ScheduledReport;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scheduled_reports"] });
      toast.success("Report schedule created");
    },
    onError: (err: Error) => toast.error(err.message),
  });
}

function useToggleScheduledReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from("scheduled_reports")
        .update({ is_active })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scheduled_reports"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });
}

function useDeleteScheduledReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("scheduled_reports")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["scheduled_reports"] });
      toast.success("Report schedule deleted");
    },
    onError: (err: Error) => toast.error(err.message),
  });
}

// Named helpers kept: lookup-with-fallback is a non-obvious formula that benefits from
// a stable name at multiple call sites. Inlining would duplicate the find+?? pattern.
function formatReportType(type: ScheduledReport["report_type"]): string {
  return REPORT_TYPES.find((r) => r.value === type)?.label ?? type;
}

function formatFrequency(freq: ScheduledReport["frequency"]): string {
  return FREQUENCIES.find((f) => f.value === freq)?.label ?? freq;
}

export default function ScheduledReports() {
  const { data: reports, isLoading } = useScheduledReports();
  const createReport = useCreateScheduledReport();
  const toggleReport = useToggleScheduledReport();
  const deleteReport = useDeleteScheduledReport();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [formType, setFormType] = useState<ScheduledReport["report_type"]>("inventory_summary");
  const [formFreq, setFormFreq] = useState<ScheduledReport["frequency"]>("daily");
  const [formEmails, setFormEmails] = useState("");

  function handleCreate() {
    const emails = formEmails
      .split(",")
      .map((e) => e.trim())
 const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
 const invalidEmails = emails.filter(e => !emailRegex.test(e));
    if (emails.length === 0) {
      toast.error("Enter at least one email recipient");
      return;
    }
    createReport.mutate(
      { report_type: formType, frequency: formFreq, email_recipients: emails },
      {
        onSuccess: () => {
          setDialogOpen(false);
          setFormEmails("");
          setFormType("inventory_summary");
          setFormFreq("daily");
        },
      }
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Scheduled Reports</h1>
          <p className="text-muted-foreground">
            Configure automated report delivery to your team.
          </p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Add Report
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Report Schedules
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : !reports || reports.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No scheduled reports yet. Click &quot;Add Report&quot; to create one.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Report Type</TableHead>
                  <TableHead>Frequency</TableHead>
                  <TableHead>Recipients</TableHead>
                  <TableHead>Last Run</TableHead>
                  <TableHead className="w-[80px]">Active</TableHead>
                  <TableHead className="w-[60px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {reports.map((report) => (
                  <TableRow key={report.id}>
                    <TableCell className="font-medium">
                      {formatReportType(report.report_type)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="flex w-fit items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatFrequency(report.frequency)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {report.email_recipients.map((email, i) => (
                          <Badge key={i} variant="secondary" className="text-xs">
                            <Mail className="mr-1 h-3 w-3" />
                            {email}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {report.last_run_at
                        ? new Date(report.last_run_at).toLocaleDateString()
                        : "Never"}
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={report.is_active}
                        onCheckedChange={(checked) =>
                          toggleReport.mutate({ id: report.id, is_active: checked })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteReport.mutate(report.id)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Scheduled Report</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="report-type">Report Type</Label>
              <Select
                value={formType}
                onValueChange={(v) => setFormType(v as ScheduledReport["report_type"])}
              >
                <SelectTrigger id="report-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_TYPES.map((rt) => (
                    <SelectItem key={rt.value} value={rt.value}>
                      {rt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="frequency">Frequency</Label>
              <Select
                value={formFreq}
                onValueChange={(v) => setFormFreq(v as ScheduledReport["frequency"])}
              >
                <SelectTrigger id="frequency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREQUENCIES.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="emails">Email Recipients</Label>
              <Input
                id="emails"
                placeholder="admin@example.com, manager@example.com"
                value={formEmails}
                onChange={(e) => setFormEmails(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Separate multiple emails with commas.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={createReport.isPending}>
                {createReport.isPending ? "Creating…" : "Create Schedule"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}