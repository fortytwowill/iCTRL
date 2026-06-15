import { useState, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Bug, Loader2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!user) return null;

  const currentPage = location.pathname + location.search;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    const remaining = MAX_SCREENSHOTS - files.length;
    const allowed = selected.slice(0, remaining);
    const oversized = allowed.find((f) => f.size > MAX_FILE_SIZE);
    if (oversized) {
      toast.error("Each screenshot must be under 10 MB.");
      return;
    }
    setFiles((prev) => [...prev, ...allowed]);
    if (e.target) e.target.value = "";
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || description.trim().length < 10) {
      toast.error("Please describe the bug (at least 10 characters).");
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
          toast.error(`Failed to upload ${file.name}`);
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

      toast.success("Bug report submitted. Thank you!");
      setOpen(false);
      setDescription("");
      setFiles([]);
    } catch (error) {
      console.error("Bug report submission failed:", error);
      toast.error(
        error instanceof Error ? error.message : "Something went wrong. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon"
          className="fixed bottom-20 right-4 z-50 h-12 w-12 rounded-full shadow-lg md:bottom-6 md:right-6"
          aria-label="Report a bug"
        >
          <Bug className="h-5 w-5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Report a Bug</DialogTitle>
          <DialogDescription>
            Found something wrong? Let us know and we'll fix it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="page">Page</Label>
            <Input
              id="page"
              value={currentPage}
              readOnly
              className="text-muted-foreground"
              tabIndex={-1}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              placeholder="What went wrong? Include steps to reproduce if possible."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              required
            />
          </div>

          <div className="space-y-2">
            <Label>Screenshots (optional, max {MAX_SCREENSHOTS})</Label>
            <div className="flex flex-wrap gap-2">
              {files.map((file, i) => (
                <div
                  key={i}
                  className="relative flex items-center gap-2 rounded-md border bg-muted px-3 py-1.5 text-sm"
                >
                  <span className="max-w-[140px] truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => removeFile(i)}
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {files.length < MAX_SCREENSHOTS && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="mr-1.5 h-3.5 w-3.5" />
                  Add
                </Button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              onChange={handleFileSelect}
              className="hidden"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Submit Report
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
