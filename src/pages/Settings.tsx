import { useState, useEffect } from "react";
import { Settings as SettingsIcon, Save, Building2 } from "lucide-react";
import { Button, Card, TextInput, Text, Title, Stack, Group, Skeleton, NumberInput } from "@mantine/core";
import {
  useABCThresholds,
  useUpdateABCThresholds,
  useProjectLabel,
  useUpdateProjectLabel,
} from "@/hooks/useInventory";
import { ABCThresholds, DEFAULT_ABC_THRESHOLDS } from "@/types/inventory";
import { useTranslation } from "react-i18next";
import UserManagement from "@/components/UserManagement";
import { useCanAdministerOrg } from "@/hooks/useCanWrite";
import i18n from "@/i18n";

type Translate = (key: string, options?: Record<string, string | number>) => string;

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

export function describeThresholdProblem(
  thresholds: ABCThresholds,
  translate: Translate = (key, options) => i18n.t(key, options),
): string | null {
  for (const curve of ["A", "B", "C"] as const) {
    const value = thresholds[curve];
    if (!Number.isFinite(value) || value < MIN_THRESHOLD_PERCENT || value > MAX_THRESHOLD_PERCENT) {
      return translate("settings.thresholdRangeProblem", {
        curve,
        min: MIN_THRESHOLD_PERCENT,
        max: MAX_THRESHOLD_PERCENT,
      });
    }
  }

  if (thresholds.A > thresholds.B) {
    return translate("settings.thresholdABProblem", { a: thresholds.A, b: thresholds.B });
  }
  if (thresholds.B > thresholds.C) {
    return translate("settings.thresholdBCProblem", { b: thresholds.B, c: thresholds.C });
  }

  return null;
}

/** Company setup. Platform operations (mail, SMS, alerts, AI) live on Configurations. */
export default function Settings() {
  const { t } = useTranslation();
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

  const thresholdProblem = describeThresholdProblem(formData, (key, options) => t(key, options));

  const handleSaveThresholds = () => {
    if (thresholdProblem) return;
    updateThresholds.mutate(formData);
  };

  const handleSaveLabel = () => {
    updateProjectLabel.mutate(labelValue);
  };

  const abcInfo = [
    {
      curve: "A" as const,
      name: t("settings.categoryA"),
      description: t("settings.categoryADescription"),
      color: "red",
    },
    {
      curve: "B" as const,
      name: t("settings.categoryB"),
      description: t("settings.categoryBDescription"),
      color: "orange",
    },
    {
      curve: "C" as const,
      name: t("settings.categoryC"),
      description: t("settings.categoryCDescription"),
      color: "gray",
    },
  ];

  const isLoading = thresholdsLoading || labelLoading;

  return (
    <Stack gap="xl">
      <Title order={2}>{t("settings.title")}</Title>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <Building2 size={20} />
            <Text fw={600}>{t("settings.customSettings")}</Text>
          </Group>
        </Card.Section>
        <Stack gap="md" p="md">
          {isLoading ? (
            <Skeleton height={60} />
          ) : (
            <div>
              <TextInput
                label={t("settings.label")}
                description={t("settings.labelDescription")}
                value={labelValue}
                onChange={(e) => setLabelValue(e.currentTarget.value)}
                placeholder={t("settings.labelPlaceholder")}
                maw={320}
                mb="md"
              />
              <Button
                onClick={handleSaveLabel}
                loading={updateProjectLabel.isPending}
                disabled={updateProjectLabel.isPending || labelValue === projectLabel || !canAdminister}
                leftSection={<Save size={16} />}
              >
                {t("misc.save")}
              </Button>
            </div>
          )}
        </Stack>
      </Card>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <SettingsIcon size={20} />
            <Text fw={600}>{t("settings.abcThresholdsTitle")}</Text>
          </Group>
          <Text size="sm" c="dimmed" mt={4}>
            {t("settings.abcThresholdsDescription")}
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
                <Card
                  key={info.curve}
                  withBorder
                  padding="md"
                  bg={`var(--mantine-color-${info.color}-light)`}
                >
                  <Text fw={600} c={info.color}>
                    {info.name}
                  </Text>
                  <Text size="sm" c="dimmed" mb="sm">
                    {info.description}
                  </Text>
                  <NumberInput
                    label={t("settings.lowStockThreshold")}
                    min={1}
                    max={100}
                    value={formData[info.curve]}
                    onChange={(val) =>
                      setFormData((f) => ({
                        ...f,
                        [info.curve]: typeof val === "number" ? val : 0,
                      }))
                    }
                    w={120}
                    suffix="%"
                  />
                </Card>
              ))}

              {thresholdProblem && (
                <Text size="sm" c="red">
                  {thresholdProblem}
                </Text>
              )}
              <Group justify="flex-end" pt="md">
                <Button
                  onClick={handleSaveThresholds}
                  loading={updateThresholds.isPending}
                  disabled={updateThresholds.isPending || !canAdminister || thresholdProblem !== null}
                  leftSection={<Save size={16} />}
                >
                  {t("settings.saveThresholds")}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      </Card>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Text fw={600}>{t("settings.howAbcWorks")}</Text>
        </Card.Section>
        <Stack gap="sm" p="md">
          <Text size="sm" c="dimmed">
            {t("settings.abcIntro")}
          </Text>
          <ul style={{ paddingLeft: 20 }}>
            <li>
              <Text component="span" size="sm" c="red" fw={600}>
                {t("settings.aItems")}
              </Text>{" "}
              <Text component="span" size="sm" c="dimmed">
                {t("settings.aItemsDescription")}
              </Text>
            </li>
            <li>
              <Text component="span" size="sm" c="orange" fw={600}>
                {t("settings.bItems")}
              </Text>{" "}
              <Text component="span" size="sm" c="dimmed">
                {t("settings.bItemsDescription")}
              </Text>
            </li>
            <li>
              <Text component="span" size="sm" fw={600}>
                {t("settings.cItems")}
              </Text>{" "}
              <Text component="span" size="sm" c="dimmed">
                {t("settings.cItemsDescription")}
              </Text>
            </li>
          </ul>
        </Stack>
      </Card>

      <UserManagement />
    </Stack>
  );
}
