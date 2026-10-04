import { useState } from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ExtendTrialDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  organizationName: string;
  currentTrialEndsAt?: string | null;
  onConfirm: (date: Date) => Promise<void>;
  loading?: boolean;
}

export function ExtendTrialDialog({
  open,
  onOpenChange,
  organizationName,
  currentTrialEndsAt,
  onConfirm,
  loading = false,
}: ExtendTrialDialogProps) {
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);

  const handleConfirm = async () => {
    if (selectedDate && !loading) {
      await onConfirm(selectedDate);
      setSelectedDate(undefined);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setSelectedDate(undefined); }}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Extend Trial — {organizationName}</DialogTitle>
          <DialogDescription>
            {currentTrialEndsAt
              ? `Current trial ends ${format(new Date(currentTrialEndsAt), "PPP")}. Choose a new end date.`
              : "Choose a trial end date."}
          </DialogDescription>
        </DialogHeader>
        <div className="py-4 flex justify-center">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "w-full justify-start text-left font-normal",
                  !selectedDate && "text-muted-foreground"
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {selectedDate ? format(selectedDate, "PPP") : "Pick a date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={setSelectedDate}
                disabled={{ before: new Date() }}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={!selectedDate || loading}>
            {loading ? "Extending..." : "Set Trial End Date"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}