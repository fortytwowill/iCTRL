import { useState } from "react";
import { DEFAULT_PAGE_SIZE } from "@/components/common/ListPaginationControls";

export function usePagination<T>(items: readonly T[], resetKey = "") {
  const [position, setPosition] = useState({ page: 1, resetKey });
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  if (position.resetKey !== resetKey) setPosition({ page: 1, resetKey });

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(position.page, totalPages);
  const start = (page - 1) * pageSize;

  return {
    pageItems: items.slice(start, start + pageSize),
    sizeProps: {
      pageSize,
      onPageSizeChange: (size: number) => {
        setPageSize(size);
        setPosition({ page: 1, resetKey });
      },
    },
    navigationProps: {
      totalItems: items.length,
      page,
      pageSize,
      onPageChange: (next: number) => setPosition({ page: next, resetKey }),
    },
  };
}
