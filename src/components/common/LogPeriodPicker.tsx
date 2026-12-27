import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { format, parseISO, setMonth, setYear } from "date-fns";
import { CalendarIcon } from "lucide-react";

import { Button, Select, Modal, TextInput, Stack, Group, Text, VisuallyHidden } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import surfaces from "@/components/ui/surfaces.module.css";
import {
  formatLogDayRange,
  getLogPeriodYearRange,
  isLogDayWithinYears,
  LogDateBounds,
  LogPeriod,
  parseLogDate,
} from "@/lib/logPeriod";
import { dateLocales } from "@/lib/dateLocale";
import { DatePickerInput } from "@mantine/dates";

const MONTH_KEYS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
] as const;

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
  const { t, i18n } = useTranslation();
  const dateLocale = dateLocales[i18n.language];
  const formatDay = (day: string) => formatLogDayRange(day, day, dateLocale);
  const [open, setOpen] = useState(false);
  // YYYY-MM-DD, or "" while nothing valid is entered.
  const [draftStart, setDraftStart] = useState("");
  const [draftEnd, setDraftEnd] = useState("");
  const [draftMonth, setDraftMonth] = useState<Date | undefined>();

  const wide = useMediaQuery("(min-width: 768px)");

  const openPicker = () => {
    setDraftStart(value?.startDate ?? "");
    setDraftEnd(value?.endDate ?? "");
    setDraftMonth(value && parseLogDate(value.startDate));
    setOpen(true);
  };

  const minDate = useMemo(() => {
    if (bounds?.earliest) return parseISO(bounds.earliest);
    if (value?.startDate) return parseLogDate(value.startDate) || undefined;
    return undefined;
  }, [bounds, value]);

  const maxDate = useMemo(() => {
    if (bounds?.latest) return parseISO(bounds.latest);
    if (value?.endDate) return parseLogDate(value.endDate) || undefined;
    return undefined;
  }, [bounds, value]);

  // The navigable year range is padded either side of the known log dates: with
  // a single day of logs the jump offered exactly one year, so a span starting
  // in an earlier year could not be reached from it.
  const yearRange = useMemo(() => {
    const knownYears: number[] = [];
    if (bounds?.earliest) knownYears.push(parseISO(bounds.earliest).getFullYear());
    if (bounds?.latest) knownYears.push(parseISO(bounds.latest).getFullYear());
    if (value?.startDate) knownYears.push(parseISO(value.startDate).getFullYear());
    if (value?.endDate) knownYears.push(parseISO(value.endDate).getFullYear());
    return getLogPeriodYearRange(knownYears, new Date().getFullYear());
  }, [bounds, value]);

  const minSelectableDay = `${yearRange.minYear}-01-01`;
  const maxSelectableDay = `${yearRange.maxYear}-12-31`;

  const years = useMemo(
    () => Array.from({ length: yearRange.maxYear - yearRange.minYear + 1 }, (_, i) => yearRange.minYear + i),
    [yearRange],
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

  const handleRangeChange = ([start, end]: [string | null, string | null]) => {
    setDraftStart(start ?? "");
    setDraftEnd(end ?? "");
    // Only on a fresh start pick: following the start once an end date exists
    // would yank the calendar back from the month the end date was chosen in.
    if (start && !end) setDraftMonth(parseISO(start));
  };

  const handleStartChange = (day: string) => {
    setDraftStart(day);
    // Out of range, the month and year selects would have nothing to show.
    if (isLogDayWithinYears(day, yearRange)) setDraftMonth(parseLogDate(day));
  };

  const handleApply = () => {
    onChange({ startDate: draftStart, endDate: draftEnd });
    setOpen(false);
  };

  const handleAllDates = () => {
    onChange(undefined);
    setOpen(false);
  };

  const triggerLabel = value
    ? t("logs.periodRange", { range: formatLogDayRange(value.startDate, value.endDate, dateLocale) })
    : t("logs.periodAllDates");

  const availabilityLabel = bounds
    ? t("logs.availableRecords", {
        range: formatLogDayRange(
          format(parseISO(bounds.earliest), "yyyy-MM-dd"),
          format(parseISO(bounds.latest), "yyyy-MM-dd"),
          dateLocale,
        ),
      })
    : null;

  const startValid = parseLogDate(draftStart);
  const endValid = parseLogDate(draftEnd);
  const startOutOfRange = !!startValid && !isLogDayWithinYears(draftStart, yearRange);
  const endOutOfRange = !!endValid && !isLogDayWithinYears(draftEnd, yearRange);

  const draftError =
    startOutOfRange || endOutOfRange
      ? t("logs.datesBetween", { start: formatDay(minSelectableDay), end: formatDay(maxSelectableDay) })
      : startValid && endValid && endValid < startValid
        ? t("logs.endBeforeStart")
        : null;
  const canApply = !isLoading && !error && startValid && endValid && !draftError;

  const monthNames = MONTH_KEYS.map((key) => t(`logs.months.${key}`));

  return (
    <>
      {/* The label holds two dates; at 320 px it does not fit on one line and
          the button clipped it ("Period: Dec 12, 202"). Let it wrap instead of
          truncating: the end date is the part a user needs to read. */}
      <Button
        variant="default"
        onClick={openPicker}
        fullWidth
        style={{ justifyContent: "flex-start" }}
        styles={{
          root: { height: "auto", paddingBlock: 6 },
          label: { whiteSpace: "normal", lineHeight: 1.25, textAlign: "start" },
        }}
      >
        <CalendarIcon size={16} style={{ marginRight: 8 }} />
        {triggerLabel}
      </Button>
      <Modal
        opened={open}
        onClose={() => setOpen(false)}
        title={t("logs.choosePeriod")}
        size={wide ? "xl" : "md"}
      >
        <Stack gap="md">
          {isLoading ? (
            <Text size="sm" c="dimmed">
              {t("logs.loadingAvailableDates")}
            </Text>
          ) : error ? (
            <Stack gap="xs">
              <Text size="sm" c="red">
                {t("logs.loadDatesFailed")}
              </Text>
              <Button variant="default" size="xs" onClick={onRetry} className={surfaces.touchTarget}>
                {t("common.retry")}
              </Button>
            </Stack>
          ) : !bounds ? (
            <Text size="sm" c="dimmed">
              {t("logs.noLogsAvailable")}
            </Text>
          ) : (
            <Text size="sm" c="dimmed">
              {availabilityLabel}
            </Text>
          )}

          <Group grow>
            <TextInput
              label={t("logs.startDate")}
              type="date"
              value={draftStart}
              onChange={(e) => handleStartChange(e.target.value)}
              disabled={isLoading || !!error}
              min={minSelectableDay}
              max={maxSelectableDay}
              error={startOutOfRange}
            />
            <TextInput
              label={t("logs.endDate")}
              type="date"
              value={draftEnd}
              onChange={(e) => setDraftEnd(e.target.value)}
              disabled={isLoading || !!error}
              min={minSelectableDay}
              max={maxSelectableDay}
              error={endOutOfRange}
            />
          </Group>

          {draftError && (
            <Text size="sm" c="red" role="alert">
              {draftError}
            </Text>
          )}

          <Group grow>
            <Select
              label={t("logs.jumpToMonth")}
              placeholder={t("logs.month")}
              disabled={!draftMonth}
              value={draftMonth ? String(draftMonth.getMonth()) : null}
              onChange={handleMonthJump}
              data={monthNames.map((name, index) => ({ value: String(index), label: name }))}
            />
            <Select
              label={t("logs.jumpToYear")}
              placeholder={t("logs.year")}
              disabled={!draftMonth}
              value={draftMonth ? String(draftMonth.getFullYear()) : null}
              onChange={handleYearJump}
              data={years.map((year) => String(year))}
            />
          </Group>

          <DatePickerInput
            type="range"
            label={t("logs.calendar")}
            placeholder={t("logs.pickDatesRange")}
            value={[startValid ? draftStart : null, endValid ? draftEnd : null]}
            onChange={handleRangeChange}
            date={draftMonth}
            onDateChange={(val) => setDraftMonth(parseISO(val))}
            minDate={minDate}
            maxDate={maxDate}
            numberOfColumns={wide ? 2 : 1}
            // Without this a second tap on the start day is read as "clear the
            // range", so a one-day period could not be picked from the calendar.
            allowSingleDateInRange
            // One formatter for every case, in the picker's own short style.
            // Mantine's default is English only (dayjs has no locale loaded),
            // prints a single day twice, and its long form in Spanish
            // ("13 de diciembre de 2026 – 20 de diciembre de 2026") does not
            // fit a phone-width field.
            valueFormatter={({ date }) => {
              if (!Array.isArray(date) || !date[0]) return "";
              const toDay = (val: Date | string) =>
                typeof val === "string" ? val.slice(0, 10) : format(val, "yyyy-MM-dd");
              const startDay = toDay(date[0]);
              return date[1] ? formatLogDayRange(startDay, toDay(date[1]), dateLocale) : `${formatDay(startDay)} –`;
            }}
            // The calendar's own labels also come from dayjs; format them with
            // the same date-fns locale. English output is unchanged.
            monthLabelFormat={(month) => format(parseISO(month), "LLLL yyyy", { locale: dateLocale })}
            monthsListFormat={(month) => format(parseISO(month), "LLL", { locale: dateLocale })}
            weekdayFormat={(day) => format(parseISO(day), "EEEEEE", { locale: dateLocale })}
            ariaLabels={{
              previousMonth: t("logs.previousMonth"),
              nextMonth: t("logs.nextMonth"),
              previousYear: t("logs.previousYear"),
              nextYear: t("logs.nextYear"),
              previousDecade: t("logs.previousDecade"),
              nextDecade: t("logs.nextDecade"),
              monthLevelControl: t("logs.monthLevelControl"),
              yearLevelControl: t("logs.yearLevelControl"),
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
            {startValid && endValid
              ? t("logs.selectedPeriod", { start: formatDay(draftStart), end: formatDay(draftEnd) })
              : startValid
                ? t("logs.startDateSelected", { date: formatDay(draftStart) })
                : t("logs.noDatesSelected")}
          </VisuallyHidden>

          <Group justify="flex-end" gap="xs" mt="md">
            <Button variant="default" onClick={handleAllDates}>
              {t("logs.allDates")}
            </Button>
            <Button variant="default" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleApply} disabled={!canApply}>
              {t("logs.applyPeriod")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
