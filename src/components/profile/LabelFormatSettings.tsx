import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Save, ScanLine, Settings } from "lucide-react";
import { useForm } from "@mantine/form";
import {
  Card,
  Button,
  TextInput,
  SegmentedControl,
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
import { useAuth } from "@/contexts/AuthContext";
import { DEFAULT_CUSTOM_FORMAT, PREDEFINED_FORMATS } from "@/lib/labels";
import { notifyError } from "@/lib/notify";
import { SaveButton } from "@/components/settings/SettingsCard";
import { useSavedFlash } from "@/hooks/useSavedFlash";
import { labelFormatSchema, type LabelFormat } from "@shared/label-format";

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

const DIMENSION_FIELDS: { path: string; labelKey: string; step?: string }[] = [
  { path: "sheet.width", labelKey: "profile.sheetWidth", step: "0.01" },
  { path: "sheet.height", labelKey: "profile.sheetHeight", step: "0.01" },
  { path: "label.width", labelKey: "profile.labelWidth", step: "0.01" },
  { path: "label.height", labelKey: "profile.labelHeight", step: "0.01" },
  { path: "grid.columns", labelKey: "profile.columns" },
  { path: "grid.rows", labelKey: "profile.rows" },
  { path: "margins.top", labelKey: "profile.topMargin", step: "0.01" },
  { path: "margins.bottom", labelKey: "profile.bottomMargin", step: "0.01" },
  { path: "margins.left", labelKey: "profile.leftMargin", step: "0.01" },
  { path: "margins.right", labelKey: "profile.rightMargin", step: "0.01" },
  { path: "gap.horizontal", labelKey: "profile.horizontalGap", step: "0.01" },
  { path: "gap.vertical", labelKey: "profile.verticalGap", step: "0.01" },
];

interface FormatTileProps {
  name: string;
  hint: string;
  selected: boolean;
  onSelect: () => void;
  previewStyle: CSSProperties;
  children: ReactNode;
}

function FormatTile({ name, hint, selected, onSelect, previewStyle, children }: FormatTileProps) {
  return (
    <UnstyledButton
      onClick={onSelect}
      aria-pressed={selected}
      p="md"
      className={motionClasses.hoverCard}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "var(--mantine-spacing-sm)",
        borderRadius: "var(--mantine-radius-md)",
        border: `2px solid ${selected ? "var(--mantine-color-blue-filled)" : "var(--mantine-color-default-border)"}`,
        backgroundColor: selected ? "var(--mantine-color-blue-light)" : undefined,
      }}
    >
      <Box
        style={{
          width: 64,
          height: 80,
          backgroundColor: "var(--mantine-color-body)",
          borderRadius: "var(--mantine-radius-sm)",
          boxShadow: "var(--mantine-shadow-xs)",
          ...previewStyle,
        }}
      >
        {children}
      </Box>
      <Box ta="center">
        <Text fw={500} size="sm">
          {name}
        </Text>
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      </Box>
    </UnstyledButton>
  );
}

export default function LabelFormatSettings() {
  const { t } = useTranslation();
  const { profile, updateLabelFormat, isLoading } = useAuth();
  const validatePositiveT = (value: unknown) => validatePositive(value, t("profile.mustBePositive"));
  const validateNonNegativeT = (value: unknown) => validateNonNegative(value, t("profile.mustBeNonNegative"));
  const [selectedFormatId, setSelectedFormatId] = useState<string>("5160");
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, flashSaved] = useSavedFlash();

  const form = useForm<LabelFormat>({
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
    transformValues: (values) => labelFormatSchema.parse(values),
  });

  // Through toNumber, so a half-typed geometry reads as 1 label per sheet rather
  // than as "NaN" in the Alert below.
  const watchCols = toNumber(form.getValues().grid.columns) || 1;
  const watchRows = toNumber(form.getValues().grid.rows) || 1;

  // Compared by content: saving the name replaces the profile, and must not reset this form.
  const saved = JSON.stringify(profile?.labelFormat ?? null);
  useEffect(() => {
    const format = JSON.parse(saved) as LabelFormat | null;
    if (!format?.id) return;
    setSelectedFormatId(format.id);
    if (format.id === "custom") form.setValues(format);
    // `form` is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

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

  const onSubmit = async (data: LabelFormat) => {
    setIsSaving(true);
    try {
      let formatToSave: LabelFormat;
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
      flashSaved();
    } catch (error) {
      notifyError(error instanceof Error && error.message ? error.message : t("profile.labelFormatSaveFailed"));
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
            <FormatTile
              key={format.id}
              name={format.name}
              hint={t("profile.labelsPerSheet", { count: format.grid.columns * format.grid.rows })}
              selected={selectedFormatId === format.id}
              onSelect={() => handleFormatSelect(format.id)}
              previewStyle={{
                border: "1px solid var(--mantine-color-default-border)",
                padding: 4,
                display: "grid",
                gap: "1px",
                gridTemplateColumns: `repeat(${format.grid.columns}, 1fr)`,
                gridTemplateRows: `repeat(${format.grid.rows}, 1fr)`,
              }}
            >
              {Array.from({ length: format.grid.columns * format.grid.rows }).map((_, i) => (
                <Box
                  key={i}
                  style={{
                    backgroundColor: "var(--mantine-color-blue-light)",
                    borderRadius: "var(--mantine-radius-xs)",
                  }}
                />
              ))}
            </FormatTile>
          ))}
          <FormatTile
            name={t("profile.custom")}
            hint={t("profile.defineYourOwn")}
            selected={selectedFormatId === "custom"}
            onSelect={() => handleFormatSelect("custom")}
            previewStyle={{
              border: "1px dashed var(--mantine-color-blue-filled)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--mantine-color-blue-filled)",
            }}
          >
            <Settings size={24} />
          </FormatTile>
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
                <SegmentedControl
                  size="xs"
                  aria-label={t("profile.unit")}
                  value={form.getValues().unit}
                  onChange={(val) => form.setFieldValue("unit", val as "mm" | "in")}
                  data={[
                    { value: "in", label: t("profile.inches") },
                    { value: "mm", label: t("profile.millimeters") },
                  ]}
                />
              </Group>
            </Group>

            <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
              {DIMENSION_FIELDS.map(({ path, labelKey, step }) => (
                <TextInput
                  key={path}
                  label={t(labelKey)}
                  type="number"
                  step={step}
                  {...form.getInputProps(path)}
                />
              ))}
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
          <SaveButton saved={justSaved} onClick={() => form.onSubmit(onSubmit)()} loading={isSaving}>
            {t("profile.saveLabelSettings")}
          </SaveButton>
        </Group>
      </Stack>
    </Card>
  );
}
