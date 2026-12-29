import { useState } from "react";
import { Card, Group, NumberInput, Stack, Text, TextInput, Title } from "@mantine/core";
import { Building2, Settings as SettingsIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ABC_COLORS } from "@/components/common/AbcBadge";
import { SaveButton, SettingsCard } from "@/components/settings/SettingsCard";
import { useSavedFlash } from "@/hooks/useSavedFlash";
import UserManagement from "@/components/UserManagement";
import { useAuth } from "@/contexts/AuthContext";
import {
  useABCThresholds,
  useProjectLabel,
  useUpdateABCThresholds,
  useUpdateProjectLabel,
} from "@/hooks/useOrgSettings";
import { TEXT_LIMITS } from "@shared/limits";
import {
  MAX_THRESHOLD_PERCENT,
  MIN_THRESHOLD_PERCENT,
  thresholdsProblem,
  type AbcThresholds,
} from "@shared/stock";

/** Company setup. Platform operations (mail, SMS, alerts, AI) live on Configurations. */
export default function Settings() {
  const { t } = useTranslation();
  const labelQuery = useProjectLabel();
  const labelLoaded = !labelQuery.isLoading && !labelQuery.isError;
  const thresholdsQuery = useABCThresholds();

  return (
    <Stack gap="xl">
      <Title order={1} size="h2">{t("settings.title")}</Title>

      <SettingsCard
        icon={Building2}
        title={t("settings.customSettings")}
        // The label always has a default, so a failed load must not count as loaded.
        query={{ ...labelQuery, data: labelLoaded ? labelQuery.data : undefined }}
      >
        {(label) => <ProjectLabelForm label={label} />}
      </SettingsCard>

      <SettingsCard
        icon={SettingsIcon}
        title={t("settings.abcThresholdsTitle")}
        description={t("settings.abcThresholdsDescription")}
        query={thresholdsQuery}
      >
        {(thresholds) => <ThresholdsForm stored={thresholds} />}
      </SettingsCard>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Title order={2} size="h4">{t("settings.howAbcWorks")}</Title>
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

      <UserManagement embedded />
    </Stack>
  );
}

function ProjectLabelForm({ label }: { label: string }) {
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const updateProjectLabel = useUpdateProjectLabel();
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, flash] = useSavedFlash();
  const value = draft ?? label;

  return (
    <div>
      <TextInput
        label={t("settings.label")}
        description={t("settings.labelDescription")}
        value={value}
        onChange={(e) => setDraft(e.currentTarget.value)}
        placeholder={t("settings.labelPlaceholder")}
        maxLength={TEXT_LIMITS.name}
        maw={320}
        mb="md"
      />
      <SaveButton
        saved={saved}
        onClick={() =>
          updateProjectLabel.mutate(value.trim(), {
            onSuccess: () => {
              setDraft(null);
              flash();
            },
          })
        }
        loading={updateProjectLabel.isPending}
        disabled={value === label || !isAdmin}
      >
        {t("misc.save")}
      </SaveButton>
    </div>
  );
}

function ThresholdsForm({ stored }: { stored: AbcThresholds }) {
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const updateThresholds = useUpdateABCThresholds();
  const [draft, setDraft] = useState<AbcThresholds | null>(null);
  const [saved, flash] = useSavedFlash();
  const thresholds = draft ?? stored;

  const problem = thresholdsProblem(thresholds);
  const { A: a, B: b, C: c } = thresholds;
  const problemText =
    problem &&
    (problem.code === "range"
      ? t("settings.thresholdRangeProblem", {
          curve: problem.curve,
          min: MIN_THRESHOLD_PERCENT,
          max: MAX_THRESHOLD_PERCENT,
        })
      : problem.lower === "A"
        ? t("settings.thresholdABProblem", { a, b })
        : t("settings.thresholdBCProblem", { b, c }));

  return (
    <>
      {(["A", "B", "C"] as const).map((curve) => (
        <Card key={curve} withBorder padding="md" bg={`var(--mantine-color-${ABC_COLORS[curve]}-light)`}>
          <Text fw={600} c={ABC_COLORS[curve]}>
            {t(`settings.category${curve}`)}
          </Text>
          <Text size="sm" c="dimmed" mb="sm">
            {t(`settings.category${curve}Description`)}
          </Text>
          <NumberInput
            label={t("settings.lowStockThreshold")}
            min={MIN_THRESHOLD_PERCENT}
            max={MAX_THRESHOLD_PERCENT}
            value={thresholds[curve]}
            onChange={(value) =>
              setDraft((current) => ({ ...(current ?? stored), [curve]: typeof value === "number" ? value : 0 }))
            }
            w={120}
            suffix="%"
          />
        </Card>
      ))}

      {problemText && (
        <Text size="sm" c="red">
          {problemText}
        </Text>
      )}
      <Group justify="flex-end" pt="md">
        <SaveButton
          saved={saved}
          onClick={() =>
            updateThresholds.mutate(thresholds, {
              onSuccess: () => {
                setDraft(null);
                flash();
              },
            })
          }
          loading={updateThresholds.isPending}
          disabled={!isAdmin || problem !== null}
        >
          {t("settings.saveThresholds")}
        </SaveButton>
      </Group>
    </>
  );
}
