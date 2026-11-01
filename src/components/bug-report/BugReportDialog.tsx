import { useState, useRef } from "react";
import { useLocation } from "react-router-dom";
import { IconBug, IconLoader2, IconPaperclip, IconX } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import { Button, Modal, Textarea, TextInput, Text, Group, Stack, ActionIcon, FileInput } from "@mantine/core";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { parseFunctionInvokeError } from "@/lib/supabaseFunctionError";

const MAX_SCREENSHOTS = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

export function BugReportDialog() {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;

  const currentPage = location.pathname + location.search;

  const handleFileSelect = (selected: File[]) => {
    const remaining = MAX_SCREENSHOTS - files.length;
    const allowed = selected.slice(0, remaining);
    const oversized = allowed.find((f) => f.size > MAX_FILE_SIZE);
    if (oversized) {
      notifications.show({ color: "red", message: "Each screenshot must be under 10 MB." });
      return;
    }
    setFiles((prev) => [...prev, ...allowed]);
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || description.trim().length < 10) {
      notifications.show({ color: "red", message: "Please describe the bug (at least 10 characters)." });
      return;
    }
    if (!user) return;

    setSubmitting(true);
    const screenshotUrls: string[] = [];

    try {
      for (const file of files) {
        const ext = file.name.split(".").pop() ?? "png";
        const filePath = `${user.id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("bug-report-attachments")
          .upload(filePath, file, {
            contentType: file.type,
            upsert: false,
          });

        if (uploadError) {
          console.error("Screenshot upload failed:", uploadError);
          notifications.show({ color: "red", message: `Failed to upload ${file.name}` });
          continue;
        }

        const { data: publicUrl } = supabase.storage
          .from("bug-report-attachments")
          .getPublicUrl(filePath);

        screenshotUrls.push(publicUrl.publicUrl);
      }

      const { error: fnError } = await supabase.functions.invoke("report-bug", {
        body: {
          description: description.trim(),
          pageUrl: currentPage,
          screenshotUrls,
        },
      });

      if (fnError) {
        const parsed = await parseFunctionInvokeError(fnError);
        throw new Error(parsed.message || "Failed to submit bug report.");
      }

      notifications.show({ color: "green", message: "Bug report submitted. Thank you!" });
      setOpen(false);
      setDescription("");
      setFiles([]);
    } catch (error) {
      console.error("Bug report submission failed:", error);
      notifications.show({
        color: "red",
        message: error instanceof Error ? error.message : "Something went wrong. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <ActionIcon
        size="xl"
        radius="xl"
        color="blue"
        className="fixed bottom-20 right-4 z-50 shadow-lg md:bottom-6 md:right-6"
        onClick={() => setOpen(true)}
        aria-label="Report a bug"
      >
        <IconBug size={24} />
      </ActionIcon>

      <Modal opened={open} onClose={() => setOpen(false)} title="Report a Bug" size="lg">
        <Text size="sm" c="dimmed" mb="md">
          Found something wrong? Let us know and we'll fix it.
        </Text>
        <form onSubmit={handleSubmit}>
          <Stack gap="md">
            <TextInput label="Page" value={currentPage} readOnly disabled tabIndex={-1} />

            <Textarea
              label="Description"
              placeholder="What went wrong? Include steps to reproduce if possible."
              value={description}
              onChange={(e) => setDescription(e.currentTarget.value)}
              minRows={4}
              required
            />

            <div>
              <Text size="sm" fw={500} mb={4}>
                Screenshots (optional, max {MAX_SCREENSHOTS})
              </Text>
              <Group gap="xs" wrap="wrap">
                {files.map((file, i) => (
                  <Group key={i} gap={4} className="rounded-md border bg-gray-50 px-3 py-1.5 text-sm dark:bg-gray-800">
                    <span className="max-w-[140px] truncate">{file.name}</span>
                    <ActionIcon size="xs" variant="subtle" onClick={() => removeFile(i)} aria-label={`Remove ${file.name}`}>
                      <IconX size={14} />
                    </ActionIcon>
                  </Group>
                ))}
                {files.length < MAX_SCREENSHOTS && (
                  <FileInput
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    onChange={handleFileSelect}
                    placeholder="Add screenshot"
                    leftSection={<IconPaperclip size={16} />}
                    size="xs"
                    clearable={false}
                    // ponytail: using FileInput as button-trigger hybrid; upgrade to custom dropzone if needed
                  />
                )}
              </Group>
            </div>

            <Group justify="flex-end" mt="md">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} leftSection={submitting ? <IconLoader2 size={16} className="animate-spin" /> : undefined}>
                Submit Report
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </>
  );
}