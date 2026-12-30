import type { ComponentProps } from "react";
import { Flex, Text } from "@mantine/core";
import { PageSizeSelector } from "@/components/common/ListPaginationControls";

interface ListHeadingProps {
  title: string;
  sizeProps: Pick<ComponentProps<typeof PageSizeSelector>, "pageSize" | "onPageSizeChange">;
}

export function ListHeading({ title, sizeProps }: ListHeadingProps) {
  return (
    <Flex
      direction={{ base: "column", sm: "row" }}
      gap="sm"
      align={{ base: "stretch", sm: "center" }}
      justify="space-between"
    >
      <Text size="sm" fw={500} c="dimmed">
        {title}
      </Text>
      <PageSizeSelector justify="flex-end" {...sizeProps} />
    </Flex>
  );
}

export function formatDay(instant: string | null, language: string): string {
  if (!instant) return "—";
  return new Date(instant).toLocaleDateString(language, { year: "numeric", month: "short", day: "numeric" });
}
