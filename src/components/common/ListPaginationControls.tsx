import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Flex, Group, Select, Text, type GroupProps } from "@mantine/core";
import surfaces from "@/components/ui/surfaces.module.css";

const PAGE_SIZE_OPTIONS = [10, 20, 40, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;

interface PageSizeSelectorProps {
  pageSize: number;
  onPageSizeChange: (pageSize: number) => void;
  justify?: GroupProps["justify"];
}

interface PageNavigationProps {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

export function PageSizeSelector({ pageSize, onPageSizeChange, justify }: PageSizeSelectorProps) {
  const { t } = useTranslation();
  return (
    <Group gap="xs" justify={justify}>
      <Text size="sm" c="dimmed">
        {t("misc.rowsPerPage")}
      </Text>
      <Select
        aria-label={t("misc.rowsPerPage")}
        value={String(pageSize)}
        onChange={(value) => value && onPageSizeChange(Number(value))}
        data={PAGE_SIZE_OPTIONS.map((size) => ({ value: String(size), label: String(size) }))}
        size="xs"
        w={80}
      />
    </Group>
  );
}

export function PageNavigation({
  totalItems,
  page,
  pageSize,
  onPageChange,
  itemLabel,
}: PageNavigationProps) {
  const { t } = useTranslation();
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  if (totalPages <= 1) {
    return null;
  }

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);

  return (
    <Flex
      direction={{ base: "column", sm: "row" }}
      align={{ base: "flex-start", sm: "center" }}
      justify="space-between"
      gap="sm"
    >
      <Text size="sm" c="dimmed">
        {t("misc.showingRange", { start, end, total: totalItems, itemLabel: itemLabel ?? t("misc.items") })}
      </Text>
      <Group gap="xs">
        <Button
          variant="default"
          size="compact-sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label={t("misc.previousPage")}
          className={surfaces.touchTarget}
        >
          <ChevronLeft size={16} />
        </Button>
        <Text size="sm" c="dimmed" style={{ minWidth: 80, textAlign: "center" }}>
          {t("misc.pageOf", { page: Math.min(page, totalPages), total: totalPages })}
        </Text>
        <Button
          variant="default"
          size="compact-sm"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          aria-label={t("misc.nextPage")}
          className={surfaces.touchTarget}
        >
          <ChevronRight size={16} />
        </Button>
      </Group>
    </Flex>
  );
}
