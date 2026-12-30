import i18n from "@/i18n";

export function formatMoney(value: number): string {
  return `$${value.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
