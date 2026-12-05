import type { TransactionDetails } from "../../types/transactions";
import { isTransactionDetails } from "../../utils/transactionValidation";

export type TransactionDetailsResult =
  | { kind: "found"; transaction: TransactionDetails }
  | { kind: "notFound" }
  | { kind: "httpError" }
  | { kind: "invalid" };

export const fetchTransactionDetails = async (
  id: string,
  signal: AbortSignal,
  fetchRequest: typeof fetch = fetch,
): Promise<TransactionDetailsResult> => {
  const response = await fetchRequest(
    `/api/v1/transactions/${encodeURIComponent(id)}`,
    { signal },
  );

  if (response.status === 404) return { kind: "notFound" };
  if (!response.ok) return { kind: "httpError" };

  const payload: unknown = await response.json();
  if (!isTransactionDetails(payload)) return { kind: "invalid" };

  return { kind: "found", transaction: payload };
};

export const beginTransactionRefresh = (
  inFlight: { current: boolean },
  onStart: () => void,
): boolean => {
  if (inFlight.current) return false;
  inFlight.current = true;
  onStart();
  return true;
};
