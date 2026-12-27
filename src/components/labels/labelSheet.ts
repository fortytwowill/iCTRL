import { escapeHtml } from "@/components/labels/printHtml";
import type { LabelFormat } from "@shared/label-format";

interface PrintableLabel {
  code: string;
  description: string;
  qrImage: string;
}

interface LabelType {
  qrHeight: string;
  qrMaxWidth: string;
  codeFontSize: string;
  nameFontSize: string;
  nameLineClamp: number;
  gapSize: string;
}

const DEFAULT_TYPE: LabelType = {
  qrHeight: "85%",
  qrMaxWidth: "50%",
  codeFontSize: "11px",
  nameFontSize: "9px",
  nameLineClamp: 3,
  gapSize: "2.5mm",
};

/** Text sizes that fit each preset, by format id: a saved format holds geometry only. */
const TYPE_BY_FORMAT: Record<string, Partial<LabelType>> = {
  "5163": { codeFontSize: "18px", nameFontSize: "14px", nameLineClamp: 4, gapSize: "4mm" },
  "5167": {
    qrHeight: "95%",
    qrMaxWidth: "65%",
    codeFontSize: "9px",
    nameFontSize: "7px",
    nameLineClamp: 2,
    gapSize: "1.5mm",
  },
  "5164": { codeFontSize: "26px", nameFontSize: "20px", nameLineClamp: 6, gapSize: "6mm" },
  L7160: { codeFontSize: "16px", nameFontSize: "12px", nameLineClamp: 4, gapSize: "3.5mm" },
};

/** One grid per sheet, so every sheet starts with its own top margin. */
export function labelSheetHtml(title: string, labels: readonly PrintableLabel[], format: LabelFormat): string {
  const u = format.unit;
  const { qrHeight, qrMaxWidth, codeFontSize, nameFontSize, nameLineClamp, gapSize } = {
    ...DEFAULT_TYPE,
    ...TYPE_BY_FORMAT[format.id],
  };
  const perSheet = Math.max(1, Math.floor(format.grid.columns) * Math.floor(format.grid.rows));
  const sheets: string[] = [];
  for (let start = 0; start < labels.length; start += perSheet) {
    const cards = labels.slice(start, start + perSheet).map(
      ({ code, description, qrImage }) => `
        <div class="label">
          <img class="qr" src="${qrImage}" alt="QR" />
          <div class="info">
            <div class="code">${escapeHtml(code)}</div>
            <div class="name">${escapeHtml(description)}</div>
          </div>
        </div>`,
    );
    sheets.push(`<div class="grid">${cards.join("")}</div>`);
  }

  return `<!DOCTYPE html>
    <html>
      <head>
        <title>${escapeHtml(title)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 0;
            font-family: Arial, sans-serif;
            color: #111827;
            width: ${format.sheet.width}${u};
          }
          .grid {
            display: grid;
            grid-template-columns: repeat(${format.grid.columns}, ${format.label.width}${u});
            grid-auto-rows: ${format.label.height}${u};
            column-gap: ${format.gap.horizontal}${u};
            row-gap: ${format.gap.vertical}${u};
            padding-top: ${format.margins.top}${u};
            padding-left: ${format.margins.left}${u};
            padding-right: ${format.margins.right}${u};
            justify-content: start;
          }
          .grid + .grid { break-before: page; }
        .label {
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: flex-start;
          page-break-inside: avoid;
          width: ${format.label.width}${u};
          height: ${format.label.height}${u};
          padding: 2mm;
          overflow: hidden;
          gap: ${gapSize};
        }
        .label img.qr {
          width: auto;
          height: ${qrHeight};
          max-width: ${qrMaxWidth};
          max-height: 40mm;
          object-fit: contain;
          flex-shrink: 0;
        }
        .info {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          flex: 1;
          min-width: 0;
        }
        .code {
          font-size: ${codeFontSize};
          font-weight: 700;
          color: #111827;
          line-height: 1.2;
          margin-bottom: 1.5mm;
          text-align: center;
          word-break: break-word;
        }
        .name {
          font-size: ${nameFontSize};
          color: #4b5563;
          line-height: 1.2;
          text-align: center;
          word-break: break-word;
          display: -webkit-box;
          -webkit-line-clamp: ${nameLineClamp};
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
          @page {
            size: ${format.sheet.width}${u} ${format.sheet.height}${u};
            margin: 0;
          }
        </style>
      </head>
      <body>${sheets.join("")}</body>
    </html>`;
}
