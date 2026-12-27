import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import { Button, TextInput, Text, Stack, Group, Flex, Combobox, useCombobox } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useItems } from "@/hooks/useInventory";
import surfaces from "@/components/ui/surfaces.module.css";

const REPORT_DELAY_MS = 1000;
/** The camera reads a code ten times a second; the same one counts again only after this. */
const REPEAT_AFTER_MS = 1500;

interface BarcodeScannerProps {
  onScan: (code: string) => void;
  isBusy: boolean;
  placeholder?: string;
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
  onDecode,
  onError,
}: {
  onDecode: (code: string) => void;
  onError: (error: string) => void;
}) {
  const { t } = useTranslation();
  const targetIdRef = useRef(makeScannerId());
  const [isScanning, setIsScanning] = useState(false);

  // Read through refs, so a new callback does not restart the camera.
  const onDecodeRef = useRef(onDecode);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onDecodeRef.current = onDecode;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let alive = true;
    let scanner: Html5Qrcode | null = null;

    const release = async (running: Html5Qrcode) => {
      try {
        if (running.isScanning) await running.stop();
        running.clear();
      } catch {
        // Already stopped, or its element is gone with the page.
      }
    };

    const start = async () => {
      try {
        scanner = new Html5Qrcode(targetIdRef.current, {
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

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1,
          },
          (code) => {
            if (alive) onDecodeRef.current(code);
          },
          () => {},
        );

        if (alive) setIsScanning(true);
        // Left while the camera was starting: the cleanup below found nothing running yet.
        else await release(scanner);
      } catch (error) {
        console.error("Scanner error:", error);
        if (alive) onErrorRef.current(t("scanner.cameraAccessDenied"));
      }
    };

    // Deferred, so that StrictMode's throw-away first mount never opens the camera.
    const timer = window.setTimeout(() => void start(), 0);

    return () => {
      alive = false;
      window.clearTimeout(timer);
      setIsScanning(false);
      if (scanner) void release(scanner);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: "var(--mantine-radius-xl)",
        border: `2px dashed ${isScanning ? "var(--mantine-color-blue-filled)" : "var(--mantine-color-default-border)"}`,
        minHeight: 280,
      }}
    >
      <div id={targetIdRef.current} style={{ position: "absolute", inset: 0 }} />

      {!isScanning && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "var(--mantine-color-gray-light-hover)",
          }}
        >
          <div style={{ textAlign: "center" }}>
            <Camera size={48} style={{ margin: "0 auto 8px", color: "var(--mantine-color-dimmed)" }} />
            <Text size="sm" c="dimmed">
              {t("scanner.startingCamera")}
            </Text>
          </div>
        </div>
      )}

      {isScanning && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            height: 4,
            background:
              "linear-gradient(to right, transparent, var(--mantine-color-blue-filled), transparent)",
          }}
        />
      )}
    </div>
  );
}

export function BarcodeScanner({ onScan, isBusy, placeholder }: BarcodeScannerProps) {
  const { t } = useTranslation();
  const placeholderText = placeholder ?? t("scanner.scanOrEnterCode");
  const [useCamera, setUseCamera] = useState(true);
  const [manualCode, setManualCode] = useState("");
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerKey, setScannerKey] = useState(0);
  const combobox = useCombobox({ onDropdownClose: () => combobox.resetSelectedOption() });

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

        return searchTerms.every(
          (term) =>
            itemCodeMatch.includes(term) || vendorCodeMatch.includes(term) || descriptionMatch.includes(term),
        );
      })
      .slice(0, isMobile ? 3 : 5);
  }, [items, manualCode, isMobile]);

  // Lives here and not in ScannerContainer, which restarts with the camera.
  const reporting = useRef<{ timer?: number; last?: { code: string; time: number } }>({});
  useEffect(() => {
    const { current } = reporting;
    return () => window.clearTimeout(current.timer);
  }, []);
  const isBusyRef = useRef(isBusy);
  useEffect(() => {
    isBusyRef.current = isBusy;
  });

  const handleDecode = (code: string) => {
    const { current } = reporting;
    const repeated = current.last?.code === code && Date.now() - current.last.time < REPEAT_AFTER_MS;
    if (isBusyRef.current || current.timer !== undefined || repeated) return;
    current.timer = window.setTimeout(() => {
      current.timer = undefined;
      if (isBusyRef.current) return;
      current.last = { code, time: Date.now() };
      onScanRef.current(code);
    }, REPORT_DELAY_MS);
  };
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  });

  const activateCamera = () => {
    setScannerError(null);
    setUseCamera(true);
    setScannerKey((k) => k + 1);
  };

  const activateManual = () => {
    setScannerError(null);
    setUseCamera(false);
  };

  const submitCode = (code: string) => {
    if (isBusy || !code.trim()) return;
    onScan(code.trim());
    setManualCode("");
    combobox.closeDropdown();
  };

  return (
    <Stack gap="md">
      {useCamera && !scannerError ? (
        <ScannerContainer key={scannerKey} onDecode={handleDecode} onError={setScannerError} />
      ) : null}

      {scannerError && useCamera && (
        <div
          style={{
            position: "relative",
            overflow: "hidden",
            borderRadius: "var(--mantine-radius-xl)",
            border: "2px dashed var(--mantine-color-default-border)",
            minHeight: 280,
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "var(--mantine-color-gray-light-hover)",
            }}
          >
            <div style={{ textAlign: "center", padding: 16 }}>
              <CameraOff
                size={48}
                style={{ margin: "0 auto 8px", color: "var(--mantine-color-red-filled)" }}
              />
              <Text size="sm" c="red">
                {scannerError}
              </Text>
              <Button
                variant="default"
                size="compact-sm"
                onClick={activateManual}
                mt="md"
                className={surfaces.touchTarget}
              >
                {t("scanner.useManualEntry")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {(!useCamera || scannerError) && (
        <Flex
          component="form"
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault();
            submitCode(manualCode);
          }}
          direction={{ base: "column", sm: "row" }}
          gap={8}
        >
          {/* A Combobox: its dropdown is portalled, so the card cannot clip the suggestions. */}
          <Combobox store={combobox} onOptionSubmit={submitCode}>
            <Combobox.Target>
              <TextInput
                value={manualCode}
                onChange={(e) => {
                  setManualCode(e.currentTarget.value);
                  combobox.openDropdown();
                }}
                onFocus={() => combobox.openDropdown()}
                onBlur={() => combobox.closeDropdown()}
                placeholder={placeholderText}
                style={{ flex: 1 }}
                autoFocus
              />
            </Combobox.Target>
            <Combobox.Dropdown hidden={!manualCode.trim() || !items}>
              <Combobox.Options mah={300} style={{ overflowY: "auto" }}>
                {filteredItems.map((item) => (
                  <Combobox.Option value={item.item_code} key={item.item_code}>
                    <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
                      <span>{item.item_code}</span>
                      {item.vendor_code && (
                        <span
                          style={{
                            borderRadius: "var(--mantine-radius-sm)",
                            backgroundColor: "var(--mantine-color-gray-light)",
                            padding: "2px 6px",
                            fontSize: 10,
                            fontWeight: 500,
                            color: "var(--mantine-color-dimmed)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            maxWidth: 120,
                          }}
                        >
                          {item.vendor_code}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--mantine-color-dimmed)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.description}
                    </div>
                  </Combobox.Option>
                ))}
                {filteredItems.length === 0 && <Combobox.Empty>{t("scanner.noItemsFound")}</Combobox.Empty>}
              </Combobox.Options>
            </Combobox.Dropdown>
          </Combobox>
          <Button type="submit" disabled={isBusy || !manualCode.trim()}>
            {t("scanner.enter")}
          </Button>
        </Flex>
      )}

      <Group gap="xs">
        <Button
          variant={useCamera ? "filled" : "default"}
          size="compact-sm"
          onClick={activateCamera}
          className={surfaces.touchTarget}
          style={{ flex: 1 }}
        >
          <Camera size={16} style={{ marginRight: 8 }} />
          {t("scanner.camera")}
        </Button>
        <Button
          variant={!useCamera ? "filled" : "default"}
          size="compact-sm"
          onClick={activateManual}
          className={surfaces.touchTarget}
          style={{ flex: 1 }}
        >
          <Keyboard size={16} style={{ marginRight: 8 }} />
          {t("scanner.manual")}
        </Button>
      </Group>
    </Stack>
  );
}
