import { Badge } from "@mantine/core";
import type { ABCClassification } from "@/types/inventory";

export const ABC_COLORS: Record<ABCClassification, string> = { A: "red", B: "orange", C: "gray" };

export function AbcBadge({ curve }: { curve: ABCClassification }) {
  return (
    <Badge variant="outline" color={ABC_COLORS[curve] ?? "gray"} fw={700}>
      {curve}
    </Badge>
  );
}
