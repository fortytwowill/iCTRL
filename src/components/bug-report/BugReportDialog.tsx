import { useState } from "react";
import { Bug, Loader2 } from "lucide-react";
import { notifications } from "@mantine/notifications";
import { Button, Modal, Textarea, Group, Stack } from "@mantine/core";

interface BugReportDialogProps {
 open: boolean;
 onClose: () => void;
}

export function BugReportDialog({ open, onClose }: BugReportDialogProps) {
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

 if (!res.ok) throw new Error("Failed to submit report");

 notifications.show({
 title: "Report Submitted",
 message: "Thank you for helping us improve iCTRL.",
 color: "green",
 });

 setDescription("");
 onClose();
 } catch (error) {
 notifications.show({
 title: "Submission Failed",
 message: "Please try again later.",
 color: "red",
 });
 } finally {
 setIsSubmitting(false);
 }
 };

 return (
 <Modal opened={open} onClose={onClose} title={<Group><Bug size={20} /> Report a Bug</Group>} size="lg">
 <form onSubmit={handleSubmit}>
 <Stack>
 <Textarea
 label="Description"
 placeholder="Describe what happened..."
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
 Cancel
 </Button>
 <Button type="submit" loading={isSubmitting} leftSection={!isSubmitting && <Bug size={16} />}>
 Submit Report
 </Button>
 </Group>
 </Stack>
 </form>
 </Modal>
 );
}