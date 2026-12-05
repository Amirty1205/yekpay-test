const timeZone = "Asia/Tehran";

const getDateParts = (date: Date): Record<string, string> =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );

const getDatePart = (
  parts: Record<string, string>,
  name: "year" | "month" | "day",
): string => {
  const value = parts[name];
  if (!value) {
    throw new Error(`Missing ${name} in formatted Tehran date`);
  }
  return value;
};

const parseDate = (
  date: string,
): { year: number; month: number; day: number } | null => {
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

  return { year, month, day };
};

export const getTehranDate = (date = new Date()): string => {
  const parts = getDateParts(date);
  return `${getDatePart(parts, "year")}-${getDatePart(parts, "month")}-${getDatePart(parts, "day")}`;
};

export const getNextDate = (date: string): string | null => {
  const parsedDate = parseDate(date);
  if (!parsedDate) return null;

  const nextDate = new Date(
    Date.UTC(parsedDate.year, parsedDate.month - 1, parsedDate.day + 1),
  );

  return nextDate.toISOString().slice(0, 10);
};

export const getTehranMidnightIso = (date: string): string | null => {
  const parsedDate = parseDate(date);
  if (!parsedDate) return null;

  const utcReference = new Date(
    Date.UTC(parsedDate.year, parsedDate.month - 1, parsedDate.day, 12),
  );
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(utcReference);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  const requiredParts = [
    "year",
    "month",
    "day",
    "hour",
    "minute",
    "second",
  ] as const;
  const numericValues = requiredParts.map((part) => {
    const value = values[part];
    if (!value) {
      throw new Error(`Missing ${part} in formatted Tehran date`);
    }
    return Number(value);
  });
  const [year, month, day, hour, minute, second] = numericValues;
  const offset = Date.UTC(year, month - 1, day, hour, minute, second)
    - utcReference.getTime();
  const midnight = new Date(
    Date.UTC(parsedDate.year, parsedDate.month - 1, parsedDate.day) - offset,
  );

  return midnight.toISOString();
};
