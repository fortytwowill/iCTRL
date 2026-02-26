import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { RotateCcw, CheckCircle2, User, Package, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BarcodeScanner } from "@/components/scanner/BarcodeScanner";
import { Item } from "@/types/inventory";
import {
  useLookupItemByCode,
  useCheckoutItem,
  useProjects,
  useProjectLabel,
  useReturnItem,
  useItemReturnAllocations,
} from "@/hooks/useInventory";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  parseQRCode,
  validateQRForStep,
  playSuccessBeep,
  playErrorBeep,
} from "@/lib/qrParser";
import { trackScanSuccess, trackScanFailed } from "@/lib/analytics";

const SCAN_COOLDOWN_MS = 1500;
type ScannerMode = "checkout" | "return";

export default function Scanner() {
  const [mode, setMode] = useState<ScannerMode>("checkout");
  const [scannedItem, setScannedItem] = useState<Item | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const lastScanRef = useRef<{ code: string; time: number } | null>(null);

  const { user, profile, isReadOnly } = useAuth();
  // Keep scanner mode permissions aligned with route-level write access:
  // every non-read-only role can checkout and return.
  const canUseReturnMode = !isReadOnly;
  const lookupItem = useLookupItemByCode();
  const checkoutItem = useCheckoutItem();
  const returnItem = useReturnItem();
  const { data: projects } = useProjects();
  const { data: projectLabel } = useProjectLabel();
  const { data: returnAllocations, isLoading: allocationsLoading } = useItemReturnAllocations(
    mode === "return" && scannedItem ? scannedItem.item_code : undefined
  );

  const activeProjects = useMemo(
    () => (projects || []).filter((project) => project.is_active !== false),
    [projects]
  );

  const selectedReturnAllocation = useMemo(
    () => returnAllocations?.find((entry) => entry.project_id === selectedProjectId),
    [returnAllocations, selectedProjectId]
  );

  const handleReset = useCallback(() => {
    setScannedItem(null);
    setSelectedProjectId("");
    setQuantity(1);
    lastScanRef.current = null;
  }, []);

  const handleModeChange = (nextMode: ScannerMode) => {
    if (nextMode === "return" && !canUseReturnMode) return;
    if (nextMode === mode) return;
    setMode(nextMode);
    handleReset();
  };

  useEffect(() => {
    if (mode === "return" && !canUseReturnMode) {
      setMode("checkout");
      handleReset();
    }
  }, [mode, canUseReturnMode, handleReset]);

  useEffect(() => {
    if (mode !== "checkout") return;
    if (!selectedProjectId) return;
    const stillAvailable = activeProjects.some((project) => project.project_id === selectedProjectId);
    if (!stillAvailable) {
      setSelectedProjectId("");
    }
  }, [activeProjects, selectedProjectId, mode]);

  useEffect(() => {
    if (mode !== "checkout") return;
    if (!scannedItem || selectedProjectId || activeProjects.length === 0) return;
    setSelectedProjectId(activeProjects[0].project_id);
  }, [activeProjects, scannedItem, selectedProjectId, mode]);

  useEffect(() => {
    if (mode !== "return") return;
    if (!scannedItem) return;
    if (!returnAllocations || returnAllocations.length === 0) {
      setSelectedProjectId("");
      return;
    }
    const stillAvailable = returnAllocations.some((entry) => entry.project_id === selectedProjectId);
    if (!stillAvailable) {
      setSelectedProjectId(returnAllocations[0].project_id);
      setQuantity(1);
    }
  }, [mode, scannedItem, returnAllocations, selectedProjectId]);

  useEffect(() => {
    if (mode !== "return") return;
    if (!selectedReturnAllocation) return;
    setQuantity((prev) => Math.min(Math.max(1, prev), selectedReturnAllocation.allocated_quantity));
  }, [mode, selectedReturnAllocation]);

  const handleScan = useCallback(
    async (code: string) => {
      const now = Date.now();
      if (
        lastScanRef.current &&
        lastScanRef.current.code === code &&
        now - lastScanRef.current.time < SCAN_COOLDOWN_MS
      ) {
        return;
      }
      lastScanRef.current = { code, time: now };

      const parsed = parseQRCode(code);
      const validation = validateQRForStep(parsed, "items");
      if (!validation.valid) {
        playErrorBeep();
        toast.error(validation.error);
        return;
      }

      const lookupValue = parsed.value;
      setIsProcessing(true);

      const scanStartTime = Date.now();
      try {
        const item = await lookupItem.mutateAsync(lookupValue);

        if (mode === "checkout" && item.amount <= 0) {
          playErrorBeep();
          toast.error("Item out of stock!");
          trackScanFailed({ errorType: "out_of_stock", scanType: "input" });
          return;
        }

        setScannedItem(item);
        setQuantity(1);

        if (mode === "checkout" && activeProjects.length > 0 && !selectedProjectId) {
          setSelectedProjectId(activeProjects[0].project_id);
        }

        playSuccessBeep();
        toast.success(`Item found: ${item.description}`);
        trackScanSuccess({
          scanType: "input",
          itemCount: 1,
          scanDurationMs: Date.now() - scanStartTime,
        });
      } catch {
        playErrorBeep();
        toast.error(
          `Code ${lookupValue} not found in the registry. Please check if the item is registered.`
        );
        trackScanFailed({ errorType: "not_found", scanType: "input" });
      } finally {
        setIsProcessing(false);
      }
    },
    [lookupItem, activeProjects, selectedProjectId, mode]
  );

  const handleConfirmCheckout = async () => {
    if (!scannedItem || !selectedProjectId) return;

    setIsProcessing(true);
    try {
      await checkoutItem.mutateAsync({
        project_id: selectedProjectId,
        item_code: scannedItem.item_code,
        quantity,
      });
      toast.success("Checkout complete!");
      handleReset();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmReturn = async () => {
    if (!scannedItem || !selectedProjectId || !selectedReturnAllocation) return;

    const safeQuantity = Math.min(quantity, selectedReturnAllocation.allocated_quantity);
    if (safeQuantity <= 0) {
      toast.error("Return quantity must be greater than zero.");
      return;
    }

    setIsProcessing(true);
    try {
      await returnItem.mutateAsync({
        project_id: selectedProjectId,
        item_code: scannedItem.item_code,
        quantity: safeQuantity,
      });
      toast.success("Inventory return complete!");
      handleReset();
    } finally {
      setIsProcessing(false);
    }
  };

  const checkoutHeader = mode === "checkout";

  return (
    <div className="space-y-6 max-w-lg mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold gradient-text">
            {checkoutHeader ? "Checkout Scanner" : "Inventory Return"}
          </h1>
          <p className="text-muted-foreground">
            {checkoutHeader ? "Scan to check out items" : "Scan to return items to inventory"}
          </p>
        </div>
        {scannedItem && (
          <Button variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw className="h-4 w-4 mr-2" />
            Cancel
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/70 bg-card p-1.5">
        <Button
          variant={mode === "checkout" ? "default" : "ghost"}
          onClick={() => handleModeChange("checkout")}
          className="w-full"
        >
          Checkout
        </Button>
        <Button
          variant={mode === "return" ? "default" : "ghost"}
          onClick={() => handleModeChange("return")}
          className="w-full"
          disabled={!canUseReturnMode}
        >
          Return Items
        </Button>
      </div>

      {profile && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <User className="h-4 w-4" />
          <span>
            Operating as: <strong>{profile.full_name || user?.email || "You"}</strong>
          </span>
        </div>
      )}

      {!scannedItem ? (
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="text-base">Scan QR Code</CardTitle>
          </CardHeader>
          <CardContent>
            <BarcodeScanner
              onScan={handleScan}
              isActive={!isProcessing}
              placeholder="Scan item or enter code..."
            />
          </CardContent>
        </Card>
      ) : mode === "checkout" ? (
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-5 w-5 text-primary" />
              Checkout Details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-secondary/30 p-3 space-y-1">
              <p className="font-medium">{scannedItem.description}</p>
              <p className="text-sm text-muted-foreground font-mono">{scannedItem.item_code}</p>
              <p className="text-sm text-muted-foreground">
                Available: <strong>{scannedItem.amount}</strong> units
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-select">{projectLabel || "Project"} *</Label>
              <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                <SelectTrigger id="project-select">
                  <SelectValue
                    placeholder={`Select a ${(projectLabel || "project").toLowerCase()}...`}
                  />
                </SelectTrigger>
                <SelectContent>
                  {activeProjects.map((project) => (
                    <SelectItem key={project.project_id} value={project.project_id}>
                      {project.project_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quantity-input">Quantity</Label>
              <Input
                id="quantity-input"
                type="number"
                min={1}
                max={scannedItem.amount}
                value={quantity}
                onChange={(e) =>
                  setQuantity(Math.min(scannedItem.amount, Math.max(1, parseInt(e.target.value) || 1)))
                }
              />
            </div>

            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1" onClick={handleReset} disabled={isProcessing}>
                Cancel
              </Button>
              <Button
                className="flex-1"
                onClick={handleConfirmCheckout}
                disabled={isProcessing || !selectedProjectId}
              >
                <CheckCircle2 className="h-4 w-4 mr-2" />
                Confirm Checkout
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Undo2 className="h-5 w-5 text-primary" />
              Return Details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-secondary/30 p-3 space-y-1">
              <p className="font-medium">{scannedItem.description}</p>
              <p className="text-sm text-muted-foreground font-mono">{scannedItem.item_code}</p>
              <p className="text-sm text-muted-foreground">
                Current inventory: <strong>{scannedItem.amount}</strong> units
              </p>
            </div>

            {allocationsLoading ? (
              <p className="text-sm text-muted-foreground">Loading allocated projects...</p>
            ) : !returnAllocations || returnAllocations.length === 0 ? (
              <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-3 text-sm text-orange-700 dark:text-orange-300">
                No active allocations found for this item. It cannot be returned yet.
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="return-project-select">{projectLabel || "Project"} *</Label>
                  <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                    <SelectTrigger id="return-project-select">
                      <SelectValue
                        placeholder={`Select ${(projectLabel || "project").toLowerCase()} allocation...`}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {returnAllocations.map((project) => (
                        <SelectItem key={project.project_id} value={project.project_id}>
                          {project.project_name} ({project.allocated_quantity} allocated)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="return-qty">Return Quantity</Label>
                  <Input
                    id="return-qty"
                    type="number"
                    min={1}
                    max={selectedReturnAllocation?.allocated_quantity || 1}
                    value={quantity}
                    onChange={(e) => {
                      const maxQty = selectedReturnAllocation?.allocated_quantity || 1;
                      setQuantity(Math.min(maxQty, Math.max(1, parseInt(e.target.value) || 1)));
                    }}
                  />
                  {selectedReturnAllocation && (
                    <p className="text-xs text-muted-foreground">
                      Allocated to this {projectLabel || "project"}: {selectedReturnAllocation.allocated_quantity}
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1" onClick={handleReset} disabled={isProcessing}>
                Cancel
              </Button>
              <Button
                className="flex-1"
                onClick={handleConfirmReturn}
                disabled={
                  isProcessing ||
                  !selectedProjectId ||
                  !selectedReturnAllocation ||
                  quantity < 1 ||
                  quantity > selectedReturnAllocation.allocated_quantity
                }
              >
                <Undo2 className="h-4 w-4 mr-2" />
                Confirm Return
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
