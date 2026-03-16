import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useItems } from "@/hooks/useInventory";
import { useMediaQuery } from "@/hooks/useMediaQuery";

interface BarcodeScannerProps {
  onScan: (code: string) => void;
  isActive: boolean;
  onCameraActivated?: () => void;
  placeholder?: string;
  className?: string;
}

function makeScannerId() {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `scanner-${uuid}`;
  return `scanner-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

/**
 * IMPORTANT: `html5-qrcode` mutates the DOM inside the target element (it can clear/replace children).
 * To avoid React DOM reconciliation errors, React must NOT render any children inside that target element.
 */
function ScannerContainer({
  onScan,
  onError,
  onStarted,
}: {
  onScan: (code: string) => void;
  onError: (error: string) => void;
  onStarted?: () => void;
}) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const targetIdRef = useRef(makeScannerId());
  const [isScanning, setIsScanning] = useState(false);

  // Use refs for callbacks so the effect doesn't re-run when they change
  const onScanRef = useRef(onScan);
  const onErrorRef = useRef(onError);
  const onStartedRef = useRef(onStarted);
  useEffect(() => { onScanRef.current = onScan; }, [onScan]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);
  useEffect(() => { onStartedRef.current = onStarted; }, [onStarted]);

  useEffect(() => {
    let alive = true;

    const start = async () => {
      try {
        const scanner = new Html5Qrcode(targetIdRef.current, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
          ],
          verbose: false,
        });

        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1,
          },
          (decodedText) => {
            if (!alive) return;
            globalThis.setTimeout(() => {
              onScanRef.current(decodedText);
            }, 1000);
          },
          () => {},
        );

        if (alive) {
          setIsScanning(true);
          onStartedRef.current?.();
        }
      } catch (error) {
        console.error("Scanner error:", error);
        if (alive) onErrorRef.current("Camera access denied or unavailable");
      }
    };

    const t = window.setTimeout(() => {
      start();
    }, 0);

    return () => {
      alive = false;
      window.clearTimeout(t);

      const scanner = scannerRef.current;
      scannerRef.current = null;
      setIsScanning(false);

      if (!scanner) return;

      void (async () => {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const anyScanner = scanner as any;
          if (anyScanner?.isScanning) {
            await scanner.stop();
          }
        } catch {
          // ignore
        }

        try {
          scanner.clear();
        } catch {
          // ignore
        }
      })();
    };
    // Stable effect — callbacks accessed via refs so scanner is not torn down on re-renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border-2 border-dashed",
        isScanning ? "border-primary scanner-pulse" : "border-border",
      )}
      style={{ minHeight: 280 }}
    >
      {/* The ONLY element html5-qrcode is allowed to mutate */}
      <div id={targetIdRef.current} className="absolute inset-0" />

      {!isScanning && (
        <div className="absolute inset-0 flex items-center justify-center bg-secondary/50">
          <div className="text-center">
            <Camera className="h-12 w-12 mx-auto mb-2 text-muted-foreground animate-pulse" />
            <p className="text-sm text-muted-foreground">Starting camera...</p>
          </div>
        </div>
      )}

      {isScanning && (
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent scan-line" />
      )}
    </div>
  );
}

export function BarcodeScanner({
  onScan,
  isActive,
  onCameraActivated,
  placeholder = "Scan or enter code...",
  className,
}: BarcodeScannerProps) {
  const [useCamera, setUseCamera] = useState(true);
  const [manualCode, setManualCode] = useState("");
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerKey, setScannerKey] = useState(0);
  const [isFocused, setIsFocused] = useState(false);

  // We check for isMobile to restrict the dropdown results count (desktop: 5, mobile: 3)
  const isMobile = useMediaQuery("(max-width: 640px)");
  const { data: items } = useItems();

  const filteredItems = useMemo(() => {
    if (!manualCode.trim() || !items) return [];

    const searchTerms = manualCode.toLowerCase().trim().split(/\s+/);
    
    return items
      .filter((item) => {
        const itemCodeMatch = item.item_code.toLowerCase();
        const vendorCodeMatch = (item.vendor_code || "").toLowerCase();
        const descriptionMatch = (item.description || "").toLowerCase();
        
        // Return true if ALL search terms find a match in at least one field
        return searchTerms.every(term => 
          itemCodeMatch.includes(term) || 
          vendorCodeMatch.includes(term) || 
          descriptionMatch.includes(term)
        );
      })
      .slice(0, isMobile ? 3 : 5); // Slice down the list size to not drown the UI
  }, [items, manualCode, isMobile]);

  const handleScannerError = useCallback((error: string) => {
    setScannerError(error);
    // Keep useCamera=true so the error panel renders (it requires useCamera to be true).
    // The user can explicitly switch to manual via the "Use Manual Entry" button inside the error panel.
  }, []);

  const activateCamera = () => {
    setScannerError(null);
    setUseCamera(true);
    setScannerKey((k) => k + 1);
  };

  const activateManual = () => {
    setScannerError(null);
    setUseCamera(false);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      onScan(manualCode.trim());
      setManualCode("");
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      {/* Mode Toggle */}
      <div className="flex gap-2">
        <Button variant={useCamera ? "default" : "outline"} size="sm" onClick={activateCamera} className="flex-1">
          <Camera className="h-4 w-4 mr-2" />
          Camera
        </Button>
        <Button variant={!useCamera ? "default" : "outline"} size="sm" onClick={activateManual} className="flex-1">
          <Keyboard className="h-4 w-4 mr-2" />
          Manual
        </Button>
      </div>

      {/* Scanner View */}
      {useCamera && isActive && !scannerError ? (
        <ScannerContainer
          key={scannerKey}
          onScan={onScan}
          onError={handleScannerError}
          onStarted={onCameraActivated}
        />
      ) : null}

      {/* Scanner Error */}
      {scannerError && useCamera && (
        <div
          className="relative overflow-hidden rounded-xl border-2 border-dashed border-border"
          style={{ minHeight: 280 }}
        >
          <div className="absolute inset-0 flex items-center justify-center bg-secondary/50">
            <div className="text-center p-4">
              <CameraOff className="h-12 w-12 mx-auto mb-2 text-destructive" />
              <p className="text-sm text-destructive">{scannerError}</p>
              <Button variant="outline" size="sm" onClick={activateManual} className="mt-4">
                Use Manual Entry
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Entry */}
      {(!useCamera || !isActive) && (
        <form onSubmit={handleManualSubmit} className="flex flex-col gap-2 sm:flex-row relative">
          <div className="relative w-full sm:flex-1">
            <Input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => {
                // Delay hiding dropdown so clicks can register on the <li> elements
                setTimeout(() => setIsFocused(false), 150);
              }}
              placeholder={placeholder}
              className="w-full"
              autoFocus
            />
            {/* Auto-complete Dropdown */}
            {isFocused && filteredItems.length > 0 && (
              <ul className="absolute left-0 mt-1 w-full max-h-[300px] overflow-auto rounded-md border border-border bg-popover shadow-md z-50">
                {filteredItems.map((item) => (
                  <li
                    key={item.item_code}
                    className="cursor-pointer px-3 py-2 text-sm text-popover-foreground hover:bg-muted"
                    onMouseDown={(e) => {
                      e.preventDefault(); // Prevents input from losing focus immediately BEFORE the click fires
                      setManualCode("");
                      onScan(item.item_code);
                    }}
                  >
                    <div className="font-semibold flex items-center gap-2">
                      <span>{item.item_code}</span>
                      {item.vendor_code && (
                        <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground overflow-hidden text-ellipsis whitespace-nowrap max-w-[120px]">
                          {item.vendor_code}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{item.description}</div>
                  </li>
                ))}
              </ul>
            )}
            
            {/* No items found visual cue */}
            {isFocused && manualCode.trim().length > 0 && filteredItems.length === 0 && items && (
              <div className="absolute left-0 mt-1 w-full rounded-md border border-border bg-popover shadow-md z-50 p-3 text-sm text-muted-foreground text-center">
                No items found
              </div>
            )}
          </div>
          <Button type="submit" className="w-full sm:w-auto" disabled={!manualCode.trim()}>
            Enter
          </Button>
        </form>
      )}
    </div>
  );
}
