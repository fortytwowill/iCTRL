import * as React from 'react';
import { format, parseISO, setMonth, setYear } from 'date-fns';
import { CalendarIcon } from 'lucide-react';

 import { Button, Select, Modal, TextInput, Stack, Group, Text, VisuallyHidden } from '@mantine/core';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import surfaces from '@/components/ui/surfaces.module.css';
import {
  formatLogDayRange,
  getLogPeriodYearRange,
  isLogDayWithinYears,
  LogDateBounds,
  LogPeriod,
  parseLogDate,
} from '@/lib/logPeriod';
 import { DatePickerInput } from '@mantine/dates';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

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
  const [draftRange, setDraftRange] = React.useState<[Date | null, Date | null]>([null, null]);
  const [applyError, setApplyError] = React.useState<string | null>(null);
  // The month the calendar is showing. Controlled so the jump selects below can
  // move it without the user paging through the calendar one month at a time.
  const [draftMonth, setDraftMonth] = React.useState<Date | undefined>();

  const wide = useMediaQuery('(min-width: 768px)');

  React.useEffect(() => {
    if (open) {
      if (value) {
        setDraftStart(value.startDate);
        setDraftEnd(value.endDate);
        const start = parseLogDate(value.startDate);
        const end = parseLogDate(value.endDate);
        setDraftRange([start || null, end || null]);
        setDraftMonth(start || undefined);
      } else {
        setDraftStart('');
        setDraftEnd('');
        setDraftRange([null, null]);
        setDraftMonth(undefined);
      }
      setApplyError(null);
    }
  }, [open, value, bounds]);

  const minDate = React.useMemo(() => {
    if (bounds?.earliest) return parseISO(bounds.earliest);
    if (value?.startDate) return parseLogDate(value.startDate) || undefined;
    return undefined;
  }, [bounds, value]);

  const maxDate = React.useMemo(() => {
    if (bounds?.latest) return parseISO(bounds.latest);
    if (value?.endDate) return parseLogDate(value.endDate) || undefined;
    return undefined;
  }, [bounds, value]);

  // The navigable year range is padded either side of the known log dates: with
  // a single day of logs the jump offered exactly one year, so a span starting
  // in an earlier year could not be reached from it.
  const yearRange = React.useMemo(() => {
    const knownYears: number[] = [];
    if (bounds?.earliest) knownYears.push(parseISO(bounds.earliest).getFullYear());
    if (bounds?.latest) knownYears.push(parseISO(bounds.latest).getFullYear());
    if (value?.startDate) knownYears.push(parseISO(value.startDate).getFullYear());
    if (value?.endDate) knownYears.push(parseISO(value.endDate).getFullYear());
    return getLogPeriodYearRange(knownYears, new Date().getFullYear());
  }, [bounds, value]);

  const minSelectableDay = `${yearRange.minYear}-01-01`;
  const maxSelectableDay = `${yearRange.maxYear}-12-31`;

  const years = React.useMemo(
    () =>
      Array.from(
        { length: yearRange.maxYear - yearRange.minYear + 1 },
        (_, i) => yearRange.minYear + i
      ),
    [yearRange]
  );

  // date-fns clamps the day to the target month or year; Date.setMonth and
  // Date.setFullYear normalise it instead, so jumping from 31 January to
  // February landed on 3 March and left the month select reading March.
  const handleMonthJump = (monthIndex: string | null) => {
    if (!draftMonth || monthIndex === null) return;
    setDraftMonth(setMonth(draftMonth, Number(monthIndex)));
  };

  const handleYearJump = (year: string | null) => {
    if (!draftMonth || year === null) return;
    setDraftMonth(setYear(draftMonth, Number(year)));
  };

  // Mantine 8 moved @mantine/dates onto ISO date strings, while this component's
  // state, the logPeriod helpers and the tests all speak Date. Convert at the
  // DatePickerInput boundary rather than reworking every caller.
  const toDate = (val: string | null) => (val ? parseISO(val) : null);

  const handleRangeChange = (val: [Date | null, Date | null]) => {
    setDraftRange(val);
    setApplyError(null);
    // Only on a fresh start pick: following val[0] once an end date exists
    // would yank the calendar back from the month the end date was chosen in.
    if (val[0] && !val[1]) setDraftMonth(val[0]);
    if (val[0]) {
      setDraftStart(format(val[0], 'yyyy-MM-dd'));
    } else {
      setDraftStart('');
    }
    if (val[1]) {
      setDraftEnd(format(val[1], 'yyyy-MM-dd'));
    } else {
      setDraftEnd('');
    }
  };

  const handleStartChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDraftStart(val);
    setApplyError(null);
    const date = parseLogDate(val);
    if (date) {
      setDraftRange(prev => [date, prev[1]]);
      // The calendar follows every in-range start date, not only the first one.
      // Setting it once left the jumps parked on a rejected date — typing
      // 0001-01-01 and then correcting it kept the month on January and blanked
      // the year, with no way to move the calendar off it.
      if (isLogDayWithinYears(val, yearRange)) setDraftMonth(date);
    }
  };

  const handleEndChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDraftEnd(val);
    setApplyError(null);
    const date = parseLogDate(val);
    if (date) {
      setDraftRange(prev => [prev[0], date]);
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
    if (!isLogDayWithinYears(draftStart, yearRange) || !isLogDayWithinYears(draftEnd, yearRange)) {
      setApplyError(outOfRangeMessage);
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
    ? `Period: ${formatLogDayRange(value.startDate, value.endDate)}`
    : 'Period: All dates';

  const availabilityLabel = bounds
    ? `Available records: ${formatLogDayRange(
        format(parseISO(bounds.earliest), 'yyyy-MM-dd'),
        format(parseISO(bounds.latest), 'yyyy-MM-dd'),
      )}`
    : null;

  const startValid = parseLogDate(draftStart);
  const endValid = parseLogDate(draftEnd);
  const startOutOfRange = !!startValid && !isLogDayWithinYears(draftStart, yearRange);
  const endOutOfRange = !!endValid && !isLogDayWithinYears(draftEnd, yearRange);

  // Derived from the drafts rather than stored, so correcting an input clears
  // the message on the same render. The text inputs used to validate the date
  // FORMAT only, so a date outside the declared min/max — 0001-01-01, say —
  // was accepted and left Apply enabled.
  const outOfRangeMessage = `Dates must be between ${format(parseISO(minSelectableDay), 'MMM d, yyyy')} and ${format(parseISO(maxSelectableDay), 'MMM d, yyyy')}.`;
  const validationError =
    startOutOfRange || endOutOfRange
      ? outOfRangeMessage
      : startValid && endValid && endValid < startValid
      ? 'End date must be on or after start date.'
      : null;

  const shownError = validationError ?? applyError;
  const isApplyDisabled =
    isLoading || !!error || !draftStart || !draftEnd || !!shownError;

  return (
    <>
      {/* The label holds two dates; at 320 px it does not fit on one line and
          the button clipped it ("Period: Dec 12, 202"). Let it wrap instead of
          truncating: the end date is the part a user needs to read. */}
      <Button
        variant="default"
        onClick={() => setOpen(true)}
        fullWidth
        style={{ justifyContent: 'flex-start' }}
        styles={{
          root: { height: 'auto', paddingBlock: 6 },
          label: { whiteSpace: 'normal', lineHeight: 1.25, textAlign: 'start' },
        }}
      >
        <CalendarIcon size={16} style={{ marginRight: 8 }} />
        {triggerLabel}
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title="Choose period" size={wide ? "xl" : "md"}>
        <Stack gap="md">
          {isLoading ? (
            <Text size="sm" c="dimmed">Loading available dates…</Text>
          ) : error ? (
            <Stack gap="xs">
              <Text size="sm" c="red">Couldn't load available dates.</Text>
              <Button variant="default" size="xs" onClick={onRetry} className={surfaces.touchTarget}>
                Retry
              </Button>
            </Stack>
          ) : !bounds ? (
            <Text size="sm" c="dimmed">No logs available for the current filters.</Text>
          ) : (
            <Text size="sm" c="dimmed">{availabilityLabel}</Text>
          )}

          <Group grow>
            <TextInput
              label="Start date"
              type="date"
              value={draftStart}
              onChange={handleStartChange}
              disabled={isLoading || !!error}
              min={minSelectableDay}
              max={maxSelectableDay}
              error={(!!applyError && !draftStart) || startOutOfRange}
            />
            <TextInput
              label="End date"
              type="date"
              value={draftEnd}
              onChange={handleEndChange}
              disabled={isLoading || !!error}
              min={minSelectableDay}
              max={maxSelectableDay}
              error={(!!applyError && !draftEnd) || endOutOfRange}
            />
          </Group>

          {shownError && (
            <Text size="sm" c="red" role="alert">
              {shownError}
            </Text>
          )}

          {/* Restores the month/year jumps that the shadcn calendar had: without
              them a span two years back costs 24 clicks on the next-month arrow.
              Both are inert until a draft date exists, since there is no month
              to move until then. */}
          <Group grow>
            <Select
              label="Jump to month"
              placeholder="Month"
              disabled={!draftMonth}
              value={draftMonth ? String(draftMonth.getMonth()) : null}
              onChange={handleMonthJump}
              data={MONTH_NAMES.map((name, index) => ({ value: String(index), label: name }))}
            />
            <Select
              label="Jump to year"
              placeholder="Year"
              disabled={!draftMonth}
              value={draftMonth ? String(draftMonth.getFullYear()) : null}
              onChange={handleYearJump}
              data={years.map((year) => String(year))}
            />
          </Group>

          <DatePickerInput
            type="range"
            label="Calendar"
            placeholder="Pick dates range"
            value={draftRange}
            onChange={(val) => handleRangeChange([toDate(val[0]), toDate(val[1])])}
            date={draftMonth}
            onDateChange={(val) => setDraftMonth(toDate(val) ?? undefined)}
            minDate={minDate}
            maxDate={maxDate}
            numberOfColumns={wide ? 2 : 1}
            // Without this a second tap on the start day is read as "clear the
            // range", so a one-day period could not be picked from the calendar.
            allowSingleDateInRange
            ariaLabels={{
              previousMonth: 'Previous month',
              nextMonth: 'Next month',
              previousYear: 'Previous year',
              nextYear: 'Next year',
              previousDecade: 'Previous decade',
              nextDecade: 'Next decade',
              monthLevelControl: 'Change to year view',
              yearLevelControl: 'Change to decade view',
            }}
            // At 320 px a spaced `md` month grid is 335 px wide and pushed the
            // page into horizontal scrolling; tight spacing and 4 px of popover
            // padding bring it to 304 px with 42 px day cells (the widest that
            // still fits seven columns at that width). Desktop keeps spacing.
            size="md"
            withCellSpacing={wide}
            popoverProps={{ styles: { dropdown: { padding: wide ? undefined : 4 } } }}
          />

          <VisuallyHidden aria-live="polite">
            {draftRange[0] && draftRange[1]
              ? `Selected period: ${format(draftRange[0], 'MMM d, yyyy')} to ${format(draftRange[1], 'MMM d, yyyy')}`
              : draftRange[0]
              ? `Start date selected: ${format(draftRange[0], 'MMM d, yyyy')}. Select end date.`
              : 'No dates selected.'}
          </VisuallyHidden>

          <Group justify="flex-end" gap="xs" mt="md">
            <Button variant="default" onClick={handleAllDates}>
              All dates
            </Button>
            <Button variant="default" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleApply} disabled={isApplyDisabled}>
              Apply period
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}