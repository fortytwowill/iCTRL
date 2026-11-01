import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Mail, Clock, FileText } from "lucide-react";
import { Button, Card, TextInput, Select, Table, Badge, Skeleton, Switch, Modal, Text, Group, Stack } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { supabase } from "@/integrations/supabase/client";
import type { ScheduledReport } from "@/types/inventory";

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
      notifications.show({ title: "Success", message: "Report schedule created", color: "green" });
    },
    onError: (err: Error) => notifications.show({ title: "Error", message: err.message, color: "red" }),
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
    onError: (err: Error) => notifications.show({ title: "Error", message: err.message, color: "red" }),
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
      notifications.show({ title: "Success", message: "Report schedule deleted", color: "green" });
    },
    onError: (err: Error) => notifications.show({ title: "Error", message: err.message, color: "red" }),
  });
}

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
      .filter((e) => e.length > 0);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmails = emails.filter(e => !emailRegex.test(e));
    if (emails.length === 0) {
      notifications.show({ title: "Error", message: "Enter at least one email recipient", color: "red" });
      return;
    }
    if (invalidEmails.length > 0) {
      notifications.show({ title: "Error", message: `Invalid email format: ${invalidEmails.join(", ")}`, color: "red" });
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
    <Stack gap="lg">
      <Group justify="space-between" align="center" wrap="wrap" gap="md">
        <div>
          <Text size="xl" fw={700}>Scheduled Reports</Text>
          <Text size="sm" c="dimmed">
            Configure automated report delivery to your team.
          </Text>
        </div>
        <Button onClick={() => setDialogOpen(true)} leftSection={<Plus size={16} />}>
          Add Report
        </Button>
      </Group>

      <Card withBorder padding="md">
        <Stack gap="md">
          <Text size="lg" fw={500} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileText size={20} />
            Report Schedules
          </Text>
          
          {isLoading ? (
            <Stack gap="sm">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} height={48} />
              ))}
            </Stack>
          ) : !reports || reports.length === 0 ? (
            <Text c="dimmed" py="xl" ta="center">
              No scheduled reports yet. Click "Add Report" to create one.
            </Text>
          ) : (
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Report Type</Table.Th>
                  <Table.Th>Frequency</Table.Th>
                  <Table.Th>Recipients</Table.Th>
                  <Table.Th>Last Run</Table.Th>
                  <Table.Th style={{ width: 80 }}>Active</Table.Th>
                  <Table.Th style={{ width: 60 }} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {reports.map((report) => (
                  <Table.Tr key={report.id}>
                    <Table.Td fw={500}>
                      {formatReportType(report.report_type)}
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="outline" leftSection={<Clock size={12} />}>
                        {formatFrequency(report.frequency)}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="wrap">
                        {report.email_recipients.map((email, i) => (
                          <Badge key={i} variant="light" size="xs" leftSection={<Mail size={12} />}>
                            {email}
                          </Badge>
                        ))}
                      </Group>
                    </Table.Td>
                    <Table.Td c="dimmed" style={{ fontSize: 14 }}>
                      {report.last_run_at
                        ? new Date(report.last_run_at).toLocaleDateString()
                        : "Never"}
                    </Table.Td>
                    <Table.Td>
                      <Switch
                        checked={report.is_active}
                        onChange={(e) =>
                          toggleReport.mutate({ id: report.id, is_active: e.currentTarget.checked })
                        }
                      />
                    </Table.Td>
                    <Table.Td>
                      <Button
                        variant="subtle"
                        color="red"
                        size="compact-sm"
                        onClick={() => deleteReport.mutate(report.id)}
                      >
                        <Trash2 size={16} />
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Stack>
      </Card>

      <Modal opened={dialogOpen} onClose={() => setDialogOpen(false)} title="Add Scheduled Report">
        <Stack gap="md" py="sm">
          <Select
            label="Report Type"
            value={formType}
            onChange={(v) => setFormType((v as ScheduledReport["report_type"]) || "inventory_summary")}
            data={REPORT_TYPES.map((rt) => ({ value: rt.value, label: rt.label }))}
          />

          <Select
            label="Frequency"
            value={formFreq}
            onChange={(v) => setFormFreq((v as ScheduledReport["frequency"]) || "daily")}
            data={FREQUENCIES.map((f) => ({ value: f.value, label: f.label }))}
          />

          <TextInput
            label="Email Recipients"
            placeholder="admin@example.com, manager@example.com"
            value={formEmails}
            onChange={(e) => setFormEmails(e.target.value)}
            description="Separate multiple emails with commas."
          />

          <Group justify="flex-end" gap="sm" mt="md">
            <Button variant="default" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={createReport.isPending}>
              {createReport.isPending ? "Creating…" : "Create Schedule"}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}