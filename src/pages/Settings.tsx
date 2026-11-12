import { useState, useEffect } from "react";
import { Settings as SettingsIcon, Save, Building2 } from "lucide-react";
import { Button, Card, TextInput, Text, Title, Stack, Group, Skeleton, NumberInput } from "@mantine/core";
import { useABCThresholds, useUpdateABCThresholds, useProjectLabel, useUpdateProjectLabel } from "@/hooks/useInventory";
import { ABCThresholds, DEFAULT_ABC_THRESHOLDS } from "@/types/inventory";
import UserManagement from "@/components/UserManagement";
import { useCanAdministerOrg } from "@/hooks/useCanWrite";

/**
 * The rule the three ABC thresholds have to satisfy, or null when they do.
 *
 * Each value is the percentage of optimal inventory at which an item of that
 * class is flagged low (`isLowStock` in src/types/inventory.ts), so a higher
 * percentage flags sooner. A-class lines are the few high-value ones, watched
 * most closely and run on the smallest cushion, which is why the shipped
 * defaults rise 10/15/20 from A to C.
 *
 * The inputs declared `min={1} max={100}` and nothing else, so `A=90, B=50,
 * C=5` saved happily and every A-class item then read as low below 90% of
 * optimal. The ordering is therefore checked here as well, and equal
 * percentages are left alone: three of the same number is a deliberate single
 * policy, not an inversion.
 *
 * `POST /api/settings/abc-thresholds` applies the same bounds and the same
 * ordering, because a disabled button is not a validation.
 */
const MIN_THRESHOLD_PERCENT = 1;
const MAX_THRESHOLD_PERCENT = 100;

export function describeThresholdProblem(thresholds: ABCThresholds): string | null {
  for (const curve of ["A", "B", "C"] as const) {
    const value = thresholds[curve];
    if (
      !Number.isFinite(value) ||
      value < MIN_THRESHOLD_PERCENT ||
      value > MAX_THRESHOLD_PERCENT
    ) {
      return `Threshold ${curve} must be between ${MIN_THRESHOLD_PERCENT}% and ${MAX_THRESHOLD_PERCENT}%.`;
    }
  }

  if (thresholds.A > thresholds.B) {
    return `Threshold A (${thresholds.A}%) must not be higher than B (${thresholds.B}%): an A-class item runs on the tightest cushion.`;
  }
  if (thresholds.B > thresholds.C) {
    return `Threshold B (${thresholds.B}%) must not be higher than C (${thresholds.C}%): a C-class item carries the widest cushion.`;
  }

  return null;
}

/** Company setup. Platform operations (mail, SMS, alerts, AI) live on Configurations. */
export default function Settings() {
  const { data: thresholds, isLoading: thresholdsLoading } = useABCThresholds();
  const { data: projectLabel, isLoading: labelLoading } = useProjectLabel();
  const updateThresholds = useUpdateABCThresholds();
  const updateProjectLabel = useUpdateProjectLabel();
  
  const [formData, setFormData] = useState<ABCThresholds>(DEFAULT_ABC_THRESHOLDS);
  
  const [labelValue, setLabelValue] = useState("Projects");

  useEffect(() => {
    if (thresholds) {
      setFormData(thresholds);
    }
  }, [thresholds]);
  
  useEffect(() => {
    if (projectLabel) {
      setLabelValue(projectLabel);
    }
  }, [projectLabel]);

  // Organisation configuration is administrator-only on the server.
  const { canAdminister } = useCanAdministerOrg();

  const thresholdProblem = describeThresholdProblem(formData);

  const handleSaveThresholds = () => {
    if (thresholdProblem) return;
    updateThresholds.mutate(formData);
  };
  
  const handleSaveLabel = () => {
    updateProjectLabel.mutate(labelValue);
  };

  const abcInfo = [
    {
      curve: 'A' as const,
      name: 'Category A',
      description: 'High-value, critical items. Typically 10-20% of items representing 70-80% of value.',
      color: 'red',
    },
    {
      curve: 'B' as const,
      name: 'Category B',
      description: 'Medium-value items. Typically 30% of items representing 15-25% of value.',
      color: 'orange',
    },
    {
      curve: 'C' as const,
      name: 'Category C',
      description: 'Low-value, high-volume items. Typically 50% of items representing 5% of value.',
      color: 'gray',
    },
  ];

  const isLoading = thresholdsLoading || labelLoading;

  return (
    <Stack gap="xl">
      <Title order={2}>Management</Title>

      {/* Custom Settings */}
      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <Building2 size={20} />
            <Text fw={600}>Custom Settings</Text>
          </Group>
        </Card.Section>
        <Stack gap="md" p="md">
          {isLoading ? (
            <Skeleton height={60} />
          ) : (
            <div>
              <TextInput
                label="Label"
                description='Rename "Projects" to better fit your workflow (e.g., "Departments", "Teams", "Locations")'
                value={labelValue}
                onChange={(e) => setLabelValue(e.currentTarget.value)}
                placeholder="Projects"
                maw={320}
                mb="md"
              />
              <Button 
                onClick={handleSaveLabel} 
                disabled={updateProjectLabel.isPending || labelValue === projectLabel || !canAdminister}
                leftSection={<Save size={16} />}
              >
                {updateProjectLabel.isPending ? "Saving..." : "Save"}
              </Button>
            </div>
          )}
        </Stack>
      </Card>

      {/* ABC Thresholds */}
      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <SettingsIcon size={20} />
            <Text fw={600}>ABC Curve Thresholds</Text>
          </Group>
          <Text size="sm" c="dimmed" mt={4}>
            Set the percentage of optimal inventory at which items are flagged as "Low Stock" based on their ABC classification.
          </Text>
        </Card.Section>
        <Stack gap="md" p="md">
          {isLoading ? (
            <Stack gap="md">
              <Skeleton height={80} />
              <Skeleton height={80} />
              <Skeleton height={80} />
            </Stack>
          ) : (
            <>
              {abcInfo.map((info) => (
                <Card key={info.curve} withBorder padding="md" bg={`var(--mantine-color-${info.color}-light)`}>
                  <Text fw={600} c={info.color}>{info.name}</Text>
                  <Text size="sm" c="dimmed" mb="sm">{info.description}</Text>
                  <NumberInput
                    label="Low Stock Threshold (%)"
                    min={1}
                    max={100}
                    value={formData[info.curve]}
                    onChange={(val) =>
                      setFormData((f) => ({
                        ...f,
                        [info.curve]: typeof val === 'number' ? val : 0,
                      }))
                    }
                    w={120}
                    suffix="%"
                  />
                </Card>
              ))}

              {thresholdProblem && (
                <Text size="sm" c="red">{thresholdProblem}</Text>
              )}
              <Group justify="flex-end" pt="md">
                <Button
                  onClick={handleSaveThresholds}
                  disabled={updateThresholds.isPending || !canAdminister || thresholdProblem !== null}
                  leftSection={<Save size={16} />}
                >
                  {updateThresholds.isPending ? "Saving..." : "Save Thresholds"}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      </Card>

      {/* Info Card */}
      <Card withBorder>
        <Card.Section withBorder p="md">
          <Text fw={600}>How ABC Analysis Works</Text>
        </Card.Section>
        <Stack gap="sm" p="md">
          <Text size="sm" c="dimmed">
            ABC analysis is an inventory categorization method that divides items into three categories:
          </Text>
          <ul style={{ paddingLeft: 20 }}>
            <li><Text component="span" size="sm" c="red" fw={600}>A-items:</Text> <Text component="span" size="sm" c="dimmed">Very important items that require tight control and frequent attention.</Text></li>
            <li><Text component="span" size="sm" c="orange" fw={600}>B-items:</Text> <Text component="span" size="sm" c="dimmed">Important items with moderate control needs.</Text></li>
            <li><Text component="span" size="sm" fw={600}>C-items:</Text> <Text component="span" size="sm" c="dimmed">Less important items with simpler controls.</Text></li>
          </ul>
        </Stack>
      </Card>

      {/* User Management */}
      <UserManagement />
    </Stack>
  );
}
