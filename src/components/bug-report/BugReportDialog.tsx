import { useState } from "react";
import { Bug, Loader2 } from "lucide-react";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { Button, FileInput, Modal, Textarea, Group, Stack } from "@mantine/core";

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

    if (screenshot && screenshot.size > 5 * 1024 * 1024) {
      notifications.show({
        title: t("misc.bugScreenshotTooLarge"),
        message: t("misc.submissionFailedMessage"),
        color: "red",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // Multipart is parsed by multer in the bug-reports route (the global
      // express.json() ignores multipart); the reporter still comes from the
      // session server-side, never the body. Credentials carry the session.
      const formData = new FormData();
      formData.set("description", description);
      formData.set("pageUrl", window.location.href);
      if (screenshot) formData.set("screenshot", screenshot);
      const res = await fetch("/api/bug-reports", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      // Surface the server's own reason (e.g. screenshot too large or not an
      // image) instead of a generic retry-later; fall back when unparseable.
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(typeof data?.error === "string" ? data.error : t("misc.failedToSubmitReport"));
      }

      notifications.show({
        title: t("misc.reportSubmittedTitle"),
        message: t("misc.reportSubmittedMessage"),
        color: "green",
      });

      setDescription("");
      setScreenshot(null);
      onClose();
    } catch (error) {
      notifications.show({
        title: t("misc.submissionFailedTitle"),
        message: error instanceof Error ? error.message : t("misc.submissionFailedMessage"),
        color: "red",
      });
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
