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
import { ScannedItemsList } from "@/components/scanner/ScannedItemsList";
import { Item, ScannedCheckoutItem } from "@/types/inventory";
import {
  useLookupItemByCode,
  useCheckoutItemsBatch,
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
import {
  type ScanType,
  trackScanStarted,
  trackScanSuccess,
  trackScanFailed,
  trackScanTypeChanged,
  trackSessionCompleted,
} from "@/lib/analytics";

const SCAN_COOLDOWN_MS = 1500;
type ScannerMode = "checkout" | "return";
const modeToScanType = (mode: ScannerMode): ScanType => (mode === "checkout" ? "output" : "input");

export default function Scanner() {
  const [mode, setMode] = useState<ScannerMode>("checkout");
  const [scannedItems, setScannedItems] = useState<ScannedCheckoutItem[]>([]);
  const [scannedItem, setScannedItem] = useState<Item | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const lastScanRef = useRef<{ code: string; time: number } | null>(null);
  const checkoutSessionStartedAtRef = useRef<number | null>(null);

  const { user, profile, isReadOnly } = useAuth();
  const canUseReturnMode = !isReadOnly;
  const lookupItem = useLookupItemByCode();
  const checkoutItemsBatch = useCheckoutItemsBatch();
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

  const checkoutTotalQuantity = useMemo(
    () => scannedItems.reduce((sum, entry) => sum + entry.quantity, 0),
    [scannedItems]
  );

  const clearCheckoutSession = useCallback(() => {
    setScannedItems([]);
    setSelectedProjectId("");
    checkoutSessionStartedAtRef.current = null;
  }, []);

  const handleReset = useCallback(() => {
    clearCheckoutSession();
    setScannedItem(null);
    setSelectedProjectId("");
    setQuantity(1);
    lastScanRef.current = null;
  }, [clearCheckoutSession]);

  const addOrIncrementScannedItem = useCallback((item: Item) => {
    let incrementBlocked = false;
    let addedFirstItem = false;

    setScannedItems((prev) => {
      const existingIndex = prev.findIndex((entry) => entry.item.item_code === item.item_code);
      if (existingIndex === -1) {
        addedFirstItem = prev.length === 0;
        return [...prev, { item, quantity: 1 }];
      }

      const existingEntry = prev[existingIndex];
      const maxQty = Math.max(0, item.amount);
      if (existingEntry.quantity >= maxQty) {
        incrementBlocked = true;
        const next = [...prev];
        next[existingIndex] = {
          item,
          quantity: Math.min(existingEntry.quantity, maxQty || existingEntry.quantity),
        };
        return next;
      }

      const next = [...prev];
      next[existingIndex] = {
        item,
        quantity: existingEntry.quantity + 1,
      };
      return next;
    });

    if (addedFirstItem && checkoutSessionStartedAtRef.current === null) {
      checkoutSessionStartedAtRef.current = Date.now();
    }

    if (incrementBlocked) {
      playErrorBeep();
      toast.error(`Maximum available quantity reached for ${item.item_code}.`);
      return false;
    }

    return true;
  }, []);

  const updateScannedItemQuantity = useCallback((itemCode: string, delta: number) => {
    setScannedItems((prev) =>
      prev.map((entry) => {
        if (entry.item.item_code !== itemCode) return entry;
        const nextQuantity = Math.max(1, Math.min(entry.item.amount, entry.quantity + delta));
        return { ...entry, quantity: nextQuantity };
      })
    );
  }, []);

  const removeScannedItem = useCallback((itemCode: string) => {
    setScannedItems((prev) => prev.filter((entry) => entry.item.item_code !== itemCode));
  }, []);

  const handleModeChange = (nextMode: ScannerMode) => {
    if (nextMode === "return" && !canUseReturnMode) return;
    if (nextMode === mode) return;
    trackScanTypeChanged(modeToScanType(nextMode), modeToScanType(mode));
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
    if (scannedItems.length === 0 || selectedProjectId || activeProjects.length !== 1) return;
    setSelectedProjectId(activeProjects[0].project_id);
  }, [activeProjects, scannedItems.length, selectedProjectId, mode]);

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

        if (mode === "checkout") {
          if (item.amount <= 0) {
            playErrorBeep();
            toast.error("Item out of stock!");
            trackScanFailed({ errorType: "out_of_stock", scanType: modeToScanType(mode) });
            return;
          }

          const didAdd = addOrIncrementScannedItem(item);
          if (!didAdd) return;
        } else {
          setScannedItem(item);
          setQuantity(1);
        }

        playSuccessBeep();
        toast.success(`Item found: ${item.description}`);
        trackScanSuccess({
          scanType: modeToScanType(mode),
          itemCount: 1,
          scanDurationMs: Date.now() - scanStartTime,
        });
      } catch {
        playErrorBeep();
        toast.error(
          `Code ${lookupValue} not found in the registry. Please check if the item is registered.`
        );
        trackScanFailed({ errorType: "not_found", scanType: modeToScanType(mode) });
      } finally {
        setIsProcessing(false);
      }
    },
    [lookupItem, mode, addOrIncrementScannedItem]
  );

  const handleConfirmCheckout = async () => {
    if (scannedItems.length === 0 || !selectedProjectId) return;

    setIsProcessing(true);
    try {
      const result = await checkoutItemsBatch.mutateAsync({
        project_id: selectedProjectId,
        items: scannedItems.map(({ item, quantity: itemQuantity }) => ({
          item_code: item.item_code,
          quantity: itemQuantity,
        })),
      });

      toast.success(
        `Checkout complete: ${result.total_unique_items} item${result.total_unique_items === 1 ? "" : "s"}, ${result.total_quantity} total.`
      );

      if (checkoutSessionStartedAtRef.current !== null) {
        trackSessionCompleted({
          totalItems: result.total_quantity,
          scanType: modeToScanType("checkout"),
          sessionDurationMs: Date.now() - checkoutSessionStartedAtRef.current,
        });
      }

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
  const showResetButton = mode === "checkout" ? scannedItems.length > 0 : Boolean(scannedItem);

  return (
    <div className="mx-auto max-w-lg space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold gradient-text sm:text-xl">
            {checkoutHeader ? "Checkout Scanner" : "Inventory Return"}
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {checkoutHeader ? "Scan to check out items" : "Scan to return items to inventory"}
          </p>
        </div>
        {showResetButton && (
          <Button variant="outline" size="sm" onClick={handleReset} disabled={isProcessing}>
            <RotateCcw className="h-4 w-4 mr-2" />
            {mode === "checkout" ? "Clear All" : "Cancel"}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg border border-border/70 bg-card p-1">
        <Button
          variant={mode === "checkout" ? "default" : "ghost"}
          onClick={() => handleModeChange("checkout")}
          className="h-8.5 w-full text-xs sm:text-sm"
        >
          Checkout
        </Button>
        <Button
          variant={mode === "return" ? "default" : "ghost"}
          onClick={() => handleModeChange("return")}
          className="h-8.5 w-full text-xs sm:text-sm"
          disabled={!canUseReturnMode}
        >
          Return Items
        </Button>
      </div>

      {profile && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
          <User className="h-4 w-4" />
          <span>
            Operating as: <strong>{profile.full_name || user?.email || "You"}</strong>
          </span>
        </div>
      )}

      {mode === "checkout" ? (
        <>
          <Card className="glass-card">
            <CardHeader className="pb-2.5">
              <CardTitle className="text-sm sm:text-base">Scan QR Code</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <BarcodeScanner
                onScan={handleScan}
                isActive={!isProcessing}
                onCameraActivated={trackScanStarted}
                placeholder="Type description or code..."
              />
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader className="pb-2.5">
              <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                <Package className="h-4 w-4 text-primary" />
                Scanned Items
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <ScannedItemsList
                items={scannedItems}
                onUpdateQuantity={updateScannedItemQuantity}
                onRemove={removeScannedItem}
              />
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="space-y-2.5 p-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="project-select" className="sr-only">
                  {projectLabel || "Project"}
                </Label>
                <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                  <SelectTrigger id="project-select" className="h-9 text-sm">
                    <SelectValue
                      placeholder={`Select ${(projectLabel || "project").toLowerCase()}...`}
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

              {activeProjects.length === 0 && (
                <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-3 text-sm text-orange-700 dark:text-orange-300">
                  No active projects available for checkout.
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  onClick={handleReset}
                  disabled={isProcessing || scannedItems.length === 0}
                  className="h-8.5 text-xs sm:w-auto sm:text-sm"
                >
                  Clear All
                </Button>
                <Button
                  onClick={handleConfirmCheckout}
                  disabled={isProcessing || scannedItems.length === 0 || !selectedProjectId}
                  className="h-9 w-full text-xs sm:flex-1 sm:text-sm"
                >
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  Complete Checkout ({checkoutTotalQuantity} item{checkoutTotalQuantity === 1 ? "" : "s"})
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      ) : !scannedItem ? (
        <Card className="glass-card">
          <CardHeader className="pb-2.5">
            <CardTitle className="text-sm sm:text-base">Scan QR Code</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <BarcodeScanner
              onScan={handleScan}
              isActive={!isProcessing}
              onCameraActivated={trackScanStarted}
              placeholder="Type description or code..."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold sm:text-lg">Return Details</h2>
            <p className="text-sm text-muted-foreground">
              Review the scanned item, choose the allocation, and confirm the quantity to return.
            </p>
          </div>

          <Card className="glass-card">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                <Package className="h-4 w-4 text-primary" />
                Item Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-0">
              <div className="rounded-xl bg-secondary/30 p-4">
                <p className="text-base font-semibold">{scannedItem.description}</p>
                <p className="mt-1 font-mono text-sm text-muted-foreground">{scannedItem.item_code}</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  Current inventory: <strong>{scannedItem.amount}</strong> units
                </p>
                <p className="mt-1 text-xs font-medium uppercase tracking-wide text-primary">
                  Ready to return
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                <Undo2 className="h-4 w-4 text-primary" />
                Return Setup
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-0">
              {allocationsLoading ? (
                <p className="text-sm text-muted-foreground">Loading allocated projects...</p>
              ) : !returnAllocations || returnAllocations.length === 0 ? (
                <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-4 text-sm text-orange-700 dark:text-orange-300">
                  No active allocations found for this item. It cannot be returned yet.
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="return-project-select">{projectLabel || "Project"} *</Label>
                    <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                      <SelectTrigger id="return-project-select" className="h-10">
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

                  <div className="space-y-2">
                    <Label htmlFor="return-qty">Return Quantity</Label>
                    <Input
                      id="return-qty"
                      type="number"
                      min={1}
                      max={selectedReturnAllocation?.allocated_quantity || 1}
                      value={quantity}
                      onChange={(e) => {
                        const maxQty = selectedReturnAllocation?.allocated_quantity || 1;
                        setQuantity(Math.min(maxQty, Math.max(1, parseInt(e.target.value, 10) || 1)));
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
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  className="h-10 flex-1 text-sm"
                  onClick={handleReset}
                  disabled={isProcessing}
                >
                  Cancel
                </Button>
                <Button
                  className="h-10 flex-1 text-sm"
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
        </div>
      )}
    </div>
  );
}
