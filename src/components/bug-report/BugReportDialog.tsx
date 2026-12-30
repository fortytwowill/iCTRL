import { useState } from "react";
import { Bug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, FileInput, Modal, Textarea, Group, Stack } from "@mantine/core";
import { errorMessage, request } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/notify";
import { MAX_SCREENSHOT_BYTES } from "@shared/limits";

interface BugReportDialogProps {
  open: boolean;
  onClose: () => void;
}

export function BugReportDialog({ open, onClose }: BugReportDialogProps) {
  const { t } = useTranslation();
  const [description, setDescription] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;

    if (screenshot && screenshot.size > MAX_SCREENSHOT_BYTES) {
      notifyError(t("misc.submissionFailedMessage"), t("misc.bugScreenshotTooLarge"));
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.set("description", description);
      formData.set("pageUrl", window.location.href);
      if (screenshot) formData.set("screenshot", screenshot);
      await request("/bug-reports", { method: "POST", body: formData });

      notifySuccess(t("misc.reportSubmittedMessage"), t("misc.reportSubmittedTitle"));
      setDescription("");
      setScreenshot(null);
      onClose();
    } catch (error) {
      notifyError(errorMessage(error), t("misc.submissionFailedTitle"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      opened={open}
      onClose={onClose}
      title={
        <Group>
          <Bug size={20} /> {t("misc.reportBug")}
        </Group>
      }
      size="lg"
    >
      <form onSubmit={handleSubmit}>
        <Stack>
          <Textarea
            label={t("misc.bugDescription")}
            placeholder={t("misc.bugPlaceholder")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            minRows={4}
          />
          <FileInput
            label={t("misc.bugScreenshot")}
            description={t("misc.bugScreenshotHint")}
            accept="image/png,image/jpeg,image/webp,image/gif"
            value={screenshot}
            onChange={setScreenshot}
            clearable
            disabled={isSubmitting}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={onClose} disabled={isSubmitting}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={isSubmitting} leftSection={!isSubmitting && <Bug size={16} />}>
              {t("misc.submitReport")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
