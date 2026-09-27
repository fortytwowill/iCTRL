import * as React from 'react';
import { format, parseISO } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import { DateRange } from 'react-day-picker';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { LogDateBounds, LogPeriod, parseLogDate } from '@/lib/logPeriod';

type LogPeriodPickerProps = {
  value: LogPeriod | undefined;
  onChange: (period: LogPeriod | undefined) => void;
  bounds: LogDateBounds | undefined;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
};

export function LogPeriodPicker({
  value,
  onChange,
  bounds,
  isLoading,
  error,
  onRetry,
}: LogPeriodPickerProps) {
  const [open, setOpen] = React.useState(false);
  const [draftStart, setDraftStart] = React.useState<string>('');
  const [draftEnd, setDraftEnd] = React.useState<string>('');
  const [draftRange, setDraftRange] = React.useState<DateRange | undefined>();
  const [draftMonth, setDraftMonth] = React.useState<Date | undefined>();
  const [applyError, setApplyError] = React.useState<string | null>(null);

  const wide = useMediaQuery('(min-width: 768px)');

  // Initialize draft from applied value when opening
  React.useEffect(() => {
    if (open) {
      if (value) {
        setDraftStart(value.startDate);
        setDraftEnd(value.endDate);
        const start = parseLogDate(value.startDate);
        const end = parseLogDate(value.endDate);
        setDraftRange({ from: start || undefined, to: end || undefined });
        setDraftMonth(start || undefined);
      } else {
        setDraftStart('');
        setDraftEnd('');
        setDraftRange(undefined);
        // Default to latest available record's month if no value
        if (bounds?.latest) {
          setDraftMonth(parseISO(bounds.latest));
        }
      }
      setApplyError(null);
    }
  }, [open, value, bounds]);

  // Derive year bounds for jump controls
  const minYear = React.useMemo(() => {
    if (!bounds && !value) return new Date().getFullYear() - 5;
    const years: number[] = [];
    if (bounds?.earliest) years.push(parseISO(bounds.earliest).getFullYear());
    if (bounds?.latest) years.push(parseISO(bounds.latest).getFullYear());
    if (value?.startDate) years.push(parseISO(value.startDate).getFullYear());
    if (value?.endDate) years.push(parseISO(value.endDate).getFullYear());
    return years.length ? Math.min(...years) : new Date().getFullYear() - 5;
  }, [bounds, value]);

  const maxYear = React.useMemo(() => {
    if (!bounds && !value) return new Date().getFullYear() + 1;
    const years: number[] = [];
    if (bounds?.earliest) years.push(parseISO(bounds.earliest).getFullYear());
    if (bounds?.latest) years.push(parseISO(bounds.latest).getFullYear());
    if (value?.startDate) years.push(parseISO(value.startDate).getFullYear());
    if (value?.endDate) years.push(parseISO(value.endDate).getFullYear());
    return years.length ? Math.max(...years) : new Date().getFullYear() + 1;
  }, [bounds, value]);

  const years = React.useMemo(
    () => Array.from({ length: maxYear - minYear + 1 }, (_, i) => minYear + i),
    [minYear, maxYear]
  );

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const handleSelect = (range: DateRange | undefined) => {
    setDraftRange(range);
    if (range?.from) {
      setDraftStart(format(range.from, 'yyyy-MM-dd'));
    }
    if (range?.to) {
      setDraftEnd(format(range.to, 'yyyy-MM-dd'));
    } else if (range?.from && !range.to) {
      // Clear end if only from is selected (partial range)
      setDraftEnd('');
    }
  };

  const handleStartChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDraftStart(val);
    const date = parseLogDate(val);
    if (date) {
      setDraftRange(prev => ({ ...prev, from: date }));
      if (!draftMonth) setDraftMonth(date);
    }
  };

  const handleEndChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDraftEnd(val);
    const date = parseLogDate(val);
    if (date) {
      setDraftRange(prev => ({ ...prev, to: date }));
    }
  };

  const handleMonthJump = (monthIndex: string) => {
    if (draftMonth) {
      const newMonth = new Date(draftMonth);
      newMonth.setMonth(parseInt(monthIndex));
      setDraftMonth(newMonth);
    }
  };

  const handleYearJump = (year: string) => {
    if (draftMonth) {
      const newMonth = new Date(draftMonth);
      newMonth.setFullYear(parseInt(year));
      setDraftMonth(newMonth);
    }
  };

  const handleApply = () => {
    const start = parseLogDate(draftStart);
    const end = parseLogDate(draftEnd);
    if (!start || !end) {
      setApplyError('Select a valid start and end date.');
      return;
    }
    if (end < start) {
      setApplyError('End date must be on or after start date.');
      return;
    }
    onChange({ startDate: draftStart, endDate: draftEnd });
    setOpen(false);
  };

  const handleAllDates = () => {
    onChange(undefined);
    setOpen(false);
  };

  const triggerLabel = value
    ? `Period: ${format(parseISO(value.startDate), 'MMM d, yyyy')} – ${format(parseISO(value.endDate), 'MMM d, yyyy')}`
    : 'Period: All dates';

  const availabilityLabel = bounds
    ? `Available records: ${format(parseISO(bounds.earliest), 'MMM d, yyyy')} – ${format(parseISO(bounds.latest), 'MMM d, yyyy')}`
    : null;

  const startValid = parseLogDate(draftStart);
  const endValid = parseLogDate(draftEnd);
  const isReversed = startValid && endValid && endValid < startValid;
  const isApplyDisabled = isLoading || !!error || !draftStart || !draftEnd || !!applyError || isReversed;

  React.useEffect(() => {
    if (startValid && endValid && endValid < startValid) {
      setApplyError('End date must be on or after start date.');
    } else if (applyError === 'End date must be on or after start date.') {
      setApplyError(null);
    }
  }, [draftStart, draftEnd, startValid, endValid]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full justify-start text-left font-normal">
          <CalendarIcon className="mr-2 h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[48rem] max-h-[calc(100dvh-2rem)] overflow-y-auto p-3 md:p-6">
        <DialogHeader>
          <DialogTitle>Choose period</DialogTitle>
          <DialogDescription>
            Filter the logs and export the same period. Both dates are included. Dates use your local timezone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading available dates…</p>
          ) : error ? (
            <div className="space-y-2">
              <p className="text-sm text-destructive">Couldn't load available dates.</p>
              <Button variant="outline" size="sm" onClick={onRetry}>
                Retry
              </Button>
            </div>
          ) : !bounds ? (
            <p className="text-sm text-muted-foreground">No logs available for the current filters.</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{availabilityLabel}</p>
              <p className="text-xs text-muted-foreground">Some dates within this span may have no logs.</p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="start-date">Start date</Label>
              <Input
                id="start-date"
                type="date"
                value={draftStart}
                onChange={handleStartChange}
                disabled={isLoading || !!error}
                min={`${minYear}-01-01`}
                max={`${maxYear}-12-31`}
                aria-invalid={!!applyError && !draftStart}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="end-date">End date</Label>
              <Input
                id="end-date"
                type="date"
                value={draftEnd}
                onChange={handleEndChange}
                disabled={isLoading || !!error}
                min={`${minYear}-01-01`}
                max={`${maxYear}-12-31`}
                aria-invalid={!!applyError && !draftEnd}
              />
            </div>
          </div>

          {applyError && (
            <p className="text-sm text-destructive" role="alert">
              {applyError}
            </p>
          )}

          <div className="space-y-2">
            <div className="flex gap-2">
              <Select onValueChange={handleMonthJump} disabled={!draftMonth}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Jump to month" />
                </SelectTrigger>
                <SelectContent>
                  {months.map((m, i) => (
                    <SelectItem key={m} value={String(i)}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select onValueChange={handleYearJump} disabled={!draftMonth}>
                <SelectTrigger className="w-[100px]">
                  <SelectValue placeholder="Jump to year" />
                </SelectTrigger>
                <SelectContent>
                  {years.map(y => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Calendar
              mode="range"
              selected={draftRange}
              onSelect={handleSelect}
              month={draftMonth}
              onMonthChange={setDraftMonth}
              numberOfMonths={wide ? 2 : 1}
              fromYear={minYear}
              toYear={maxYear}
              showOutsideDays
              fixedWeeks
              disabled={[
                { before: new Date(minYear, 0, 1) },
                { after: new Date(maxYear, 11, 31) },
              ]}
              classNames={{
                head_cell: "h-11 w-11 text-center font-normal",
                cell: "h-11 w-11 text-center p-0",
                day: "h-11 w-11 p-0",
              }}
            />
          </div>

          <div aria-live="polite" className="sr-only">
            {draftRange?.from && draftRange?.to
              ? `Selected period: ${format(draftRange.from, 'MMM d, yyyy')} to ${format(draftRange.to, 'MMM d, yyyy')}`
              : draftRange?.from
              ? `Start date selected: ${format(draftRange.from, 'MMM d, yyyy')}. Select end date.`
              : 'No dates selected.'}
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={handleAllDates}>
            All dates
          </Button>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleApply} disabled={isApplyDisabled}>
            Apply period
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}