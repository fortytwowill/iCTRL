import { useRef } from "react";
import { Box, Button, Modal, Stack, Text } from "@mantine/core";
import { QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useTranslation } from "react-i18next";
import { escapeHtml, printHtml } from "@/components/labels/printHtml";
import { itemQrText } from "@/lib/qrParser";
import type { Item } from "@/types/inventory";

interface QRCodeDialogProps {
  opened: boolean;
  /** Stays set while the dialog closes, so it does not empty mid-animation. */
  item: Item | undefined;
  onClose: () => void;
}

export function QRCodeDialog({ opened, item, onClose }: QRCodeDialogProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handlePrint = () => {
    if (!item || !canvasRef.current) return;
    printHtml(`<!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(t("dashboard.printQrCodeDoc", { title: item.item_code }))}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              font-family: Arial, sans-serif;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              padding: 20px;
            }
            .qr-container { text-align: center; }
            .qr-code { margin-bottom: 20px; }
            .qr-code img { width: 200px; height: 200px; }
            .item-code { font-size: 24px; font-weight: bold; font-family: monospace; margin-bottom: 8px; }
            .item-desc { font-size: 14px; color: #666; }
            @media print {
              body { margin: 0; padding: 0; }
              @page { margin: 0; }
            }
          </style>
        </head>
        <body>
          <div class="qr-container">
            <div class="qr-code"><img src="${canvasRef.current.toDataURL("image/png")}" alt="${escapeHtml(t("dashboard.qrCode"))}" /></div>
            <div class="item-code">${escapeHtml(item.item_code)}</div>
            <div class="item-desc">${escapeHtml(item.description)}</div>
          </div>
        </body>
      </html>`);
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t("dashboard.qrCode")} size="md" centered variant="sheet">
      {item && (
        <Stack align="center" gap="md">
          <Box
            p="md"
            style={{
              backgroundColor: "#fff",
              borderRadius: "var(--mantine-radius-md)",
              border: "1px solid var(--mantine-color-default-border)",
            }}
          >
            <QRCodeCanvas ref={canvasRef} value={itemQrText(item.item_code)} size={200} level="M" />
          </Box>
          <div style={{ textAlign: "center" }}>
            <Text fw={700} fz="lg" ff="monospace">
              {item.item_code}
            </Text>
            <Text c="dimmed" fz="sm">
              {item.description}
            </Text>
          </div>
          <Button onClick={handlePrint} fullWidth leftSection={<QrCode size={16} />}>
            {t("dashboard.printQrCode")}
          </Button>
        </Stack>
      )}
    </Modal>
  );
}
