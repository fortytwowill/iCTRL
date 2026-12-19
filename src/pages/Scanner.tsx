import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Package, Undo2 } from "lucide-react";
import { Button, Card, TextInput, Select, Text, Stack, Group } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { BarcodeScanner } from "@/components/scanner/BarcodeScanner";
import { ScannedItemsList } from "@/components/scanner/ScannedItemsList";
import { Item, ScannedCheckoutItem, restoreScannedItem } from "@/types/inventory";
import {
  useLookupItemByCode,
  useCheckoutItemsBatch,
  useProjects,
  useProjectLabel,
  useReturnItem,
  useItemReturnAllocations,
} from "@/hooks/useInventory";
import { useAuth } from "@/contexts/AuthContext";
import { parseQRCode, validateQRForStep, playSuccessBeep, playErrorBeep } from "@/lib/qrParser";
import surfaces from "@/components/ui/surfaces.module.css";
const SCAN_COOLDOWN_MS = 1500;
type ScannerMode = "checkout" | "return";

/** A toast with an Undo button, for removals that have no confirm step. */
function offerUndo(label: string, undoLabel: string, undo: () => void) {
  // show() returns the id it generated. crypto.randomUUID is not used: it
  // does not exist on the plain-HTTP LAN origins phones reach this page from.
  const id = notifications.show({
    autoClose: 6000,
    message: (
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Text size="sm">{label}</Text>
        <Button
          variant="subtle"
          size="compact-sm"
          className={surfaces.touchTarget}
          onClick={() => {
            undo();
            notifications.hide(id);
          }}
        >
          {undoLabel}
        </Button>
      </Group>
    ),
  });
}

export default function Scanner() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<ScannerMode>("checkout");
  const [scannedItems, setScannedItems] = useState<ScannedCheckoutItem[]>([]);
  const [scannedItem, setScannedItem] = useState<Item | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const lastScanRef = useRef<{ code: string; time: number } | null>(null);
  const checkoutSessionStartedAtRef = useRef<number | null>(null);

  const { isReadOnly } = useAuth();
  const canUseReturnMode = !isReadOnly;
  const lookupItem = useLookupItemByCode();
  const checkoutItemsBatch = useCheckoutItemsBatch();
  const returnItem = useReturnItem();
  const { data: projects } = useProjects();
  const { data: projectLabel } = useProjectLabel();
  const { data: returnAllocations, isLoading: allocationsLoading } = useItemReturnAllocations(
    mode === "return" && scannedItem ? scannedItem.item_code : undefined,
  );

  const activeProjects = useMemo(
    () => (projects || []).filter((project) => project.is_active !== false),
    [projects],
  );

  const selectedReturnAllocation = useMemo(
    () => returnAllocations?.find((entry) => entry.project_id === selectedProjectId),
    [returnAllocations, selectedProjectId],
  );

  const checkoutTotalQuantity = useMemo(
    () => scannedItems.reduce((sum, entry) => sum + entry.quantity, 0),
    [scannedItems],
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

  const handleClearAll = () => {
    const snapshot = {
      items: scannedItems,
      projectId: selectedProjectId,
      startedAt: checkoutSessionStartedAtRef.current,
    };
    handleReset();
    offerUndo(t("scanner.cleared", { count: snapshot.items.length }), t("scanner.undo"), () => {
      // Only into an empty list: anything scanned since the clear stays.
      setScannedItems((prev) => (prev.length === 0 ? snapshot.items : prev));
      setSelectedProjectId((prev) => prev || snapshot.projectId);
      checkoutSessionStartedAtRef.current ??= snapshot.startedAt;
    });
  };

  const addOrIncrementScannedItem = useCallback(
    (item: Item) => {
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
        notifications.show({
          color: "red",
          message: t("scanner.maxQuantityReached", { code: item.item_code }),
        });
        return false;
      }

      return true;
    },
    [t],
  );

  const updateScannedItemQuantity = useCallback((itemCode: string, delta: number) => {
    setScannedItems((prev) =>
      prev.map((entry) => {
        if (entry.item.item_code !== itemCode) return entry;
        const nextQuantity = Math.max(1, Math.min(entry.item.amount, entry.quantity + delta));
        return { ...entry, quantity: nextQuantity };
      }),
    );
  }, []);

  const removeScannedItem = useCallback(
    (itemCode: string) => {
      const index = scannedItems.findIndex((entry) => entry.item.item_code === itemCode);
      if (index === -1) return;
      const removed = scannedItems[index];
      setScannedItems((prev) => prev.filter((entry) => entry.item.item_code !== itemCode));
      offerUndo(t("scanner.removedItem", { code: itemCode }), t("scanner.undo"), () =>
        setScannedItems((prev) => restoreScannedItem(prev, removed, index)),
      );
    },
    [scannedItems, t],
  );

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
        notifications.show({ color: "red", message: validation.error });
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
            notifications.show({ color: "red", message: t("scanner.outOfStockBang") });
            return;
          }

          const didAdd = addOrIncrementScannedItem(item);
          if (!didAdd) return;
        } else {
          setScannedItem(item);
          setQuantity(1);
        }

        playSuccessBeep();
        notifications.show({
          color: "green",
          message: t("scanner.itemFound", { description: item.description }),
        });
      } catch {
        playErrorBeep();
        notifications.show({
          color: "red",
          message: t("scanner.codeNotFound", { code: lookupValue }),
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [lookupItem, mode, addOrIncrementScannedItem, t],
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

      notifications.show({
        color: "green",
        message: t("scanner.checkoutComplete", {
          count: result.total_unique_items,
          items: result.total_unique_items,
          total: result.total_quantity,
        }),
      });

      handleReset();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmReturn = async () => {
    if (!scannedItem || !selectedProjectId || !selectedReturnAllocation) return;

    const safeQuantity = Math.min(quantity, selectedReturnAllocation.allocated_quantity);
    if (safeQuantity <= 0) {
      notifications.show({ color: "red", message: t("scanner.returnQuantityGreaterZero") });
      return;
    }

    setIsProcessing(true);
    try {
      await returnItem.mutateAsync({
        project_id: selectedProjectId,
        item_code: scannedItem.item_code,
        quantity: safeQuantity,
      });
      notifications.show({ color: "green", message: t("scanner.returnComplete") });
      handleReset();
    } finally {
      setIsProcessing(false);
    }
  };

  const projectSelectData = useMemo(
    () => activeProjects.map((p) => ({ value: p.project_id, label: p.project_name })),
    [activeProjects],
  );

  const returnAllocationsSelectData = useMemo(
    () =>
      (returnAllocations || []).map((a) => ({
        value: a.project_id,
        label: t("scanner.allocatedOption", { name: a.project_name, quantity: a.allocated_quantity }),
      })),
    [returnAllocations, t],
  );

  return (
    <Stack gap="md" maw={512} mx="auto">
      {mode === "return" && scannedItem ? (
        <Stack gap="lg">
          <Text size="lg" fw={600}>
            {t("scanner.returnDetails")}
          </Text>

          <Card withBorder variant="glass">
            <Card.Section p="md" pb="xs">
              <Group gap="xs">
                <Package size={16} style={{ color: "var(--mantine-color-blue-filled)" }} />
                <Text fw={600}>{t("scanner.itemSummary")}</Text>
              </Group>
            </Card.Section>
            <Card.Section p="md" pt={0}>
              <div
                style={{
                  borderRadius: "var(--mantine-radius-xl)",
                  backgroundColor: "var(--mantine-color-gray-light-hover)",
                  padding: 16,
                }}
              >
                <Text fw={600}>{scannedItem.description}</Text>
                <Text size="sm" c="dimmed" ff="monospace" mt={4}>
                  {scannedItem.item_code}
                </Text>
                <Text size="sm" c="dimmed" mt="sm">
                  {t("scanner.currentInventory")} <strong>{scannedItem.amount}</strong> {t("scanner.units")}
                </Text>
                <Text size="xs" fw={600} tt="uppercase" c="blue" mt={4}>
                  {t("scanner.readyToReturn")}
                </Text>
              </div>
            </Card.Section>
          </Card>

          <Card withBorder variant="glass">
            <Card.Section p="md" pb="xs">
              <Group gap="xs">
                <Undo2 size={16} style={{ color: "var(--mantine-color-blue-filled)" }} />
                <Text fw={600}>{t("scanner.returnSetup")}</Text>
              </Group>
            </Card.Section>
            <Card.Section p="md" pt={0}>
              {allocationsLoading ? (
                <Text size="sm" c="dimmed">
                  {t("scanner.loadingAllocated")}
                </Text>
              ) : !returnAllocations || returnAllocations.length === 0 ? (
                <div
                  style={{
                    borderRadius: "var(--mantine-radius-xl)",
                    border: "1px solid var(--mantine-color-orange-light)",
                    backgroundColor: "var(--mantine-color-orange-light-hover)",
                    padding: 16,
                  }}
                >
                  <Text size="sm" c="orange">
                    {t("scanner.noActiveAllocations")}
                  </Text>
                </div>
              ) : (
                <Stack gap="md">
                  <Select
                    label={`${projectLabel || t("scanner.project")} *`}
                    placeholder={t("scanner.selectAllocation", {
                      project: (projectLabel || t("scanner.projectLower")).toLowerCase(),
                    })}
                    data={returnAllocationsSelectData}
                    value={selectedProjectId}
                    onChange={(v) => setSelectedProjectId(v || "")}
                  />

                  <TextInput
                    label={t("scanner.returnQuantity")}
                    type="number"
                    min={1}
                    max={selectedReturnAllocation?.allocated_quantity || 1}
                    value={quantity}
                    onChange={(e) => {
                      const maxQty = selectedReturnAllocation?.allocated_quantity || 1;
                      setQuantity(Math.min(maxQty, Math.max(1, parseInt(e.currentTarget.value, 10) || 1)));
                    }}
                    description={
                      selectedReturnAllocation
                        ? t("scanner.allocatedToThis", {
                            project: projectLabel || t("scanner.projectLower"),
                            quantity: selectedReturnAllocation.allocated_quantity,
                          })
                        : undefined
                    }
                  />
                </Stack>
              )}
            </Card.Section>
          </Card>

          <Card withBorder variant="glass">
            <Card.Section p="md" pt="lg">
              <Group gap="xs" grow>
                <Button variant="default" onClick={handleReset} disabled={isProcessing}>
                  {t("common.cancel")}
                </Button>
                <Button
                  onClick={handleConfirmReturn}
                  leftSection={<Undo2 size={16} />}
                  loading={returnItem.isPending}
                  disabled={
                    isProcessing ||
                    !selectedProjectId ||
                    !selectedReturnAllocation ||
                    quantity < 1 ||
                    quantity > selectedReturnAllocation.allocated_quantity
                  }
                >
                  {t("scanner.confirmReturn")}
                </Button>
              </Group>
            </Card.Section>
          </Card>
        </Stack>
      ) : (
        <Card withBorder variant="glass">
          <Card.Section p="md">
            <BarcodeScanner
              onScan={handleScan}
              isActive={!isProcessing}
              placeholder={t("scanner.manualPlaceholder")}
            />
          </Card.Section>
        </Card>
      )}

      <Group
        gap={4}
        p={4}
        style={{
          borderRadius: "var(--mantine-radius-lg)",
          border: "1px solid var(--mantine-color-default-border)",
          backgroundColor: "var(--mantine-color-card)",
        }}
      >
        <Button
          variant={mode === "checkout" ? "filled" : "subtle"}
          size="compact-sm"
          onClick={() => handleModeChange("checkout")}
          className={surfaces.touchTarget}
          style={{ flex: 1 }}
        >
          {t("scanner.checkout")}
        </Button>
        <Button
          variant={mode === "return" ? "filled" : "subtle"}
          size="compact-sm"
          onClick={() => handleModeChange("return")}
          className={surfaces.touchTarget}
          style={{ flex: 1 }}
          disabled={!canUseReturnMode}
        >
          {t("scanner.returnItems")}
        </Button>
      </Group>

      {mode === "checkout" && (
        <>
          <Card withBorder variant="glass">
            <Card.Section p="md" pb="xs">
              <Group gap="xs">
                <Package size={16} style={{ color: "var(--mantine-color-blue-filled)" }} />
                <Text fw={600}>{t("scanner.scannedItems")}</Text>
              </Group>
            </Card.Section>
            <Card.Section p="md" pt={0}>
              <ScannedItemsList
                items={scannedItems}
                onUpdateQuantity={updateScannedItemQuantity}
                onRemove={removeScannedItem}
              />
            </Card.Section>
          </Card>

          <Card withBorder variant="glass">
            <Card.Section p="md">
              <Stack gap="sm">
                <Select
                  label={projectLabel || t("scanner.project")}
                  placeholder={t("scanner.selectProject", {
                    project: (projectLabel || t("scanner.projectLower")).toLowerCase(),
                  })}
                  data={projectSelectData}
                  value={selectedProjectId}
                  onChange={(v) => setSelectedProjectId(v || "")}
                  aria-label={projectLabel || t("scanner.project")}
                />

                {activeProjects.length === 0 && (
                  <div
                    style={{
                      borderRadius: "var(--mantine-radius-lg)",
                      border: "1px solid var(--mantine-color-orange-light)",
                      backgroundColor: "var(--mantine-color-orange-light-hover)",
                      padding: 12,
                    }}
                  >
                    <Text size="sm" c="orange">
                      {t("scanner.noActiveProjects")}
                    </Text>
                  </div>
                )}

                <Group gap="xs" wrap="wrap">
                  <Button
                    variant="default"
                    size="compact-sm"
                    onClick={handleClearAll}
                    className={surfaces.touchTarget}
                    disabled={isProcessing || scannedItems.length === 0}
                  >
                    {t("scanner.clearAll")}
                  </Button>
                  <Button
                    size="compact-sm"
                    onClick={handleConfirmCheckout}
                    loading={checkoutItemsBatch.isPending}
                    className={surfaces.touchTarget}
                    disabled={isProcessing || scannedItems.length === 0 || !selectedProjectId}
                    leftSection={<CheckCircle2 size={16} />}
                    style={{ flex: 1 }}
                  >
                    {t("scanner.completeCheckout", { count: checkoutTotalQuantity })}
                  </Button>
                </Group>
              </Stack>
            </Card.Section>
          </Card>
        </>
      )}
    </Stack>
  );
}
