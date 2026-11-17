/**
 * The stock filter is the one dashboard filter kept in the URL, so other parts
 * of the app can link to a stocked-down dashboard. The dashboard reads it and
 * its links are built here, which keeps the two ends on one spelling.
 */
export const STOCK_FILTER_PARAM = "stock";

export function dashboardStockFilterPath(value: string): string {
  return `/?${STOCK_FILTER_PARAM}=${value}`;
}
