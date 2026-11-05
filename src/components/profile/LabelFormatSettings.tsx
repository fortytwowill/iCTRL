import { useEffect, useState } from "react";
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
 } from "@mantine/core";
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

export default function LabelFormatSettings() {
 const { profile, updateLabelFormat, isLoading } = useAuth();
 const [selectedFormatId, setSelectedFormatId] = useState<string>("5160");
 const [isSaving, setIsSaving] = useState(false);

 const form = useForm<LabelFormatConfig>({
 initialValues: DEFAULT_CUSTOM_FORMAT,
 });

 const watchCols = form.getValues().grid.columns || 1;
 const watchRows = form.getValues().grid.rows || 1;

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
 const predefined = PREDEFINED_FORMATS.find(
 (f) => f.id === selectedFormatId
 );
 if (!predefined) throw new Error("Format not found");
 formatToSave = predefined;
 }

 const { error } = await updateLabelFormat(formatToSave);
 if (error) throw error;
 notifications.show({
 title: "Success",
 message: "Label format saved successfully.",
 color: "green",
 });
 } catch (error) {
 notifications.show({
 title: "Error",
 message:
 error instanceof Error && error.message
 ? error.message
 : "Failed to save label format.",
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
 <Text fw={600} size="lg">Label Format Settings</Text>
 </Group>
 <Text size="sm" c="dimmed">
 Select or define the sheet format used for printing product labels (QR
 code, description, and SKU).
 </Text>
 </Stack>
 <Stack gap="lg">
 {/* Predefined formats grid */}
 <SimpleGrid cols={{ base: 2, md: 3 }} spacing="md">
 {PREDEFINED_FORMATS.map((format) => (
 <Stack
 key={format.id}
 onClick={() => handleFormatSelect(format.id)}
 align="center"
 gap="sm"
 p="md"
 style={{
 borderRadius: "var(--mantine-radius-md)",
 border: `2px solid ${
 selectedFormatId === format.id
 ? "var(--mantine-color-blue-filled)"
 : "var(--mantine-color-default-border)"
 }`,
 backgroundColor:
 selectedFormatId === format.id
 ? "var(--mantine-color-blue-light)"
 : undefined,
 cursor: "pointer",
 transition: "all 150ms",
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
 <Text fw={500} size="sm">{format.name}</Text>
 <Text size="xs" c="dimmed">
 {format.grid.columns * format.grid.rows} labels/sheet
 </Text>
 </Box>
 </Stack>
 ))}

 {/* Custom Format Option */}
 <Stack
 onClick={() => handleFormatSelect("custom")}
 align="center"
 gap="sm"
 p="md"
 style={{
 borderRadius: "var(--mantine-radius-md)",
 border: `2px solid ${
 selectedFormatId === "custom"
 ? "var(--mantine-color-blue-filled)"
 : "var(--mantine-color-default-border)"
 }`,
 backgroundColor:
 selectedFormatId === "custom"
 ? "var(--mantine-color-blue-light)"
 : undefined,
 cursor: "pointer",
 transition: "all 150ms",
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
 <Text fw={500} size="sm">Custom</Text>
 <Text size="xs" c="dimmed">Define your own</Text>
 </Box>
 </Stack>
 </SimpleGrid>

 {/* Custom Format Form Extender */}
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
 <Text fw={500} size="sm">Custom Format Dimensions</Text>
 <Group gap="xs">
 <Text size="xs">Unit:</Text>
 <Select
 value={form.getValues().unit}
 onChange={(val) => form.setFieldValue("unit", val as "mm" | "in")}
 data={[
 { value: "in", label: "Inches" },
 { value: "mm", label: "Millimeters" },
 ]}
 w={96}
 />
 </Group>
 </Group>

 <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
 <TextInput
 label="Sheet Width"
 type="number"
 step="0.01"
 {...form.getInputProps("sheet.width")}
 />
 <TextInput
 label="Sheet Height"
 type="number"
 step="0.01"
 {...form.getInputProps("sheet.height")}
 />
 <TextInput
 label="Label Width"
 type="number"
 step="0.01"
 {...form.getInputProps("label.width")}
 />
 <TextInput
 label="Label Height"
 type="number"
 step="0.01"
 {...form.getInputProps("label.height")}
 />
 <TextInput
 label="Columns"
 type="number"
 {...form.getInputProps("grid.columns")}
 />
 <TextInput
 label="Rows"
 type="number"
 {...form.getInputProps("grid.rows")}
 />
 <TextInput
 label="Top Margin"
 type="number"
 step="0.01"
 {...form.getInputProps("margins.top")}
 />
 <TextInput
 label="Bottom Margin"
 type="number"
 step="0.01"
 {...form.getInputProps("margins.bottom")}
 />
 <TextInput
 label="Left Margin"
 type="number"
 step="0.01"
 {...form.getInputProps("margins.left")}
 />
 <TextInput
 label="Right Margin"
 type="number"
 step="0.01"
 {...form.getInputProps("margins.right")}
 />
 <TextInput
 label="Horizontal Gap"
 type="number"
 step="0.01"
 {...form.getInputProps("gap.horizontal")}
 />
 <TextInput
 label="Vertical Gap"
 type="number"
 step="0.01"
 {...form.getInputProps("gap.vertical")}
 />
 </SimpleGrid>

 <Alert variant="light" color="blue" style={{ display: "inline-block" }}>
 Calculated Labels Per Sheet: {watchCols * watchRows}
 </Alert>
 </Stack>
 )}

 {/* Read Only Visual Information */}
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
 <Text fw={600} size="sm">Label Content Overview</Text>
 <Text size="xs" c="dimmed" w={{ base: "90%", md: "100%" }}>
 Every printed label will automatically include the item's QR code,
 SKU, and short description to optimize scanning workflows.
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
 <Button onClick={() => form.onSubmit(onSubmit)()} loading={isSaving} leftSection={<Save size={16} />}>
 {isSaving ? "Saving..." : "Save Label Settings"}
 </Button>
 </Group>
 </Stack>
 </Card>
 );
}
