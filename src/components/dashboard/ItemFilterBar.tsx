import type { ReactNode } from "react";
import { ActionIcon, Flex, Group, Select, TextInput } from "@mantine/core";
import { Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { STATUS_LABEL_KEYS, type ItemFilterState } from "@/components/dashboard/itemFilters";
import type { Category, Location } from "@/types/inventory";
import type { StockStatus } from "@shared/stock";

/** Below about 120 px the clear button covers the middle of the control, so a click clears it. */
const SELECT_WIDTH = 140;

interface ItemFilterBarProps {
  filters: ItemFilterState;
  onChange: (change: Partial<ItemFilterState>) => void;
  categories: readonly Category[];
  locations: readonly Location[];
  children: ReactNode;
}

export function ItemFilterBar({ filters, onChange, categories, locations, children }: ItemFilterBarProps) {
  const { t } = useTranslation();

  const select = (
    field: Exclude<keyof ItemFilterState, "search">,
    placeholder: string,
    allLabel: string,
    options: { value: string; label: string }[],
  ) => (
    <Select
      value={filters[field] || null}
      onChange={(value) => onChange({ [field]: value ?? "" })}
      // "" for "all": a category can have any name, "all" included, but never an empty one.
      data={[{ value: "", label: allLabel }, ...options]}
      placeholder={placeholder}
      clearable
      clearButtonProps={{ size: "md" }}
      style={{ width: SELECT_WIDTH }}
    />
  );

  return (
    <Flex direction={{ base: "column", md: "row" }} gap="md" align={{ base: "stretch", md: "center" }}>
      <TextInput
        placeholder={t("dashboard.searchPlaceholder")}
        value={filters.search}
        onChange={(e) => onChange({ search: e.currentTarget.value })}
        leftSection={<Search size={16} />}
        rightSection={
          filters.search ? (
            <ActionIcon
              variant="subtle"
              size="md"
              onClick={() => onChange({ search: "" })}
              aria-label={t("dashboard.clearSearch")}
            >
              <X size={14} />
            </ActionIcon>
          ) : null
        }
        style={{ flex: 1 }}
      />

      <Group wrap="wrap" gap="xs">
        {select(
          "category",
          t("dashboard.category"),
          t("dashboard.allCategories"),
          categories.map(({ name }) => ({ value: name, label: name })),
        )}
        {select(
          "abc",
          t("dashboard.abc"),
          t("dashboard.allAbc"),
          ["A", "B", "C"].map((curve) => ({ value: curve, label: curve })),
        )}
        {select(
          "stock",
          t("dashboard.stock"),
          t("dashboard.allStock"),
          (Object.keys(STATUS_LABEL_KEYS) as StockStatus[]).map((status) => ({
            value: status,
            label: t(STATUS_LABEL_KEYS[status]),
          })),
        )}
        {select(
          "locationId",
          t("dashboard.location"),
          t("dashboard.allLocations"),
          locations
            .filter((location) => location.is_active || location.id === filters.locationId)
            .map(({ id, name, is_active }) => ({
              value: id,
              label: is_active ? name : t("dashboard.retiredLabel", { name }),
            })),
        )}
        {children}
      </Group>
    </Flex>
  );
}
