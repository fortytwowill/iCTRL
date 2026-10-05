import { useEffect, useState } from "react";
import { Copy, Save, ScanLine, Settings } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useAuth, LabelFormatConfig } from "@/contexts/AuthContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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

  const { register, handleSubmit, reset, watch, setValue } =
    useForm<LabelFormatConfig>({
      defaultValues: DEFAULT_CUSTOM_FORMAT,
    });

  const watchCols = watch("grid.columns") || 1;
  const watchRows = watch("grid.rows") || 1;

  useEffect(() => {
    if (profile && profile.label_format && profile.label_format.id) {
      setSelectedFormatId(profile.label_format.id);
      if (profile.label_format.id === "custom") {
        reset(profile.label_format);
      }
    }
  }, [profile, reset]);

  const handleFormatSelect = (id: string) => {
    setSelectedFormatId(id);
    if (id !== "custom") {
      const predefined = PREDEFINED_FORMATS.find((f) => f.id === id);
      if (predefined) {
        reset(predefined);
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
      toast.success("Label format saved successfully.");
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Failed to save label format."
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return null;

  return (
    <Card className="glass-card">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-primary" />
          <CardTitle>Label Format Settings</CardTitle>
        </div>
        <CardDescription>
          Select or define the sheet format used for printing product labels (QR
          code, description, and SKU).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Predefined formats grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {PREDEFINED_FORMATS.map((format) => (
            <div
              key={format.id}
              onClick={() => handleFormatSelect(format.id)}
              className={`p-4 rounded-lg border-2 cursor-pointer transition-all flex flex-col items-center gap-3 ${
                selectedFormatId === format.id
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50"
              }`}
            >
              <div
                className="w-16 h-20 bg-background border rounded shadow-sm p-1 grid gap-[1px]"
                style={{
                  gridTemplateColumns: `repeat(${format.grid.columns}, 1fr)`,
                  gridTemplateRows: `repeat(${format.grid.rows}, 1fr)`,
                }}
              >
                {Array.from({
                  length: format.grid.columns * format.grid.rows,
                }).map((_, i) => (
                  <div key={i} className="bg-primary/20 rounded-sm" />
                ))}
              </div>
              <div className="text-center">
                <div className="font-medium text-sm">{format.name}</div>
                <div className="text-xs text-muted-foreground">
                  {format.grid.columns * format.grid.rows} labels/sheet
                </div>
              </div>
            </div>
          ))}

          {/* Custom Format Option */}
          <div
            onClick={() => handleFormatSelect("custom")}
            className={`p-4 rounded-lg border-2 cursor-pointer transition-all flex flex-col items-center gap-3 ${
              selectedFormatId === "custom"
                ? "border-primary bg-primary/5"
                : "border-border hover:border-primary/50"
            }`}
          >
            <div className="w-16 h-20 bg-background border border-dashed rounded flex border-primary/50 text-primary items-center justify-center shadow-sm">
              <Settings className="w-6 h-6" />
            </div>
            <div className="text-center">
              <div className="font-medium text-sm">Custom</div>
              <div className="text-xs text-muted-foreground">Define your own</div>
            </div>
          </div>
        </div>

        {/* Custom Format Form Extender */}
        {selectedFormatId === "custom" && (
          <div className="bg-muted/30 p-4 rounded-lg border space-y-4 animate-in fade-in slide-in-from-top-4">
            <div className="flex justify-between items-center mb-2">
              <h3 className="font-medium text-sm">Custom Format Dimensions</h3>
              <div className="flex items-center gap-2">
                <Label htmlFor="unit" className="text-xs">
                  Unit:
                </Label>
                <div className="w-24">
                  <Select
                    value={watch("unit")}
                    onValueChange={(val: "mm" | "in") => setValue("unit", val)}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="Unit" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="in">Inches</SelectItem>
                      <SelectItem value="mm">Millimeters</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="space-y-1">
                <Label className="text-xs">Sheet Width</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("sheet.width", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Sheet Height</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("sheet.height", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Label Width</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("label.width", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Label Height</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("label.height", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Columns</Label>
                <Input
                  type="number"
                  {...register("grid.columns", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Rows</Label>
                <Input
                  type="number"
                  {...register("grid.rows", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Top Margin</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("margins.top", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Bottom Margin</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("margins.bottom", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Left Margin</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("margins.left", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Right Margin</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("margins.right", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Horizontal Gap</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("gap.horizontal", { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Vertical Gap</Label>
                <Input
                  type="number"
                  step="0.01"
                  {...register("gap.vertical", { valueAsNumber: true })}
                />
              </div>
            </div>

            <div className="bg-primary/10 text-primary border border-primary/20 px-3 py-2 rounded-md text-sm font-medium inline-block">
              Calculated Labels Per Sheet: {String(watchCols * watchRows)}
            </div>
          </div>
        )}

        {/* Read Only Visual Information */}
        <div className="flex flex-col md:flex-row gap-4 items-center bg-muted/20 p-4 rounded border">
          <div className="flex-1 space-y-1">
            <h4 className="font-semibold text-sm">Label Content Overview</h4>
            <p className="text-xs text-muted-foreground w-[90%] md:w-full">
              Every printed label will automatically include the item's QR code,
              SKU, and short description to optimize scanning workflows.
            </p>
          </div>
          <div className="w-48 h-24 shrink-0 bg-background border shadow-sm flex items-center p-2 gap-3 rounded overflow-hidden">
            <div className="w-16 h-16 shrink-0 bg-muted rounded flex items-center justify-center">
              <ScanLine className="w-8 h-8 text-muted-foreground" />
            </div>
            <div className="flex-1 min-w-0 flex flex-col items-center justify-center space-y-1">
              <div className="h-3 bg-muted rounded w-3/4 mb-1"></div>
              <div className="h-2 bg-muted rounded w-full"></div>
              <div className="h-2 bg-muted rounded w-2/3"></div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t">
          <Button onClick={handleSubmit(onSubmit)} disabled={isSaving}>
            <Save className="h-4 w-4 mr-2" />
            {isSaving ? "Saving..." : "Save Label Settings"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
