
export type Currency =
  | "EUR"
  | "USD"
  | "GBP"
  | "AED"
  | "TRY"
  | "JPY"
  | "KWD"
  | (string & {});

export type TransactionType = "payment" | "refund";

export type TransactionStatus =
  | "succeeded"
  | "pending"
  | "failed"
  | "refunded"
  | "partially_refunded"
  | (string & {});

export interface Customer {
  name: string;
  email: string;
  country: string;
}

export interface Card {
  brand: string;
  last4: string;
  country: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  parentId: string | null;
  status: TransactionStatus;
  amount: string;
  fee: string;
  currency: Currency;
  createdAt: string;
  orderId: string;
  customer: Customer;
  card: Card;
  description: string | null;
}

export interface TransactionDetails extends Transaction {
  refunds: Transaction[];
}
