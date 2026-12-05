const millisecondsPerDay = 24 * 60 * 60 * 1000;

const persianDateFormatter = new Intl.DateTimeFormat(
  "en-US-u-ca-persian-nu-latn",
  {
    calendar: "persian",
    timeZone: "UTC",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  },
);

const monthNames = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

export interface JalaliDateParts {
  year: number;
  month: number;
  day: number;
}

const getPersianDateParts = (date: Date): JalaliDateParts => {
  const parts = Object.fromEntries(
    persianDateFormatter
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
};

const getJalaliYearStart = (year: number): Date | null => {
  if (!Number.isInteger(year) || year < 1) return null;

  const firstSearchDay = Date.UTC(year + 621, 2, 17);
  for (let offset = 0; offset < 14; offset += 1) {
    const candidate = new Date(firstSearchDay + offset * millisecondsPerDay);
    const parts = getPersianDateParts(candidate);
    if (parts.year === year && parts.month === 1 && parts.day === 1) {
      return candidate;
    }
  }

  return null;
};

const isoDateFromUtc = (date: Date): string =>
  date.toISOString().slice(0, 10);

export const gregorianDateToJalali = (
  date: string,
): JalaliDateParts | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    return null;
  }

  return getPersianDateParts(parsedDate);
};

export const jalaliDateToGregorian = (
  date: JalaliDateParts,
): string | null => {
  if (
    !Number.isInteger(date.month) ||
    date.month < 1 ||
    date.month > 12 ||
    !Number.isInteger(date.day) ||
    date.day < 1
  ) {
    return null;
  }

  const yearStart = getJalaliYearStart(date.year);
  const nextYearStart = getJalaliYearStart(date.year + 1);
  if (!yearStart || !nextYearStart) return null;

  const yearLength =
    (nextYearStart.getTime() - yearStart.getTime()) / millisecondsPerDay;
  const monthLength =
    date.month <= 6 ? 31 : date.month <= 11 ? 30 : yearLength - 336;
  if (date.day > monthLength) return null;

  const precedingMonths =
    date.month <= 6
      ? (date.month - 1) * 31
      : 186 + (date.month - 7) * 30;
  const result = new Date(
    yearStart.getTime() +
      (precedingMonths + date.day - 1) * millisecondsPerDay,
  );
  const converted = getPersianDateParts(result);
  if (
    converted.year !== date.year ||
    converted.month !== date.month ||
    converted.day !== date.day
  ) {
    return null;
  }

  return isoDateFromUtc(result);
};

export const getJalaliMonthLength = (
  year: number,
  month: number,
): number => {
  if (!Number.isInteger(month) || month < 1 || month > 12) return 0;
  const yearStart = getJalaliYearStart(year);
  const nextYearStart = getJalaliYearStart(year + 1);
  if (!yearStart || !nextYearStart) return 0;

  const yearLength =
    (nextYearStart.getTime() - yearStart.getTime()) / millisecondsPerDay;
  return month <= 6 ? 31 : month <= 11 ? 30 : yearLength - 336;
};

export const formatJalaliDate = (gregorianDate: string): string => {
  const date = gregorianDateToJalali(gregorianDate);
  if (!date) return "";

  return `${date.year}/${String(date.month).padStart(2, "0")}/${String(date.day).padStart(2, "0")}`;
};

export const getJalaliMonthName = (month: number): string =>
  monthNames[month - 1] ?? "";
