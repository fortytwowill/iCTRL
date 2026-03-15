import { useState, useEffect } from "react";
import { Settings as SettingsIcon, Save, Building2, Users, UserPlus, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";
import { useABCThresholds, useUpdateABCThresholds, useProjectLabel, useUpdateProjectLabel } from "@/hooks/useInventory";
import { ABCThresholds } from "@/types/inventory";
import { cn } from "@/lib/utils";
import UserManagement from "@/components/UserManagement";
import { useCanWrite } from "@/hooks/useCanWrite";
import { trackSettingsChanged } from "@/lib/analytics";

export default function Configurations() {
  const { canWrite } = useCanWrite();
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
  const [abcInfoOpen, setAbcInfoOpen] = useState(false);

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
    updateThresholds.mutate(formData, {
      onSuccess: () => {
        trackSettingsChanged({
          settingCategory: "abc_thresholds",
          settingKey: "abc_thresholds",
        });
      },
    });
  };
  
  const handleSaveLabel = () => {
    updateProjectLabel.mutate(labelValue, {
      onSuccess: () => {
        trackSettingsChanged({
          settingCategory: "custom_labels",
          settingKey: "project_label",
        });
      },
    });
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
        <h1 className="text-2xl font-bold gradient-text">Configurations</h1>
        <p className="text-muted-foreground">Manage system settings, custom options, and users</p>
      </div>

      <Tabs defaultValue="abc" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3 gap-1 p-1">
          <TabsTrigger value="abc" className="flex min-w-0 items-center justify-center gap-1 px-1 sm:gap-2 sm:px-2">
            <SettingsIcon className="h-4 w-4" />
            <span className="truncate text-xs sm:text-sm">ABC Analysis</span>
          </TabsTrigger>
          <TabsTrigger value="custom" className="flex min-w-0 items-center justify-center gap-1 px-1 sm:gap-2 sm:px-2">
            <Building2 className="h-4 w-4" />
            <span className="truncate text-xs sm:text-sm">Custom</span>
          </TabsTrigger>
          <TabsTrigger value="users" className="flex min-w-0 items-center justify-center gap-1 px-1 sm:gap-2 sm:px-2">
            <Users className="h-4 w-4" />
            <span className="truncate text-xs sm:text-sm">Users & Roles</span>
          </TabsTrigger>
        </TabsList>

        {/* ABC Analysis Tab */}
        <TabsContent value="abc" className="space-y-4">
          {/* ABC Thresholds - Compact */}
          <Card className="glass-card">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-2">
                <SettingsIcon className="h-5 w-5 text-primary" />
                <CardTitle className="text-lg">ABC Curve Thresholds</CardTitle>
              </div>
              <CardDescription>
                Set the percentage of optimal inventory at which items are flagged as "Low Stock" based on their ABC classification.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-3">
                  {abcInfo.map((info) => (
                    <div
                      key={info.curve}
                      className={cn(
                        "rounded-lg border p-3 space-y-2",
                        info.color
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <h3 className={cn("font-semibold text-sm", info.textColor)}>{info.name}</h3>
                        <div className="flex items-center gap-2">
                          <Input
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
                            className="w-16 h-8 text-center"
                            disabled={!canWrite}
                          />
                          <span className="text-muted-foreground text-sm">%</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              
              <div className="flex justify-end pt-2">
                <Button onClick={handleSaveThresholds} disabled={updateThresholds.isPending || !canWrite} size="sm">
                  <Save className="h-4 w-4 mr-2" />
                  {updateThresholds.isPending ? "Saving..." : "Save Thresholds"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* ABC Explanation - Collapsible */}
          <Collapsible open={abcInfoOpen} onOpenChange={setAbcInfoOpen}>
            <CollapsibleTrigger asChild>
              <Button variant="outline" className="w-full justify-between">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4" />
                  How ABC Analysis Works
                </div>
                <ChevronDown className={cn("h-4 w-4 transition-transform", abcInfoOpen && "rotate-180")} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-4">
              <Card className="glass-card">
                <CardContent className="pt-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    {abcInfo.map((info) => (
                      <div key={info.curve} className={cn("rounded-lg border p-3", info.color)}>
                        <h3 className={cn("font-semibold mb-1", info.textColor)}>{info.name}</h3>
                        <p className="text-xs text-muted-foreground">{info.description}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground mt-4">
                    ABC analysis is an inventory categorization method that divides items into three categories based on their value and importance. 
                    Category A items are high-value items that require tight control, Category B are medium-value items, 
                    and Category C are low-value items that can be managed with simpler controls.
                  </p>
                </CardContent>
              </Card>
            </CollapsibleContent>
          </Collapsible>
        </TabsContent>

        {/* Custom Tab */}
        <TabsContent value="custom">
          <Card className="glass-card">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" />
                <CardTitle>Custom Settings</CardTitle>
              </div>
              <CardDescription>
                Customize labels and naming used across InventoryCTRL
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isLoading ? (
                <Skeleton className="h-20 w-full" />
              ) : (
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    <Label htmlFor="projectLabel">Label</Label>
                    <p className="text-sm text-muted-foreground mb-2">
                      Rename "Projects" to better fit your workflow (e.g., "Departments", "Teams", "Locations")
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="projectLabel"
                        value={labelValue}
                        onChange={(e) => setLabelValue(e.target.value)}
                        placeholder="Projects"
                        className="w-full sm:max-w-xs"
                        disabled={!canWrite}
                      />
                      <Button 
                        onClick={handleSaveLabel} 
                        className="w-full sm:w-auto"
                        disabled={updateProjectLabel.isPending || labelValue === projectLabel || !canWrite}
                      >
                        <Save className="h-4 w-4 mr-2" />
                        {updateProjectLabel.isPending ? "Saving..." : "Save"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Users Tab */}
        <TabsContent value="users">
          <UserManagement />
        </TabsContent>
      </Tabs>
    </div>
  );
}
