import { useEffect, useRef, useState } from "react";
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

export function BarcodeScanner({
  onScan,
  isActive,
  placeholder = "Scan or enter code...",
  className,
}: BarcodeScannerProps) {
  const [useCamera, setUseCamera] = useState(true);
  const [manualCode, setManualCode] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;

    const initScanner = async () => {
      if (!useCamera || !isActive) {
        await stopScanner();
        return;
      }

      // Small delay to ensure DOM is ready after any previous cleanup
      await new Promise(resolve => setTimeout(resolve, 100));
      
      if (mounted && useCamera && isActive) {
        startScanner();
      }
    };

    initScanner();

    return () => {
      mounted = false;
      stopScanner();
    };
  }, [useCamera, isActive]);

  const startScanner = async () => {
    if (!containerRef.current || scannerRef.current) return;

    try {
      setScannerError(null);
      const scanner = new Html5Qrcode("scanner-container", {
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
          onScan(decodedText);
        },
        () => {} // Ignore failed scans
      );

      setIsScanning(true);
    } catch (error) {
      console.error("Scanner error:", error);
      setScannerError("Camera access denied or unavailable");
      setUseCamera(false);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        const scanner = scannerRef.current;
        scannerRef.current = null;
        
        if (scanner.isScanning) {
          await scanner.stop();
        }
        scanner.clear();
      } catch (error) {
        // Ignore cleanup errors - DOM may already be cleared
      }
      setIsScanning(false);
    }
    
    // Manually clear the container to prevent React reconciliation issues
    const container = document.getElementById("scanner-container");
    if (container) {
      container.innerHTML = "";
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      onScan(manualCode.trim());
      setManualCode("");
    }
  };

  const toggleMode = () => {
    setUseCamera(!useCamera);
  };

  return (
    <div className={cn("space-y-4", className)}>
      {/* Mode Toggle */}
      <div className="flex gap-2">
        <Button
          variant={useCamera ? "default" : "outline"}
          size="sm"
          onClick={() => setUseCamera(true)}
          className="flex-1"
        >
          <Camera className="h-4 w-4 mr-2" />
          Camera
        </Button>
        <Button
          variant={!useCamera ? "default" : "outline"}
          size="sm"
          onClick={() => setUseCamera(false)}
          className="flex-1"
        >
          <Keyboard className="h-4 w-4 mr-2" />
          Manual
        </Button>
      </div>

      {/* Scanner View */}
      {useCamera && isActive ? (
        <div className="relative" key="scanner-view">
          <div
            id="scanner-container"
            ref={containerRef}
            className={cn(
              "relative overflow-hidden rounded-xl border-2 border-dashed",
              isScanning ? "border-primary scanner-pulse" : "border-border"
            )}
            style={{ minHeight: 280 }}
          >
            {!isScanning && !scannerError && (
              <div className="absolute inset-0 flex items-center justify-center bg-secondary/50">
                <div className="text-center">
                  <Camera className="h-12 w-12 mx-auto mb-2 text-muted-foreground animate-pulse" />
                  <p className="text-sm text-muted-foreground">Starting camera...</p>
                </div>
              </div>
            )}
            {scannerError && (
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
            )}
          </div>
          {isScanning && (
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent scan-line" />
          )}
        </div>
      ) : null}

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
