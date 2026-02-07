import { useEffect, useRef, useState, useCallback } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface BarcodeScannerProps {
  onScan: (code: string) => void;
  isActive: boolean;
  placeholder?: string;
  className?: string;
}

// Isolated scanner container that manages its own DOM
function ScannerContainer({ 
  onScan, 
  onError 
}: { 
  onScan: (code: string) => void; 
  onError: (error: string) => void;
}) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerIdRef = useRef(`scanner-${Date.now()}`);
  const [isScanning, setIsScanning] = useState(false);

  useEffect(() => {
    const containerId = containerIdRef.current;
    let scanner: Html5Qrcode | null = null;
    let mounted = true;

    const startScanner = async () => {
      try {
        scanner = new Html5Qrcode(containerId, {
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
            if (mounted) onScan(decodedText);
          },
          () => {} // Ignore failed scans
        );

        if (mounted) setIsScanning(true);
      } catch (error) {
        console.error("Scanner error:", error);
        if (mounted) onError("Camera access denied or unavailable");
      }
    };

    // Small delay to ensure container is in DOM
    const timer = setTimeout(startScanner, 50);

    return () => {
      mounted = false;
      clearTimeout(timer);
      
      // Synchronous cleanup before React removes the DOM
      if (scannerRef.current) {
        const s = scannerRef.current;
        scannerRef.current = null;
        
        // Use synchronous approach to avoid race condition
        try {
          if (s.isScanning) {
            s.stop().then(() => s.clear()).catch(() => {});
          } else {
            s.clear();
          }
        } catch {
          // Ignore - container may already be gone
        }
      }
      
      // Clear container contents before React tries to reconcile
      const container = document.getElementById(containerId);
      if (container) {
        while (container.firstChild) {
          container.removeChild(container.firstChild);
        }
      }
    };
  }, [onScan, onError]);

  return (
    <div
      id={containerIdRef.current}
      className={cn(
        "relative overflow-hidden rounded-xl border-2 border-dashed",
        isScanning ? "border-primary scanner-pulse" : "border-border"
      )}
      style={{ minHeight: 280 }}
    >
      {!isScanning && (
        <div className="absolute inset-0 flex items-center justify-center bg-secondary/50">
          <div className="text-center">
            <Camera className="h-12 w-12 mx-auto mb-2 text-muted-foreground animate-pulse" />
            <p className="text-sm text-muted-foreground">Starting camera...</p>
          </div>
        </div>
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

  const handleScannerError = useCallback((error: string) => {
    setScannerError(error);
    setUseCamera(false);
  }, []);

  const toggleMode = () => {
    setScannerError(null);
    setUseCamera(!useCamera);
    // Force new scanner instance when switching back to camera
    if (!useCamera) {
      setScannerKey(k => k + 1);
    }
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
        <Button
          variant={useCamera ? "default" : "outline"}
          size="sm"
          onClick={() => {
            if (!useCamera) toggleMode();
          }}
          className="flex-1"
        >
          <Camera className="h-4 w-4 mr-2" />
          Camera
        </Button>
        <Button
          variant={!useCamera ? "default" : "outline"}
          size="sm"
          onClick={() => {
            if (useCamera) toggleMode();
          }}
          className="flex-1"
        >
          <Keyboard className="h-4 w-4 mr-2" />
          Manual
        </Button>
      </div>

      {/* Scanner View */}
      {useCamera && isActive && !scannerError ? (
        <div className="relative">
          <ScannerContainer 
            key={scannerKey}
            onScan={onScan} 
            onError={handleScannerError} 
          />
        </div>
      ) : null}

      {/* Scanner Error */}
      {scannerError && useCamera && (
        <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-border" style={{ minHeight: 280 }}>
          <div className="absolute inset-0 flex items-center justify-center bg-secondary/50">
            <div className="text-center p-4">
              <CameraOff className="h-12 w-12 mx-auto mb-2 text-destructive" />
              <p className="text-sm text-destructive">{scannerError}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={toggleMode}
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
          />
          <Button type="submit" disabled={!manualCode.trim()}>
            Enter
          </Button>
        </form>
      )}
    </div>
  );
}
