import { useState } from "react";
import { Bug, Loader2 } from "lucide-react";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { Button, Modal, Textarea, Group, Stack } from "@mantine/core";

interface BugReportDialogProps {
 open: boolean;
 onClose: () => void;
}

export function BugReportDialog({ open, onClose }: BugReportDialogProps) {
 const { t } = useTranslation();
 const [description, setDescription] = useState("");
 const [isSubmitting, setIsSubmitting] = useState(false);

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!description.trim()) return;

 setIsSubmitting(true);
 try {
 // JSON with credentials: the server mounts express.json() only, so a
 // FormData body arrived empty, and without the session cookie the
 // request was rejected as unauthenticated before that mattered. The
 // reporter is taken from the session server-side, never from the body.
 const res = await fetch("/api/bug-reports", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 credentials: "include",
 body: JSON.stringify({ description, pageUrl: window.location.href }),
 });

 if (!res.ok) throw new Error(t("misc.failedToSubmitReport"));

 notifications.show({
 title: t("misc.reportSubmittedTitle"),
 message: t("misc.reportSubmittedMessage"),
 color: "green",
 });

 setDescription("");
 onClose();
 } catch (error) {
 notifications.show({
 title: t("misc.submissionFailedTitle"),
 message: t("misc.submissionFailedMessage"),
 color: "red",
 });
 } finally {
 setIsSubmitting(false);
 }
 };

 return (
 <Modal opened={open} onClose={onClose} title={<Group><Bug size={20} /> {t("misc.reportBug")}</Group>} size="lg">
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
 {/* The screenshot picker is gone rather than disabled: bug_reports has
     no attachment column and the API mounts no multipart middleware, so
     every file chosen here was discarded without a word. Offering an
     upload that silently drops the file is worse than not offering one. */}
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