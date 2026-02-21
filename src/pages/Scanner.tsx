import { useState, useCallback, useRef, useEffect } from "react";
import { User, FolderKanban, RotateCcw, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BarcodeScanner } from "@/components/scanner/BarcodeScanner";
import { ScannerStep } from "@/components/scanner/ScannerStep";
import { ScannedItemsList } from "@/components/scanner/ScannedItemsList";
import { ScanStep, ScanSession } from "@/types/inventory";
import {
  useLookupPersonByBarcode,
  useLookupProjectByBarcode,
  useLookupItemByCode,
  useCheckoutItem,
  useProjectLabel,
} from "@/hooks/useInventory";
import { toast } from "sonner";
import {
  parseQRCode,
  validateQRForStep,
  playSuccessBeep,
  playErrorBeep,
} from "@/lib/qrParser";
import {
  trackScanStarted,
  trackScanSuccess,
  trackScanFailed,
  trackSessionCompleted,
} from "@/lib/analytics";

const SCAN_COOLDOWN_MS = 1500;
const INACTIVITY_TIMEOUT_MS = 60_000;

export default function Scanner() {
  const [currentStep, setCurrentStep] = useState<ScanStep>("person");
  const [session, setSession] = useState<ScanSession>({
    person: null,
    project: null,
    scannedItems: [],
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const lastScanRef = useRef<{ code: string; time: number } | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionStartTimeRef = useRef<number>(Date.now());
  const sessionRef = useRef(session);
  useEffect(() => { sessionRef.current = session; }, [session]);

  // Track when scanner is opened
  useEffect(() => {
    trackScanStarted();
  }, []);

  const handleReset = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setCurrentStep("person");
    setSession({ person: null, project: null, scannedItems: [] });
    lastScanRef.current = null;
  }, []);

  const resetTimeout = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      if (sessionRef.current.person) {
        toast.info("Session timed out due to inactivity. Resetting...");
        handleReset();
      }
    }, INACTIVITY_TIMEOUT_MS);
  }, [handleReset]);

  // Clear timeout on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const lookupPerson = useLookupPersonByBarcode();
  const lookupProject = useLookupProjectByBarcode();
  const lookupItem = useLookupItemByCode();
  const checkoutItem = useCheckoutItem();
  const { data: projectLabel } = useProjectLabel();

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
      
      // Validate the QR matches the current step
      const validation = validateQRForStep(parsed, currentStep);
      if (!validation.valid) {
        playErrorBeep();
        toast.error(validation.error);
        return;
      }

      // Use the extracted value (or raw code if no label found)
      const lookupValue = parsed.value;

      resetTimeout();
      setIsProcessing(true);

      const scanStartTime = Date.now();
      try {
        if (currentStep === "person") {
          const person = await lookupPerson.mutateAsync(lookupValue);
          setSession((s) => ({ ...s, person }));
          setCurrentStep("project");
          playSuccessBeep();
          toast.success(`Person recognized: ${lookupValue} — Welcome, ${person.name}!`);
          // Track successful person scan
          trackScanSuccess({ scanType: 'input', itemCount: 1, scanDurationMs: Date.now() - scanStartTime });
        } else if (currentStep === "project") {
          const project = await lookupProject.mutateAsync(lookupValue);
          setSession((s) => ({ ...s, project }));
          setCurrentStep("items");
          playSuccessBeep();
          toast.success(`Project recognized: ${lookupValue} — ${project.project_name}`);
          // Track successful project scan
          trackScanSuccess({ scanType: 'input', itemCount: 1, scanDurationMs: Date.now() - scanStartTime });
        } else if (currentStep === "items") {
          const item = await lookupItem.mutateAsync(lookupValue);

          // Check if item already scanned
          const existingIndex = session.scannedItems.findIndex(
            (s) => s.item.item_code === item.item_code
          );

          if (existingIndex >= 0) {
            // Increment quantity
            const existing = session.scannedItems[existingIndex];
            if (existing.quantity < item.amount) {
              setSession((s) => ({
                ...s,
                scannedItems: s.scannedItems.map((si, i) =>
                  i === existingIndex ? { ...si, quantity: si.quantity + 1 } : si
                ),
              }));
              playSuccessBeep();
              toast.success(`${item.description} qty: ${existing.quantity + 1}`);
            } else {
              playErrorBeep();
              toast.warning("Maximum available quantity reached");
            }
          } else {
            // Add new item
            if (item.amount > 0) {
              setSession((s) => ({
                ...s,
                scannedItems: [...s.scannedItems, { item, quantity: 1 }],
              }));
              playSuccessBeep();
              toast.success(`Added: ${item.description}`);
              // Track successful item scan
              trackScanSuccess({ scanType: 'input', itemCount: 1, scanDurationMs: Date.now() - scanStartTime });
            } else {
              playErrorBeep();
              toast.error("Item out of stock!");
              trackScanFailed({ errorType: 'out_of_stock', scanType: 'input' });
            }
          }
        }
      } catch (error) {
        playErrorBeep();
        const entityType = currentStep === "person" 
          ? "Person" 
          : currentStep === "project" 
          ? "Project" 
          : "Item";
        toast.error(
          `Code ${lookupValue} not found in the registry. Please check if the ${entityType.toLowerCase()} is registered.`
        );
        // Track scan failure
        trackScanFailed({ errorType: 'not_found', scanType: currentStep === 'items' ? 'input' : undefined });
      } finally {
        setIsProcessing(false);
      }
    },
    [currentStep, session.scannedItems, lookupPerson, lookupProject, lookupItem, resetTimeout]
  );

  const handleUpdateQuantity = (itemCode: string, delta: number) => {
    setSession((s) => ({
      ...s,
      scannedItems: s.scannedItems.map((si) =>
        si.item.item_code === itemCode
          ? { ...si, quantity: Math.max(1, si.quantity + delta) }
          : si
      ),
    }));
  };

  const handleRemoveItem = (itemCode: string) => {
    setSession((s) => ({
      ...s,
      scannedItems: s.scannedItems.filter((si) => si.item.item_code !== itemCode),
    }));
  };

  const handleCheckout = async () => {
    if (!session.person || !session.project || session.scannedItems.length === 0) return;

    const sessionDuration = Date.now() - sessionStartTimeRef.current;
    const totalItems = session.scannedItems.reduce((sum, item) => sum + item.quantity, 0);

    setIsProcessing(true);
    try {
      for (const { item, quantity } of session.scannedItems) {
        await checkoutItem.mutateAsync({
          person_id: session.person.person_id,
          project_id: session.project.project_id,
          item_code: item.item_code,
          quantity,
        });
      }
      toast.success("Checkout complete!");
      // Track session completed
      trackSessionCompleted({
        totalItems,
        sessionDurationMs: sessionDuration,
        scanType: 'output',
      });
      // Reset session timer
      sessionStartTimeRef.current = Date.now();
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
        <Button variant="outline" size="sm" onClick={handleReset}>
          <RotateCcw className="h-4 w-4 mr-2" />
          Reset
        </Button>
      </div>

      {/* Steps */}
      <div className="space-y-4">
        {/* Step 1: Person */}
        <ScannerStep
          step={1}
          title="Scan Person Badge"
          description="Identify who is checking out items"
          isActive={currentStep === "person"}
          isCompleted={!!session.person}
          completedValue={
            session.person && (
              <span className="flex items-center gap-2">
                <User className="h-4 w-4" />
                {session.person.name}
              </span>
            )
          }
        >
          <BarcodeScanner
            onScan={handleScan}
            isActive={currentStep === "person"}
            placeholder="Scan person badge or enter ID..."
          />
        </ScannerStep>

        {/* Step 2: Project */}
        <ScannerStep
          step={2}
          title={`Scan ${projectLabel || "Project"} Code`}
          description={`Which ${projectLabel || "project"} are these items for?`}
          isActive={currentStep === "project"}
          isCompleted={!!session.project}
          completedValue={
            session.project && (
              <span className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4" />
                {session.project.project_name}
              </span>
            )
          }
        >
          <BarcodeScanner
            onScan={handleScan}
            isActive={currentStep === "project"}
            placeholder={`Scan ${projectLabel || "project"} code or enter ID...`}
          />
        </ScannerStep>

        {/* Step 3: Items */}
        <ScannerStep
          step={3}
          title="Scan Items"
          description="Scan multiple items - same item increases quantity"
          isActive={currentStep === "items"}
          isCompleted={false}
        >
          <div className="space-y-4">
            <BarcodeScanner
              onScan={handleScan}
              isActive={currentStep === "items"}
              placeholder="Scan item barcode or enter code..."
            />

            <Card className="bg-secondary/30">
              <CardContent className="pt-4">
                <ScannedItemsList
                  items={session.scannedItems}
                  onUpdateQuantity={handleUpdateQuantity}
                  onRemove={handleRemoveItem}
                />
              </CardContent>
            </Card>

            {session.scannedItems.length > 0 && (
              <Button
                className="w-full"
                size="lg"
                onClick={handleCheckout}
                disabled={isProcessing}
              >
                <CheckCircle2 className="h-5 w-5 mr-2" />
                Complete Checkout ({session.scannedItems.reduce((s, i) => s + i.quantity, 0)} items)
              </Button>
            )}
          </div>
        </ScannerStep>
      </div>
    </div>
  );
}
