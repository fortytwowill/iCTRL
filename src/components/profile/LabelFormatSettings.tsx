import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Save, ScanLine, Settings } from "lucide-react";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import {
  Card,
  Button,
  TextInput,
  Select,
  Group,
  Stack,
  Flex,
  Text,
  SimpleGrid,
  Box,
  Divider,
  Alert,
  UnstyledButton,
} from "@mantine/core";
import motionClasses from "@/components/ui/motion.module.css";
import { useAuth, LabelFormatConfig } from "@/contexts/AuthContext";

export const PREDEFINED_FORMATS: LabelFormatConfig[] = [
  {
    id: "5160",
    name: "Avery 5160",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 2.625, height: 1 },
    grid: { columns: 3, rows: 10 },
    margins: { top: 0.5, bottom: 0.5, left: 0.1875, right: 0.1875 },
    gap: { horizontal: 0.125, vertical: 0 },
  },
  {
    id: "5163",
    name: "Avery 5163",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 4, height: 2 },
    grid: { columns: 2, rows: 5 },
    margins: { top: 0.5, bottom: 0.5, left: 0.156, right: 0.156 },
    gap: { horizontal: 0.188, vertical: 0 },
  },
  {
    id: "5167",
    name: "Avery 5167",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 1.75, height: 0.5 },
    grid: { columns: 4, rows: 20 },
    margins: { top: 0.5, bottom: 0.5, left: 0.3, right: 0.3 },
    gap: { horizontal: 0.3, vertical: 0 },
  },
  {
    id: "5164",
    name: "Avery 5164",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 4, height: 3.33 },
    grid: { columns: 2, rows: 3 },
    margins: { top: 0.5, bottom: 0.5, left: 0.156, right: 0.156 },
    gap: { horizontal: 0.188, vertical: 0 },
  },
  {
    id: "L7160",
    name: "Avery L7160",
    unit: "mm",
    sheet: { width: 210, height: 297 },
    label: { width: 63.5, height: 38.1 },
    grid: { columns: 3, rows: 7 },
    margins: { top: 15.1, bottom: 15.1, left: 7.2, right: 7.2 },
    gap: { horizontal: 2.5, vertical: 0 },
  },
];

const DEFAULT_CUSTOM_FORMAT: LabelFormatConfig = {
  id: "custom",
  name: "Custom Format",
  unit: "in",
  sheet: { width: 8.5, height: 11 },
  label: { width: 2, height: 1 },
  grid: { columns: 4, rows: 10 },
  margins: { top: 0.5, bottom: 0.5, left: 0.25, right: 0.25 },
  gap: { horizontal: 0.1, vertical: 0.1 },
};

/**
 * Geometry validation for the custom format.
 *
 * The twelve inputs below are `TextInput`s, so every one of them holds a
 * string and the form passed them straight to the server: a saved format
 * arrived as
 * `{"sheet":{"width":"10","height":11},"grid":{"columns":"14","rows":"15"}}`,
 * mixing strings and numbers, while `-5` and `0` were accepted and persisted
 * as readily — `type="number"` only kept out non-numeric text. `useForm` had
 * neither `validate` nor `transformValues`, although `LabelFormatConfig`
 * declares numbers.
 *
 * The rules match `labelFormatSchema` in src/contexts/AuthContext.tsx and the
 * check on `PATCH /api/auth/profile`, so the form, the write path and the
 * reader agree: a sheet, a label and a grid must be positive, because none of
 * them can be printed at zero; a margin or a gap may be zero but not negative.
 */

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim();
  // `Number("")` is 0, so a cleared input would otherwise read as a legitimate
  // zero, which passes the margin rule and prints a sheet nobody asked for.
  return text === "" ? Number.NaN : Number(text);
}

function validatePositive(value: unknown, message: string): string | null {
  const parsed = toNumber(value);
  return Number.isFinite(parsed) && parsed > 0 ? null : message;
}

function validateNonNegative(value: unknown, message: string): string | null {
  const parsed = toNumber(value);
  return Number.isFinite(parsed) && parsed >= 0 ? null : message;
}

export default function LabelFormatSettings() {
  const { t } = useTranslation();
  const { profile, updateLabelFormat, isLoading } = useAuth();
  const validatePositiveT = (value: unknown) => validatePositive(value, t("profile.mustBePositive"));
  const validateNonNegativeT = (value: unknown) => validateNonNegative(value, t("profile.mustBeNonNegative"));
  const [selectedFormatId, setSelectedFormatId] = useState<string>("5160");
  const [isSaving, setIsSaving] = useState(false);

  const form = useForm<LabelFormatConfig>({
    initialValues: DEFAULT_CUSTOM_FORMAT,
    validate: {
      sheet: { width: validatePositiveT, height: validatePositiveT },
      label: { width: validatePositiveT, height: validatePositiveT },
      grid: { columns: validatePositiveT, rows: validatePositiveT },
      margins: {
        top: validateNonNegativeT,
        bottom: validateNonNegativeT,
        left: validateNonNegativeT,
        right: validateNonNegativeT,
      },
      gap: { horizontal: validateNonNegativeT, vertical: validateNonNegativeT },
    },
    // Applied on submit, after validation has passed, so every field here is a
    // finite number in a string's clothing.
    transformValues: (values) => ({
      ...values,
      sheet: { width: toNumber(values.sheet.width), height: toNumber(values.sheet.height) },
      label: { width: toNumber(values.label.width), height: toNumber(values.label.height) },
      grid: { columns: toNumber(values.grid.columns), rows: toNumber(values.grid.rows) },
      margins: {
        top: toNumber(values.margins.top),
        bottom: toNumber(values.margins.bottom),
        left: toNumber(values.margins.left),
        right: toNumber(values.margins.right),
      },
      gap: {
        horizontal: toNumber(values.gap.horizontal),
        vertical: toNumber(values.gap.vertical),
      },
    }),
  });

  // Through toNumber, so a half-typed geometry reads as 1 label per sheet rather
  // than as "NaN" in the Alert below.
  const watchCols = toNumber(form.getValues().grid.columns) || 1;
  const watchRows = toNumber(form.getValues().grid.rows) || 1;

  useEffect(() => {
    if (profile && profile.labelFormat && profile.labelFormat.id) {
      setSelectedFormatId(profile.labelFormat.id);
      if (profile.labelFormat.id === "custom") {
        form.setValues(profile.labelFormat);
      }
    }
  }, [profile]);

  const handleFormatSelect = (id: string | null) => {
    if (!id) return;
    setSelectedFormatId(id);
    if (id !== "custom") {
      const predefined = PREDEFINED_FORMATS.find((f) => f.id === id);
      if (predefined) {
        form.setValues(predefined);
      }
    }
  };

  const onSubmit = async (data: LabelFormatConfig) => {
    setIsSaving(true);
    try {
      let formatToSave: LabelFormatConfig;
      if (selectedFormatId === "custom") {
        formatToSave = {
          ...data,
          id: "custom",
          name: "Custom Format",
        };
      } else {
        const predefined = PREDEFINED_FORMATS.find((f) => f.id === selectedFormatId);
        if (!predefined) throw new Error(t("profile.formatNotFound"));
        formatToSave = predefined;
      }

      const { error } = await updateLabelFormat(formatToSave);
      if (error) throw error;
      notifications.show({
        title: t("nav.success"),
        message: t("profile.labelFormatSaved"),
        color: "green",
      });
    } catch (error) {
      notifications.show({
        title: t("nav.error"),
        message: error instanceof Error && error.message ? error.message : t("profile.labelFormatSaveFailed"),
        color: "red",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return null;

  return (
    <Card variant="glass">
      <Stack gap="xs" mb="md">
        <Group gap="xs">
          <Settings size={20} style={{ color: "var(--mantine-color-blue-filled)" }} />
          <Text fw={600} size="lg">
            {t("profile.labelFormatTitle")}
          </Text>
        </Group>
      </Stack>
      <Stack gap="lg">
        <SimpleGrid cols={{ base: 2, md: 3 }} spacing="md">
          {PREDEFINED_FORMATS.map((format) => (
            <UnstyledButton
              key={format.id}
              onClick={() => handleFormatSelect(format.id)}
              aria-pressed={selectedFormatId === format.id}
              p="md"
              className={motionClasses.hoverCard}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "var(--mantine-spacing-sm)",
                borderRadius: "var(--mantine-radius-md)",
                border: `2px solid ${
                  selectedFormatId === format.id
                    ? "var(--mantine-color-blue-filled)"
                    : "var(--mantine-color-default-border)"
                }`,
                backgroundColor:
                  selectedFormatId === format.id ? "var(--mantine-color-blue-light)" : undefined,
              }}
            >
              <Box
                style={{
                  width: 64,
                  height: 80,
                  backgroundColor: "var(--mantine-color-body)",
                  border: "1px solid var(--mantine-color-default-border)",
                  borderRadius: "var(--mantine-radius-sm)",
                  boxShadow: "var(--mantine-shadow-xs)",
                  padding: 4,
                  display: "grid",
                  gap: "1px",
                  gridTemplateColumns: `repeat(${format.grid.columns}, 1fr)`,
                  gridTemplateRows: `repeat(${format.grid.rows}, 1fr)`,
                }}
              >
                {Array.from({
                  length: format.grid.columns * format.grid.rows,
                }).map((_, i) => (
                  <Box
                    key={i}
                    style={{
                      backgroundColor: "var(--mantine-color-blue-light)",
                      borderRadius: "var(--mantine-radius-xs)",
                    }}
                  />
                ))}
              </Box>
              <Box ta="center">
                <Text fw={500} size="sm">
                  {format.name}
                </Text>
                <Text size="xs" c="dimmed">
                  {t("profile.labelsPerSheet", { count: format.grid.columns * format.grid.rows })}
                </Text>
              </Box>
            </UnstyledButton>
          ))}

          <UnstyledButton
            onClick={() => handleFormatSelect("custom")}
            aria-pressed={selectedFormatId === "custom"}
            p="md"
            className={motionClasses.hoverCard}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "var(--mantine-spacing-sm)",
              borderRadius: "var(--mantine-radius-md)",
              border: `2px solid ${
                selectedFormatId === "custom"
                  ? "var(--mantine-color-blue-filled)"
                  : "var(--mantine-color-default-border)"
              }`,
              backgroundColor: selectedFormatId === "custom" ? "var(--mantine-color-blue-light)" : undefined,
            }}
          >
            <Box
              style={{
                width: 64,
                height: 80,
                backgroundColor: "var(--mantine-color-body)",
                border: "1px dashed var(--mantine-color-blue-filled)",
                borderRadius: "var(--mantine-radius-sm)",
                boxShadow: "var(--mantine-shadow-xs)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--mantine-color-blue-filled)",
              }}
            >
              <Settings size={24} />
            </Box>
            <Box ta="center">
              <Text fw={500} size="sm">
                {t("profile.custom")}
              </Text>
              <Text size="xs" c="dimmed">
                {t("profile.defineYourOwn")}
              </Text>
            </Box>
          </UnstyledButton>
        </SimpleGrid>

        {selectedFormatId === "custom" && (
          <Stack
            gap="md"
            p="md"
            style={{
              borderRadius: "var(--mantine-radius-md)",
              border: "1px solid var(--mantine-color-default-border)",
              backgroundColor: "var(--mantine-color-gray-light)",
            }}
          >
            <Group justify="space-between" mb="md">
              <Text fw={500} size="sm">
                {t("profile.customDimensions")}
              </Text>
              <Group gap="xs">
                <Text size="xs">{t("profile.unit")}</Text>
                <Select
                  value={form.getValues().unit}
                  onChange={(val) => form.setFieldValue("unit", val as "mm" | "in")}
                  data={[
                    { value: "in", label: t("profile.inches") },
                    { value: "mm", label: t("profile.millimeters") },
                  ]}
                  w={96}
                />
              </Group>
            </Group>

            <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
              <TextInput
                label={t("profile.sheetWidth")}
                type="number"
                step="0.01"
                {...form.getInputProps("sheet.width")}
              />
              <TextInput
                label={t("profile.sheetHeight")}
                type="number"
                step="0.01"
                {...form.getInputProps("sheet.height")}
              />
              <TextInput
                label={t("profile.labelWidth")}
                type="number"
                step="0.01"
                {...form.getInputProps("label.width")}
              />
              <TextInput
                label={t("profile.labelHeight")}
                type="number"
                step="0.01"
                {...form.getInputProps("label.height")}
              />
              <TextInput label={t("profile.columns")} type="number" {...form.getInputProps("grid.columns")} />
              <TextInput label={t("profile.rows")} type="number" {...form.getInputProps("grid.rows")} />
              <TextInput
                label={t("profile.topMargin")}
                type="number"
                step="0.01"
                {...form.getInputProps("margins.top")}
              />
              <TextInput
                label={t("profile.bottomMargin")}
                type="number"
                step="0.01"
                {...form.getInputProps("margins.bottom")}
              />
              <TextInput
                label={t("profile.leftMargin")}
                type="number"
                step="0.01"
                {...form.getInputProps("margins.left")}
              />
              <TextInput
                label={t("profile.rightMargin")}
                type="number"
                step="0.01"
                {...form.getInputProps("margins.right")}
              />
              <TextInput
                label={t("profile.horizontalGap")}
                type="number"
                step="0.01"
                {...form.getInputProps("gap.horizontal")}
              />
              <TextInput
                label={t("profile.verticalGap")}
                type="number"
                step="0.01"
                {...form.getInputProps("gap.vertical")}
              />
            </SimpleGrid>

            <Alert variant="light" color="blue" style={{ display: "inline-block" }}>
              {t("profile.calculatedPerSheet", { count: watchCols * watchRows })}
            </Alert>
          </Stack>
        )}

        <Flex
          direction={{ base: "column", md: "row" }}
          gap="md"
          align="center"
          p="md"
          style={{
            borderRadius: "var(--mantine-radius-sm)",
            border: "1px solid var(--mantine-color-default-border)",
            backgroundColor: "var(--mantine-color-gray-light)",
          }}
        >
          <Stack flex={1} gap={2}>
            <Text fw={600} size="sm">
              {t("profile.overviewTitle")}
            </Text>
            <Text size="xs" c="dimmed" w={{ base: "90%", md: "100%" }}>
              {t("profile.overviewText")}
            </Text>
          </Stack>
          <Box
            p="xs"
            style={{
              width: 192,
              height: 96,
              flexShrink: 0,
              backgroundColor: "var(--mantine-color-body)",
              border: "1px solid var(--mantine-color-default-border)",
              boxShadow: "var(--mantine-shadow-xs)",
              display: "flex",
              alignItems: "center",
              gap: "var(--mantine-spacing-sm)",
              borderRadius: "var(--mantine-radius-sm)",
              overflow: "hidden",
            }}
          >
            <Box
              style={{
                width: 64,
                height: 64,
                flexShrink: 0,
                backgroundColor: "var(--mantine-color-gray-light)",
                borderRadius: "var(--mantine-radius-sm)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ScanLine size={32} style={{ color: "var(--mantine-color-dimmed)" }} />
            </Box>
            <Stack flex={1} justify="center" align="center" gap={2}>
              <Box
                h={12}
                w="75%"
                mb={4}
                style={{
                  backgroundColor: "var(--mantine-color-gray-light)",
                  borderRadius: "var(--mantine-radius-sm)",
                }}
              ></Box>
              <Box
                h={8}
                w="100%"
                style={{
                  backgroundColor: "var(--mantine-color-gray-light)",
                  borderRadius: "var(--mantine-radius-sm)",
                }}
              ></Box>
              <Box
                h={8}
                w="66.6667%"
                style={{
                  backgroundColor: "var(--mantine-color-gray-light)",
                  borderRadius: "var(--mantine-radius-sm)",
                }}
              ></Box>
            </Stack>
          </Box>
        </Flex>

        <Divider my="md" />
        <Group justify="end">
          {/* form.onSubmit builds a <form> submit handler, not a click handler, so
     invoke it instead of passing it through. Called with no event it still
     validates before running onSubmit. */}
          <Button
            onClick={() => form.onSubmit(onSubmit)()}
            loading={isSaving}
            leftSection={<Save size={16} />}
          >
            {t("profile.saveLabelSettings")}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
