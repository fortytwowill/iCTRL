type QRType = "project" | "item" | "unknown";

interface ParsedQR {
  type: QRType;
  /** Upper case; the server compares item codes without case. */
  value: string;
}

/** The text on every label this app prints. `ITEM_PATTERNS` has to keep reading it. */
export function itemQrText(itemCode: string): string {
  return `Item code: ${itemCode}`;
}

// Labels already on shelves use all of these spellings.
const ITEM_PATTERNS = [/^Item\s*code\s*:\s*(.+)$/i, /^Item\s*:\s*(.+)$/i, /^Code\s*:\s*(.+)$/i];
const PROJECT_PATTERNS = [/^Project\s*:\s*(.+)$/i, /^Projet\s*:\s*(.+)$/i];

function firstMatch(text: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const value = pattern.exec(text)?.[1];
    if (value) return value;
  }
}

/** A plain barcode has no prefix and comes back as "unknown", with the whole text as its value. */
export function parseQRCode(raw: string): ParsedQR {
  const text = raw.trim();
  const project = firstMatch(text, PROJECT_PATTERNS);
  const item = firstMatch(text, ITEM_PATTERNS);
  const type = project ? "project" : item ? "item" : "unknown";
  return { type, value: (project ?? item ?? text).trim().toUpperCase() };
}
