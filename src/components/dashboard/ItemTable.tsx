import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ActionIcon, Card, Checkbox, Group, Skeleton, Table, Text } from "@mantine/core";
import { QrCode } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AbcBadge } from "@/components/common/AbcBadge";
import { formatMoney } from "@/components/dashboard/formatMoney";
import type { ItemRow } from "@/components/dashboard/itemFilters";
import { QUANTITY_COLORS, StockStatusBadge } from "@/components/dashboard/StockStatusBadge";
import type { Item } from "@/types/inventory";
import type { AbcThresholds } from "@shared/stock";

interface ItemSelection {
  codes: ReadonlySet<string>;
  toggle: (codes: readonly string[], selected: boolean) => void;
}

export interface ItemListProps {
  rows: readonly ItemRow[];
  thresholds: AbcThresholds;
  isLoading: boolean;
  selection: ItemSelection | null;
  onShowQr: (item: Item) => void;
}

/**
 * Wider than a phone, so the Code column stays put while the others scroll under it. The
 * selection column is pinned beside it; one variable holds its width because the table
 * algorithm re-sizes columns and a fixed offset would drift.
 */
export function ItemTable({ rows, thresholds, isLoading, selection, onShowQr }: ItemListProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <Card withBorder padding={0} radius="md">
      {overflows && (
        <Text size="xs" c="dimmed" ta="center" py={4}>
          {t("dashboard.scrollSideways")}
        </Text>
      )}
      <div ref={scrollRef} style={{ overflowX: "auto" }}>
        <Table
          withTableBorder
          tabularNums
          miw={1100}
          style={{ "--select-col-w": "46px" } as CSSProperties}
        >
          <Table.Thead>
            <Table.Tr>
              {selection && (
                <Table.Th
                  w={46}
                  ta="center"
                  style={{
                    width: "var(--select-col-w)",
                    minWidth: "var(--select-col-w)",
                    position: "sticky",
                    left: 0,
                    zIndex: 3,
                    background: "var(--mantine-color-default)",
                  }}
                >
                  <Checkbox
                    checked={rows.length > 0 && rows.every(({ item }) => selection.codes.has(item.item_code))}
                    onChange={(e) => selection.toggle(rows.map(({ item }) => item.item_code), e.currentTarget.checked)}
                    aria-label={t("dashboard.selectVisible")}
                  />
                </Table.Th>
              )}
              <Table.Th
                w={140}
                fw={700}
                style={{
                  position: "sticky",
                  left: selection ? "var(--select-col-w)" : 0,
                  zIndex: 2,
                  background: "var(--mantine-color-default)",
                }}
              >
                {t("dashboard.colCode")}
              </Table.Th>
              <Table.Th w={80} fw={700}>
                {t("dashboard.colVendorCode")}
              </Table.Th>
              <Table.Th miw={340} fw={700}>
                {t("dashboard.colDescription")}
              </Table.Th>
              <Table.Th w={110} fw={700}>
                {t("dashboard.category")}
              </Table.Th>
              <Table.Th w={90} fw={700}>
                {t("dashboard.colVendor")}
              </Table.Th>
              <Table.Th w={40} ta="center" fw={700}>
                {t("dashboard.abc")}
              </Table.Th>
              <Table.Th w={50} ta="right" fw={700}>
                {t("dashboard.colQty")}
              </Table.Th>
              <Table.Th w={55} ta="right" fw={700}>
                {t("dashboard.colOptimal")}
              </Table.Th>
              <Table.Th w={85} ta="right" fw={700}>
                {t("dashboard.totalValue")}
              </Table.Th>
              <Table.Th w={190} ta="center" fw={700}>
                {t("dashboard.colStatus")}
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {isLoading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <Table.Tr key={i}>
                    {selection && (
                      <Table.Td ta="center">
                        <Skeleton h={16} w={16} mx="auto" />
                      </Table.Td>
                    )}
                    <Table.Td>
                      <Group gap="xs">
                        <Skeleton h={32} w={32} />
                        <Skeleton h={16} w={80} />
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={16} w={80} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={16} w={192} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={16} w={64} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={16} w={96} />
                    </Table.Td>
                    <Table.Td ta="right">
                      <Skeleton h={24} w={32} mx="auto" />
                    </Table.Td>
                    <Table.Td ta="right">
                      <Skeleton h={16} w={40} ml="auto" />
                    </Table.Td>
                    <Table.Td ta="right">
                      <Skeleton h={16} w={40} ml="auto" />
                    </Table.Td>
                    <Table.Td ta="right">
                      <Skeleton h={16} w={56} ml="auto" />
                    </Table.Td>
                    <Table.Td ta="center">
                      <Skeleton h={24} w={80} mx="auto" />
                    </Table.Td>
                  </Table.Tr>
                ))
              : rows.map((row) => {
                  const { item, status } = row;
                  return (
                    <Table.Tr key={item.item_code}>
                      {selection && (
                        <Table.Td
                          ta="center"
                          style={{
                            width: "var(--select-col-w)",
                            minWidth: "var(--select-col-w)",
                            position: "sticky",
                            left: 0,
                            zIndex: 2,
                            background: "var(--mantine-color-default)",
                          }}
                        >
                          <Checkbox
                            checked={selection.codes.has(item.item_code)}
                            onChange={(e) =>
                              selection.toggle([item.item_code], e.currentTarget.checked)
                            }
                            aria-label={t("dashboard.selectItem", { code: item.item_code })}
                          />
                        </Table.Td>
                      )}
                      <Table.Td
                        style={{
                          position: "sticky",
                          left: selection ? "var(--select-col-w)" : 0,
                          zIndex: 1,
                          background: "var(--mantine-color-default)",
                          borderRight: "1px solid var(--mantine-color-default-border)",
                        }}
                      >
                        <Group gap="xs" wrap="nowrap">
                          <ActionIcon
                            variant="subtle"
                            size="lg"
                            onClick={() => onShowQr(item)}
                            title={t("dashboard.generateQrCode")}
                            aria-label={t("dashboard.generateQrCodeFor", { code: item.item_code })}
                          >
                            <QrCode size={16} />
                          </ActionIcon>
                          <Text ff="monospace" fw={500} fz="sm" truncate>
                            {item.item_code}
                          </Text>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Text
                          ff="monospace"
                          c="dimmed"
                          fz="xs"
                          truncate
                          maw={90}
                          title={item.vendor_code || "-"}
                        >
                          {item.vendor_code || "-"}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text truncate title={item.description}>
                          {item.description}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="xs" c="dimmed" truncate maw={100} title={item.category || "-"}>
                          {item.category || "-"}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="xs" c="dimmed" truncate maw={110} title={item.vendors?.name || "-"}>
                          {item.vendors?.name || "-"}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="center">
                        <AbcBadge curve={item.abc_curve} />
                      </Table.Td>
                      <Table.Td ta="right" fw={700} c={QUANTITY_COLORS[status]}>
                        {item.amount}
                      </Table.Td>
                      <Table.Td ta="right" c="dimmed">
                        {item.optimal_inventory}
                      </Table.Td>
                      <Table.Td ta="right">{formatMoney(item.amount * item.unit_value)}</Table.Td>
                      <Table.Td ta="center">
                        <StockStatusBadge row={row} thresholds={thresholds} />
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
          </Table.Tbody>
        </Table>
      </div>
    </Card>
  );
}
