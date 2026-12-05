import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatJalaliDate,
  getJalaliMonthLength,
  getJalaliMonthName,
  gregorianDateToJalali,
  jalaliDateToGregorian,
  type JalaliDateParts,
} from "../../utils/jalaliDate";
import { getTehranDate } from "../../utils/tehranDate";
import { toEnglishDigits } from "../../utils/transactionPresentation";
import styles from "./JalaliDatePicker.module.css";

const weekDays = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

const getCalendarMonth = (value: string): JalaliDateParts => {
  const date =
    (value && gregorianDateToJalali(value)) ||
    gregorianDateToJalali(getTehranDate());
  if (!date) {
    throw new Error("Could not determine the Jalali date for the calendar");
  }

  return { ...date, day: 1 };
};

function JalaliDatePicker({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    getCalendarMonth(value),
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedDate = value ? gregorianDateToJalali(value) : null;
  const selectedLabel = value ? formatJalaliDate(value) : "انتخاب تاریخ";
  const monthLength = getJalaliMonthLength(
    visibleMonth.year,
    visibleMonth.month,
  );
  const firstDay = jalaliDateToGregorian({
    year: visibleMonth.year,
    month: visibleMonth.month,
    day: 1,
  });
  const leadingDays = firstDay
    ? (new Date(`${firstDay}T00:00:00.000Z`).getUTCDay() + 1) % 7
    : 0;
  const calendarCells = Array.from(
    { length: leadingDays + monthLength },
    (_, index) => (index < leadingDays ? null : index - leadingDays + 1),
  );

  const toggleCalendar = (): void => {
    if (!isOpen) setVisibleMonth(getCalendarMonth(value));
    setIsOpen((open) => !open);
  };

  const moveMonth = (direction: -1 | 1): void => {
    setVisibleMonth((current) => {
      if (direction < 0 && current.month === 1) {
        return { year: current.year - 1, month: 12, day: 1 };
      }
      if (direction > 0 && current.month === 12) {
        return { year: current.year + 1, month: 1, day: 1 };
      }

      return { ...current, month: current.month + direction };
    });
  };

  const selectDate = (day: number): void => {
    const gregorianDate = jalaliDateToGregorian({
      year: visibleMonth.year,
      month: visibleMonth.month,
      day,
    });
    if (!gregorianDate) return;

    onChange(gregorianDate);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className={styles.dateField}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.dateTrigger}
        aria-label={`${label}: ${selectedLabel}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={toggleCalendar}
      >
        <span>{selectedLabel}</span>
        <ChevronRight size={17} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          className={styles.calendar}
          role="dialog"
          aria-label={`انتخاب ${label}`}
          onKeyDown={(event) => {
            if (event.key === "Escape") setIsOpen(false);
          }}
        >
          <div className={styles.calendarHeader}>
            <button
              type="button"
              aria-label="ماه قبل"
              onClick={() => moveMonth(-1)}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
            <strong>
              {getJalaliMonthName(visibleMonth.month)}{" "}
              {toEnglishDigits(String(visibleMonth.year))}
            </strong>
            <button
              type="button"
              aria-label="ماه بعد"
              onClick={() => moveMonth(1)}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
          </div>

          <div className={styles.calendarGrid} role="grid">
            {weekDays.map((day, index) => (
              <span
                className={styles.weekDay}
                key={`${day}-${index}`}
                role="columnheader"
              >
                {day}
              </span>
            ))}
            {calendarCells.map((day, index) => {
              if (day === null) {
                return (
                  <span
                    className={styles.emptyDay}
                    key={`empty-${index}`}
                    role="gridcell"
                    aria-hidden="true"
                  />
                );
              }

              const gregorianDate = jalaliDateToGregorian({
                year: visibleMonth.year,
                month: visibleMonth.month,
                day,
              });
              const isOutOfRange =
                !gregorianDate ||
                (min !== undefined && gregorianDate < min) ||
                (max !== undefined && gregorianDate > max);

              return (
                <span className={styles.dayCell} key={day} role="gridcell">
                  <button
                    type="button"
                    className={styles.dayButton}
                    disabled={isOutOfRange}
                    aria-label={`${day} ${getJalaliMonthName(visibleMonth.month)} ${visibleMonth.year}`}
                    aria-pressed={
                      selectedDate?.year === visibleMonth.year &&
                      selectedDate.month === visibleMonth.month &&
                      selectedDate.day === day
                    }
                    onClick={() => selectDate(day)}
                  >
                    {toEnglishDigits(String(day))}
                  </button>
                </span>
              );
            })}
          </div>

          {value && (
            <button
              type="button"
              className={styles.clearDate}
              onClick={() => {
                onChange("");
                setIsOpen(false);
              }}
            >
              پاک کردن تاریخ
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default JalaliDatePicker;
