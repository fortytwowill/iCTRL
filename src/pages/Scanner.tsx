import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Group, Select, Stack, Text, TextInput, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { CheckCircle2, Package, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { LoadError } from "@/components/common/LoadError";
import { BarcodeScanner } from "@/components/scanner/BarcodeScanner";
import { useCheckoutCart, type CheckoutLine, type ScannerPrefill } from "@/components/scanner/checkoutCart";
import { ScannedItemsList } from "@/components/scanner/ScannedItemsList";
import surfaces from "@/components/ui/surfaces.module.css";
import { useAuth } from "@/contexts/AuthContext";
import {
  useCheckoutItemsBatch,
  useItems,
  useItemReturnAllocations,
  useLookupItemByCode,
  useProjects,
  useReturnItem,
} from "@/hooks/useInventory";
import { useProjectLabel } from "@/hooks/useOrgSettings";
import { ApiError } from "@/lib/api";
import { playErrorBeep, playSuccessBeep } from "@/lib/beep";
import { notifyError } from "@/lib/notify";
import { parseQRCode } from "@/lib/qrParser";
import type { Item } from "@/types/inventory";

type ScannerMode = "checkout" | "return";

function offerUndo(label: string, undoLabel: string, undo: () => void) {
  const id = notifications.show({
    autoClose: 6000,
    message: (
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Text size="sm">{label}</Text>
        <Button
          variant="subtle"
          size="compact-sm"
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
  const location = useLocation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<ScannerMode>("checkout");
  const cart = useCheckoutCart();
  const [scannedItem, setScannedItem] = useState<Item | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [quantity, setQuantity] = useState(1);
  // A prefill applies once per history entry, even before the cleared route state renders.
  const appliedPrefill = useRef<string | null>(null);

  const { canWrite } = useAuth();
  const lookupItem = useLookupItemByCode();
  const checkoutItemsBatch = useCheckoutItemsBatch();
  const returnItem = useReturnItem();
  const isProcessing = lookupItem.isPending || checkoutItemsBatch.isPending || returnItem.isPending;

  const itemsQuery = useItems();
  const projectsQuery = useProjects();
  const { data: projects } = projectsQuery;
  const { data: projectLabel } = useProjectLabel();
  const allocationsQuery = useItemReturnAllocations(
    mode === "return" && scannedItem ? scannedItem.item_code : undefined,
  );
  const { data: returnAllocations, isLoading: allocationsLoading } = allocationsQuery;

  const activeProjects = useMemo(() => (projects ?? []).filter((project) => project.is_active), [projects]);
  const selectedReturnAllocation = returnAllocations?.find((entry) => entry.project_id === selectedProjectId);
  const checkoutTotalQuantity = cart.lines.reduce((sum, line) => sum + line.quantity, 0);

  // A draft card from the assistant hands over what to prefill; nothing is confirmed here.
  useEffect(() => {
    const prefill = (location.state as { aiDraft?: ScannerPrefill } | null)?.aiDraft;
    if (!prefill) return;
    const allItems = itemsQuery.data;
    const allProjects = projectsQuery.data;
    if (!allItems || !allProjects) return;
    if (appliedPrefill.current === location.key) return;
    appliedPrefill.current = location.key;
    const clearRoute = () => navigate(location.pathname, { replace: true, state: null });

    if (prefill.kind === "checkout") {
      const projectOk = allProjects.some(
        (project) => project.project_id === prefill.projectId && project.is_active,
      );
      const byCode = new Map(allItems.map((item) => [item.item_code.toLowerCase(), item]));
      const lines: CheckoutLine[] = [];
      for (const requested of prefill.items) {
        const item = byCode.get(requested.itemCode.toLowerCase());
        if (!item || item.amount <= 0) continue;
        if (lines.some((line) => line.item.item_code === item.item_code)) continue;
        const wanted = Math.min(requested.quantity, item.amount);
        if (wanted < 1) continue;
        lines.push({ item, quantity: wanted });
      }
      if (!projectOk || lines.length === 0) {
        notifyError(t("misc.aiDraftStale"));
        clearRoute();
        return;
      }
      cart.setLines(lines);
      setMode("checkout");
      setSelectedProjectId(prefill.projectId);
      clearRoute();
      return;
    }

    const item = allItems.find(
      (candidate) => candidate.item_code.toLowerCase() === prefill.itemCode.toLowerCase(),
    );
    const projectOk = allProjects.some((project) => project.project_id === prefill.projectId);
    if (!item || !projectOk) {
      notifyError(t("misc.aiDraftStale"));
      clearRoute();
      return;
    }
    setMode("return");
    setScannedItem(item);
    setSelectedProjectId(prefill.projectId);
    setQuantity(prefill.quantity);
    clearRoute();
  }, [location.key, location.pathname, location.state, navigate, itemsQuery.data, projectsQuery.data, cart, t]);

  const resetReturn = () => {
    setScannedItem(null);
    setSelectedProjectId("");
    setQuantity(1);
  };

  const handleClearAll = () => {
    const count = cart.lines.length;
    const projectId = selectedProjectId;
    const undoClear = cart.clear();
    setSelectedProjectId("");
    offerUndo(t("scanner.cleared", { count }), t("scanner.undo"), () => {
      undoClear();
      setSelectedProjectId((current) => current || projectId);
    });
  };

  const handleRemove = (code: string) => {
    offerUndo(t("scanner.removedItem", { code }), t("scanner.undo"), cart.remove(code));
  };

  const switchMode = (nextMode: ScannerMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    cart.clear();
    resetReturn();
  };

  // A role change can take writing away while the return form is open.
  if (mode === "return" && !canWrite) setMode("checkout");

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
    if (cart.lines.length === 0 || selectedProjectId || activeProjects.length !== 1) return;
    setSelectedProjectId(activeProjects[0].project_id);
  }, [activeProjects, cart.lines.length, selectedProjectId, mode]);

  useEffect(() => {
    if (mode !== "return") return;
    if (!scannedItem) return;
    // Keep a prefilled project and quantity while the allocations request is still loading.
    if (allocationsLoading) return;
    if (!returnAllocations || returnAllocations.length === 0) {
      setSelectedProjectId("");
      return;
    }
    const stillAvailable = returnAllocations.some((entry) => entry.project_id === selectedProjectId);
    if (!stillAvailable) {
      setSelectedProjectId(returnAllocations[0].project_id);
      setQuantity(1);
    }
  }, [mode, scannedItem, allocationsLoading, returnAllocations, selectedProjectId]);

  useEffect(() => {
    if (mode !== "return") return;
    if (!selectedReturnAllocation) return;
    setQuantity((prev) => Math.min(Math.max(1, prev), selectedReturnAllocation.allocated_quantity));
  }, [mode, selectedReturnAllocation]);

  const refuseScan = (message: string) => {
    playErrorBeep();
    notifications.show({ color: "red", message });
  };

  const handleScan = async (code: string) => {
    const parsed = parseQRCode(code);
    if (parsed.type === "project") {
      refuseScan(t("scanner.notAnItemCode"));
      return;
    }

    let item: Item;
    try {
      item = await lookupItem.mutateAsync(parsed.value);
    } catch (error) {
      const unknown = error instanceof ApiError && error.status === 404;
      refuseScan(unknown ? t("scanner.codeNotFound", { code: parsed.value }) : t("scanner.lookupFailed"));
      return;
    }

    if (mode === "return") {
      setScannedItem(item);
      setQuantity(1);
    } else if (item.amount <= 0) {
      refuseScan(t("scanner.outOfStockBang"));
      return;
    } else if (!cart.scan(item)) {
      refuseScan(t("scanner.maxQuantityReached", { code: item.item_code }));
      return;
    }
    playSuccessBeep();
    notifications.show({ color: "green", message: t("scanner.itemFound", { description: item.description }) });
  };

  const handleConfirmCheckout = async () => {
    try {
      const result = await checkoutItemsBatch.mutateAsync({
        project_id: selectedProjectId,
        items: cart.lines.map((line) => ({ item_code: line.item.item_code, quantity: line.quantity })),
      });
      notifications.show({
        color: "green",
        message: t("scanner.checkoutComplete", {
          count: result.total_unique_items,
          items: result.total_unique_items,
          total: result.total_quantity,
        }),
      });
      cart.clear();
      setSelectedProjectId("");
    } catch {
      // The hook showed the reason; the cart stays as it was.
    }
  };

  const handleConfirmReturn = async () => {
    if (!scannedItem) return;
    try {
      await returnItem.mutateAsync({
        project_id: selectedProjectId,
        item_code: scannedItem.item_code,
        quantity,
      });
      notifications.show({ color: "green", message: t("scanner.returnComplete") });
      resetReturn();
    } catch {
      // The hook showed the reason; the form stays as it was.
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
      <Title order={1} size="h2">{t("nav.scanner")}</Title>
      {mode === "return" && scannedItem ? (
        <Stack gap="lg">
          <Text size="lg" fw={600}>
            {t("scanner.returnDetails")}
          </Text>

          <Card withBorder variant="glass">
            <Card.Section p="md" pb="xs">
              <Group gap="xs">
                <Package size={16} style={{ color: "var(--mantine-color-blue-filled)" }} />
                <Title order={2} size="h4">{t("scanner.itemSummary")}</Title>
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
                <Title order={2} size="h4">{t("scanner.returnSetup")}</Title>
              </Group>
            </Card.Section>
            <Card.Section p="md" pt={0}>
              {allocationsQuery.isError ? (
                <LoadError
                  message={t("scanner.allocationsLoadFailed")}
                  onRetry={() => allocationsQuery.refetch()}
                />
              ) : allocationsQuery.isLoading ? (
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
                    label={`${projectLabel} *`}
                    placeholder={t("scanner.selectAllocation", {
                      project: projectLabel.toLowerCase(),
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
                            project: projectLabel,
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
                <Button variant="default" onClick={resetReturn} disabled={isProcessing}>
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
              isBusy={isProcessing}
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
          backgroundColor: "var(--mantine-color-body)",
        }}
      >
        <Button
          variant={mode === "checkout" ? "filled" : "subtle"}
          size="compact-sm"
          onClick={() => switchMode("checkout")}
          style={{ flex: 1 }}
        >
          {t("scanner.checkout")}
        </Button>
        <Button
          variant={mode === "return" ? "filled" : "subtle"}
          size="compact-sm"
          onClick={() => switchMode("return")}
          style={{ flex: 1 }}
          disabled={!canWrite}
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
                <Title order={2} size="h4">{t("scanner.scannedItems")}</Title>
              </Group>
            </Card.Section>
            <Card.Section p="md" pt={0}>
              <ScannedItemsList
                items={cart.lines}
                onUpdateQuantity={cart.changeQuantity}
                onRemove={handleRemove}
              />
            </Card.Section>
          </Card>

          <Card withBorder variant="glass">
            <Card.Section p="md">
              <Stack gap="sm">
                <Select
                  label={projectLabel}
                  placeholder={t("scanner.selectProject", {
                    project: projectLabel.toLowerCase(),
                  })}
                  data={projectSelectData}
                  value={selectedProjectId}
                  onChange={(v) => setSelectedProjectId(v || "")}
                  aria-label={projectLabel}
                />

                {projectsQuery.isError && (
                  <LoadError
                    message={t("scanner.projectsLoadFailed")}
                    onRetry={() => projectsQuery.refetch()}
                  />
                )}
                {projectsQuery.isSuccess && activeProjects.length === 0 && (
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
                    disabled={isProcessing || cart.lines.length === 0}
                  >
                    {t("scanner.clearAll")}
                  </Button>
                  <Button
                    size="compact-sm"
                    onClick={handleConfirmCheckout}
                    loading={checkoutItemsBatch.isPending}
                    disabled={isProcessing || cart.lines.length === 0 || !selectedProjectId}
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
