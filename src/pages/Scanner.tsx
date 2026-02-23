import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { RotateCcw, CheckCircle2, User, Package } from "lucide-react";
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

export default function Scanner() {
  const [scannedItem, setScannedItem] = useState<Item | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const lastScanRef = useRef<{ code: string; time: number } | null>(null);

  const { user, profile } = useAuth();
  const lookupItem = useLookupItemByCode();
  const checkoutItem = useCheckoutItem();
  const { data: projects } = useProjects();
  const { data: projectLabel } = useProjectLabel();
  const activeProjects = useMemo(
    () => (projects || []).filter((project) => project.is_active !== false),
    [projects]
  );

  useEffect(() => {
    if (!selectedProjectId) return;
    const stillAvailable = activeProjects.some((project) => project.project_id === selectedProjectId);
    if (!stillAvailable) {
      setSelectedProjectId("");
    }
  }, [activeProjects, selectedProjectId]);

  useEffect(() => {
    if (!scannedItem || selectedProjectId || activeProjects.length === 0) return;
    setSelectedProjectId(activeProjects[0].project_id);
  }, [activeProjects, scannedItem, selectedProjectId]);

  const handleReset = useCallback(() => {
    setScannedItem(null);
    setSelectedProjectId("");
    setQuantity(1);
    lastScanRef.current = null;
  }, []);

  const handleScan = useCallback(
    async (code: string) => {
      // Cooldown check for same code
      const now = Date.now();
      if (
        lastScanRef.current &&
        lastScanRef.current.code === code &&
        now - lastScanRef.current.time < SCAN_COOLDOWN_MS
      ) {
        return;
      }
      lastScanRef.current = { code, time: now };

      // Parse the QR code to extract type and value
      const parsed = parseQRCode(code);

      // Validate the QR matches the items step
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

        if (item.amount <= 0) {
          playErrorBeep();
          toast.error("Item out of stock!");
          trackScanFailed({ errorType: 'out_of_stock', scanType: 'input' });
          return;
        }

        setScannedItem(item);
        // Default to first project if available
        if (activeProjects.length > 0 && !selectedProjectId) {
          setSelectedProjectId(activeProjects[0].project_id);
        }
        setQuantity(1);
        playSuccessBeep();
        toast.success(`Item found: ${item.description}`);
        trackScanSuccess({ scanType: 'input', itemCount: 1, scanDurationMs: Date.now() - scanStartTime });
      } catch (error) {
        playErrorBeep();
        toast.error(
          `Code ${lookupValue} not found in the registry. Please check if the item is registered.`
        );
        trackScanFailed({ errorType: 'not_found', scanType: 'input' });
      } finally {
        setIsProcessing(false);
      }
    },
    [lookupItem, activeProjects, selectedProjectId]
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
    } catch (error) {
      // Error handled by mutation
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold gradient-text">Checkout Scanner</h1>
          <p className="text-muted-foreground">Scan to check out items</p>
        </div>
        {scannedItem && (
          <Button variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw className="h-4 w-4 mr-2" />
            Cancel
          </Button>
        )}
      </div>

      {/* Logged-in user badge */}
      {profile && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <User className="h-4 w-4" />
          <span>Checking out as: <strong>{profile.full_name || user?.email || "You"}</strong></span>
        </div>
      )}

      {!scannedItem ? (
        /* Scan Screen */
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="text-base">Scan QR Code</CardTitle>
          </CardHeader>
          <CardContent>
            <BarcodeScanner
              onScan={handleScan}
              isActive={!isProcessing}
              placeholder="Scan item barcode or enter code..."
            />
          </CardContent>
        </Card>
      ) : (
        /* Checkout Details */
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-5 w-5 text-primary" />
              Checkout Details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Item info */}
            <div className="rounded-lg bg-secondary/30 p-3 space-y-1">
              <p className="font-medium">{scannedItem.description}</p>
              <p className="text-sm text-muted-foreground font-mono">{scannedItem.item_code}</p>
              <p className="text-sm text-muted-foreground">
                Available: <strong>{scannedItem.amount}</strong> units
              </p>
            </div>

            {/* Project dropdown */}
            <div className="space-y-1.5">
              <Label htmlFor="project-select">{projectLabel || "Project"} *</Label>
              <Select
                value={selectedProjectId}
                onValueChange={setSelectedProjectId}
              >
                <SelectTrigger id="project-select">
                  <SelectValue placeholder={`Select a ${(projectLabel || "project").toLowerCase()}...`} />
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

            {/* Quantity input */}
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

            {/* Actions */}
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleReset}
                disabled={isProcessing}
              >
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
      )}
    </div>
  );
}
