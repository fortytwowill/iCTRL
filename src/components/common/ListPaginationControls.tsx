import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Select, Group, Text, type GroupProps } from "@mantine/core";
import surfaces from "@/components/ui/surfaces.module.css";

export const PAGE_SIZE_OPTIONS = [10, 20, 40, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;

interface PageSizeSelectorProps {
  pageSize: number;
  onPageSizeChange: (pageSize: number) => void;
  /**
   * Replaces the former `className` escape hatch. Callers used it to pass the
   * Tailwind class `justify-end`, which stopped resolving when Tailwind was
   * removed, so the selector silently lost its right alignment.
   */
  justify?: GroupProps["justify"];
}

interface PageNavigationProps {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  className?: string;
}

interface ListPaginationControlsProps extends PageSizeSelectorProps, PageNavigationProps {}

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
        allowDeselect={false}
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
  className,
}: PageNavigationProps) {
  const { t } = useTranslation();
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  if (totalPages <= 1) {
    return null;
  }

  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = totalItems === 0 ? 0 : Math.min(page * pageSize, totalItems);

  return (
    <div
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--mantine-spacing-sm)",
        alignItems: "flex-start",
      }}
    >
      <style>{`@media (min-width: 640px) { .page-nav-responsive { flex-direction: row !important; align-items: center !important; justify-content: space-between !important; } }`}</style>
      <div
        className="page-nav-responsive"
        style={{ display: "flex", flexDirection: "column", gap: "var(--mantine-spacing-sm)", width: "100%" }}
      >
        <Text size="sm" c="dimmed">
          {t("misc.showingRange", { start, end, total: totalItems, itemLabel: itemLabel ?? t("misc.items") })}
        </Text>
        <Group gap="xs">
          <Button
            variant="default"
            size="compact-sm"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1 || totalItems === 0}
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
            disabled={page >= totalPages || totalItems === 0}
            aria-label={t("misc.nextPage")}
            className={surfaces.touchTarget}
          >
            <ChevronRight size={16} />
          </Button>
        </Group>
      </div>
    </div>
  );
}

export function ListPaginationControls({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel,
  className,
}: ListPaginationControlsProps) {
  return (
    <div
      className={className}
      style={{ display: "flex", flexDirection: "column", gap: "var(--mantine-spacing-sm)" }}
    >
      <PageSizeSelector pageSize={pageSize} onPageSizeChange={onPageSizeChange} />
      <PageNavigation
        totalItems={totalItems}
        page={page}
        pageSize={pageSize}
        onPageChange={onPageChange}
        itemLabel={itemLabel}
      />
    </div>
  );
}
