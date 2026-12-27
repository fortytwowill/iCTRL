import type { LabelFormat } from "@shared/label-format";

export const PREDEFINED_FORMATS: LabelFormat[] = [
  {
    id: "5160",
    name: "Avery 5160",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 2.625, height: 1 },
    grid: { columns: 3, rows: 10 },
    margins: { top: 0.5, bottom: 0.5, left: 0.1875, right: 0.1875 },
    gap: { horizontal: 0.125, vertical: 0 },
  },
  {
    id: "5163",
    name: "Avery 5163",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 4, height: 2 },
    grid: { columns: 2, rows: 5 },
    margins: { top: 0.5, bottom: 0.5, left: 0.156, right: 0.156 },
    gap: { horizontal: 0.188, vertical: 0 },
  },
  {
    id: "5167",
    name: "Avery 5167",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 1.75, height: 0.5 },
    grid: { columns: 4, rows: 20 },
    margins: { top: 0.5, bottom: 0.5, left: 0.3, right: 0.3 },
    gap: { horizontal: 0.3, vertical: 0 },
  },
  {
    id: "5164",
    name: "Avery 5164",
    unit: "in",
    sheet: { width: 8.5, height: 11 },
    label: { width: 4, height: 3.33 },
    grid: { columns: 2, rows: 3 },
    margins: { top: 0.5, bottom: 0.5, left: 0.156, right: 0.156 },
    gap: { horizontal: 0.188, vertical: 0 },
  },
  {
    id: "L7160",
    name: "Avery L7160",
    unit: "mm",
    sheet: { width: 210, height: 297 },
    label: { width: 63.5, height: 38.1 },
    grid: { columns: 3, rows: 7 },
    margins: { top: 15.1, bottom: 15.1, left: 7.2, right: 7.2 },
    gap: { horizontal: 2.5, vertical: 0 },
  },
];

/** Labels, gaps and margins together have to fit the sheet. */
export const DEFAULT_CUSTOM_FORMAT: LabelFormat = {
  id: "custom",
  name: "Custom Format",
  unit: "in",
  sheet: { width: 8.5, height: 11 },
  label: { width: 1.9, height: 0.9 },
  grid: { columns: 4, rows: 10 },
  margins: { top: 0.5, bottom: 0.5, left: 0.25, right: 0.25 },
  gap: { horizontal: 0.1, vertical: 0.1 },
};
