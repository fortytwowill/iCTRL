import { useState, useEffect } from "react";
import { Settings as SettingsIcon, Save, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useABCThresholds, useUpdateABCThresholds, useProjectLabel, useUpdateProjectLabel } from "@/hooks/useInventory";
import { ABCThresholds } from "@/types/inventory";
import { cn } from "@/lib/utils";
import UserManagement from "@/components/UserManagement";

export default function Settings() {
  const { data: thresholds, isLoading: thresholdsLoading } = useABCThresholds();
  const { data: projectLabel, isLoading: labelLoading } = useProjectLabel();
  const updateThresholds = useUpdateABCThresholds();
  const updateProjectLabel = useUpdateProjectLabel();
  
  const [formData, setFormData] = useState<ABCThresholds>({
    A: 30,
    B: 20,
    C: 10,
  });
  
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

  const handleSaveThresholds = () => {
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
      color: 'bg-destructive/20 border-destructive/50',
      textColor: 'text-destructive',
    },
    {
      curve: 'B' as const,
      name: 'Category B',
      description: 'Medium-value items. Typically 30% of items representing 15-25% of value.',
      color: 'bg-warning/20 border-warning/50',
      textColor: 'text-warning',
    },
    {
      curve: 'C' as const,
      name: 'Category C',
      description: 'Low-value, high-volume items. Typically 50% of items representing 5% of value.',
      color: 'bg-muted border-muted-foreground/30',
      textColor: 'text-muted-foreground',
    },
  ];

  const isLoading = thresholdsLoading || labelLoading;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold gradient-text">Settings</h1>
        <p className="text-muted-foreground">Configure system parameters and organization settings</p>
      </div>

      {/* Organization Settings */}
      <Card className="glass-card">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            <CardTitle>Organization Settings</CardTitle>
          </div>
          <CardDescription>
            Customize how your organization uses IMStool
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <>
              <div className="flex items-center gap-4">
                <div className="flex-1">
                  <Label htmlFor="projectLabel">Project Label</Label>
                  <p className="text-sm text-muted-foreground mb-2">
                    Rename "Projects" to better fit your workflow (e.g., "Departments", "Teams", "Locations")
                  </p>
                  <div className="flex gap-2">
                    <Input
                      id="projectLabel"
                      value={labelValue}
                      onChange={(e) => setLabelValue(e.target.value)}
                      placeholder="Projects"
                      className="max-w-xs"
                    />
                    <Button 
                      onClick={handleSaveLabel} 
                      disabled={updateProjectLabel.isPending || labelValue === projectLabel}
                    >
                      <Save className="h-4 w-4 mr-2" />
                      {updateProjectLabel.isPending ? "Saving..." : "Save"}
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* ABC Thresholds */}
      <Card className="glass-card">
        <CardHeader>
          <div className="flex items-center gap-2">
            <SettingsIcon className="h-5 w-5 text-primary" />
            <CardTitle>ABC Curve Thresholds</CardTitle>
          </div>
          <CardDescription>
            Set the percentage of optimal inventory at which items are flagged as "Low Stock" based on their ABC classification.
            For example, a Category A item with 30% threshold will be flagged when stock falls to 30% of its optimal inventory.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : (
            <>
              {abcInfo.map((info) => (
                <div
                  key={info.curve}
                  className={cn(
                    "rounded-lg border p-4 space-y-3",
                    info.color
                  )}
                >
                  <div>
                    <h3 className={cn("font-semibold", info.textColor)}>{info.name}</h3>
                    <p className="text-sm text-muted-foreground">{info.description}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Label htmlFor={`threshold-${info.curve}`} className="shrink-0">
                      Low Stock Threshold:
                    </Label>
                    <div className="relative w-24">
                      <Input
                        id={`threshold-${info.curve}`}
                        type="number"
                        min="1"
                        max="100"
                        value={formData[info.curve]}
                        onChange={(e) =>
                          setFormData((f) => ({
                            ...f,
                            [info.curve]: parseInt(e.target.value) || 0,
                          }))
                        }
                        className="pr-8"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                        %
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              <div className="flex justify-end pt-4">
                <Button onClick={handleSaveThresholds} disabled={updateThresholds.isPending}>
                  <Save className="h-4 w-4 mr-2" />
                  {updateThresholds.isPending ? "Saving..." : "Save Thresholds"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Info Card */}
      <Card className="glass-card">
        <CardHeader>
          <CardTitle className="text-base">How ABC Analysis Works</CardTitle>
        </CardHeader>
        <CardContent className="prose prose-sm prose-invert max-w-none">
          <p className="text-muted-foreground">
            ABC analysis is an inventory categorization method that divides items into three categories:
          </p>
          <ul className="text-muted-foreground space-y-2 mt-2">
            <li>
              <strong className="text-destructive">A-items:</strong> Very important items that require tight control and frequent attention. These have higher threshold percentages to trigger alerts earlier.
            </li>
            <li>
              <strong className="text-warning">B-items:</strong> Important items with moderate control needs. Medium threshold percentages for balanced monitoring.
            </li>
            <li>
              <strong className="text-foreground">C-items:</strong> Less important items with simpler controls. Lower threshold percentages as these can be replenished more easily.
            </li>
          </ul>
        </CardContent>
      </Card>

      {/* User Management */}
      <UserManagement />
    </div>
  );
}
