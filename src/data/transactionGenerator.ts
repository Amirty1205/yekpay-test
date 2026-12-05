
import type {
  Card,
  Currency,
  Customer,
  Transaction,
} from "../types/transactions";

const currencies: Currency[] = [
  "EUR",
  "USD",
  "GBP",
  "AED",
  "TRY",
  "JPY",
  "KWD",
];

type InitialPaymentStatus = "succeeded" | "failed";

const initialStatuses: readonly InitialPaymentStatus[] = [
  "succeeded",
  "succeeded",
  "succeeded",
  "succeeded",
  "succeeded",
  "succeeded",
  "succeeded",
  "succeeded",
  "succeeded",
  "failed",
];

const customers: Customer[] = [
  { name: "John Smith", email: "john@example.com", country: "GB" },
  { name: "Emma Wilson", email: "emma@example.com", country: "US" },
  { name: "Oliver Brown", email: "oliver@example.com", country: "DE" },
  { name: "Sofia Garcia", email: "sofia@example.com", country: "ES" },
  { name: "Lucas Martin", email: "lucas@example.com", country: "FR" },
  { name: "Mia Taylor", email: "mia@example.com", country: "AU" },
  { name: "Noah Anderson", email: "noah@example.com", country: "CA" },
];

const cardBrands = ["Visa", "Mastercard", "Amex"];

const randomItem = <T,>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)];

const randomAmount = (currency: Currency): string => {
  const ranges: Record<string, [number, number]> = {
    EUR: [2000, 500000],
    USD: [2000, 500000],
    GBP: [2000, 500000],
    AED: [2000, 500000],
    TRY: [50000, 5000000],
    JPY: [200, 50000],
    KWD: [500, 150000],
  };

  const [min, max] = ranges[currency] ?? [100, 100000];

  return String(
    Math.floor(Math.random() * (max - min + 1)) + min
  );
};

const getTehranDayBounds = (date: Date) => {
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const parts = Object.fromEntries(
    dateParts.map(({ type, value }) => [type, value])
  );

  const day = `${parts.year}-${parts.month}-${parts.day}`;

  const start = new Date(`${day}T00:00:00+03:30`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return { start, end };
};

const randomDate = (start: Date, end: Date): string => {
  const timestamp =
    start.getTime() +
    Math.random() * (end.getTime() - start.getTime());

  return new Date(timestamp).toISOString();
};

export const generateTransactions = (
  count = 3000,
  referenceDate = new Date()
): Transaction[] => {
  const { start, end } = getTehranDayBounds(referenceDate);

  return Array.from({ length: count }, (_, index) => {
    const currency = randomItem(currencies);

    const customer = randomItem(customers);

    const card: Card = {
      brand: randomItem(cardBrands),
      last4: String(Math.floor(1000 + Math.random() * 9000)),
      country: customer.country,
    };

    const amount = randomAmount(currency);

    const fee = String(Math.floor(Number(amount) * 0.02));

    return {
      id: `txn_${index + 1}`,
      type: "payment" as const,
      parentId: null,
      status: randomItem(initialStatuses),
      amount,
      fee,
      currency,
      createdAt: randomDate(start, end),
      orderId: `ORD-${100000 + index}`,
      customer,
      card,
      description: `Payment for order ${100000 + index}`,
    };
  }).sort(
    (a, b) =>
      new Date(b.createdAt).getTime() -
      new Date(a.createdAt).getTime()
  );
};
