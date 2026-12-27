import { Minus, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Flex, Group, Stack, Text } from "@mantine/core";
import { EmptyState } from "@/components/common/EmptyState";
import type { CheckoutLine } from "@/components/scanner/checkoutCart";
import motionClasses from "@/components/ui/motion.module.css";
import surfaces from "@/components/ui/surfaces.module.css";

interface ScannedItemsListProps {
  items: readonly CheckoutLine[];
  onUpdateQuantity: (itemCode: string, delta: number) => void;
  onRemove: (itemCode: string) => void;
}

export function ScannedItemsList({ items, onUpdateQuantity, onRemove }: ScannedItemsListProps) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return <EmptyState message={t("scanner.noItemsScannedYet")} />;
  }

  return (
    <Stack gap="xs">
      {items.map(({ item, quantity }) => (
        <Flex
          key={item.item_code}
          className={motionClasses.successFlash}
          justify="space-between"
          p="xs"
          gap="xs"
          direction={{ base: "column", xs: "row" }}
          align={{ base: "stretch", xs: "center" }}
          style={{
            borderRadius: "var(--mantine-radius-lg)",
            border: "1px solid var(--mantine-color-default-border)",
            backgroundColor: "var(--mantine-color-body)",
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <Text size="sm" fw={500} truncate>
              {item.description}
            </Text>
            <Text size="xs" c="dimmed" ff="monospace">
              {item.item_code}
            </Text>
            <Text size="xs" c="dimmed" mt={4}>
              {t("scanner.available")} <strong>{item.amount}</strong>
            </Text>
          </div>

          <Group gap="xs" wrap="nowrap" justify="flex-end">
            <Button
              variant="default"
              size="compact-sm"
              onClick={() => onUpdateQuantity(item.item_code, -1)}
              disabled={quantity <= 1}
              aria-label={t("scanner.decreaseFor", { code: item.item_code })}
              className={surfaces.touchTarget}
              p={4}
            >
              <Minus size={12} />
            </Button>
            <Text size="sm" fw={700} w={24} ta="center">
              {quantity}
            </Text>
            <Button
              variant="default"
              size="compact-sm"
              onClick={() => onUpdateQuantity(item.item_code, 1)}
              disabled={quantity >= item.amount}
              aria-label={t("scanner.increaseFor", { code: item.item_code })}
              className={surfaces.touchTarget}
              p={4}
            >
              <Plus size={12} />
            </Button>
            <Button
              variant="subtle"
              color="red"
              size="compact-sm"
              onClick={() => onRemove(item.item_code)}
              aria-label={t("scanner.removeFromCheckout", { code: item.item_code })}
              className={surfaces.touchTarget}
              p={4}
            >
              <Trash2 size={14} />
            </Button>
          </Group>
        </Flex>
      ))}

      <Group
        justify="space-between"
        pt="xs"
        style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}
      >
        <Text size="sm" c="dimmed">
          {t("scanner.totalItemsLabel")}
        </Text>
        <Text size="sm" fw={700}>
          {items.reduce((sum, { quantity }) => sum + quantity, 0)}
        </Text>
      </Group>
    </Stack>
  );
}
