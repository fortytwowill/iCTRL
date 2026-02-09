import { useEffect, useRef, useState, useCallback } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, CameraOff, Keyboard, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const SCAN_COOLDOWN_MS = 1000;

interface BarcodeScannerProps {
  onScan: (code: string) => void;
  isActive: boolean;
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
  isLocked,
}: {
  onScan: (code: string) => void;
  onError: (error: string) => void;
  isLocked: boolean;
}) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const targetIdRef = useRef(makeScannerId());
  const [isScanning, setIsScanning] = useState(false);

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
            onScan(decodedText);
          },
          () => {}
        );

        if (alive) setIsScanning(true);
      } catch (error) {
        console.error("Scanner error:", error);
        if (alive) onError("Camera access denied or unavailable");
      }
    };

    // Delay a tick so the target div is surely in the DOM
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

      // Best-effort cleanup. Never directly remove DOM children here (React may still be unmounting).
      void (async () => {
        try {
          // stop() is required before clear() when scanning.
          // It may throw if already stopped/unmounted; swallow errors.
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
  }, [onScan, onError]);

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border-2 border-dashed transition-colors duration-300",
        isLocked 
          ? "border-warning bg-warning/10" 
          : isScanning 
            ? "border-primary scanner-pulse" 
            : "border-border"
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

      {/* Cooldown overlay */}
      {isLocked && (
        <div className="absolute inset-0 flex items-center justify-center bg-warning/20 z-10 pointer-events-none">
          <div className="text-center bg-background/90 px-4 py-2 rounded-lg shadow-lg">
            <Clock className="h-6 w-6 mx-auto mb-1 text-warning animate-spin" />
            <p className="text-sm font-medium text-warning">Wait...</p>
          </div>
        </div>
      )}

      {isScanning && !isLocked && (
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent scan-line" />
      )}
    </div>
  );
}

export function BarcodeScanner({
  onScan,
  isActive,
  placeholder = "Scan or enter code...",
  className,
}: BarcodeScannerProps) {
  const [useCamera, setUseCamera] = useState(true);
  const [manualCode, setManualCode] = useState("");
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerKey, setScannerKey] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const lastScanRef = useRef<string | null>(null);

  const handleScannerError = useCallback((error: string) => {
    setScannerError(error);
    setUseCamera(false);
  }, []);

  // Wrapped onScan with cooldown logic
  const handleScan = useCallback((code: string) => {
    // Ignore scans during cooldown
    if (isLocked) return;
    
    // Ignore duplicate consecutive scans
    if (lastScanRef.current === code) return;
    
    // Lock scanner and trigger callback
    setIsLocked(true);
    lastScanRef.current = code;
    
    // Call parent onScan immediately (feedback happens right away)
    onScan(code);
    
    // Unlock after cooldown
    setTimeout(() => {
      setIsLocked(false);
      lastScanRef.current = null;
    }, SCAN_COOLDOWN_MS);
  }, [isLocked, onScan]);

  const activateCamera = () => {
    setScannerError(null);
    setUseCamera(true);
    // Force fresh instance when enabling camera.
    setScannerKey((k) => k + 1);
  };

  const activateManual = () => {
    setScannerError(null);
    setUseCamera(false);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim() && !isLocked) {
      handleScan(manualCode.trim());
      setManualCode("");
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      {/* Mode Toggle */}
      <div className="flex gap-2">
        <Button
          variant={useCamera ? "default" : "outline"}
          size="sm"
          onClick={activateCamera}
          className="flex-1"
        >
          <Camera className="h-4 w-4 mr-2" />
          Camera
        </Button>
        <Button
          variant={!useCamera ? "default" : "outline"}
          size="sm"
          onClick={activateManual}
          className="flex-1"
        >
          <Keyboard className="h-4 w-4 mr-2" />
          Manual
        </Button>
      </div>

      {/* Scanner View */}
      {useCamera && isActive && !scannerError ? (
        <ScannerContainer 
          key={scannerKey} 
          onScan={handleScan} 
          onError={handleScannerError}
          isLocked={isLocked}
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
              <Button
                variant="outline"
                size="sm"
                onClick={activateManual}
                className="mt-4"
              >
                Use Manual Entry
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Entry */}
      {(!useCamera || !isActive) && (
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <Input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={placeholder}
            className="flex-1"
            autoFocus
            disabled={isLocked}
          />
          <Button type="submit" disabled={!manualCode.trim() || isLocked}>
            {isLocked ? "Wait..." : "Enter"}
          </Button>
        </form>
      )}
    </div>
  );
}