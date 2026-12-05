import type { Transaction } from "../types/transactions";
import type { RefundAttempt } from "./refunds";
import { isTransaction } from "./transactionValidation";

export type RefundApiResult =
  | { kind: "created"; refund: Transaction | null }
  | { kind: "conflict" }
  | { kind: "notRefundable" }
  | { kind: "amountExceedsBalance" }
  | { kind: "rateLimited"; retryAfterSeconds: number | null }
  | { kind: "serverError" }
  | { kind: "uncertain"; source: "timeout" | "network" }
  | { kind: "rejected"; status: number };

const readErrorCode = async (response: Response): Promise<string | null> => {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "code" in body &&
      typeof body.code === "string"
    ) {
      return body.code;
    }
  } catch {
    return null;
  }

  return null;
};

const getRetryAfterSeconds = (response: Response): number | null => {
  const header = response.headers.get("Retry-After");
  if (!header || !/^\d+$/.test(header)) return null;
  const seconds = Number(header);
  return Number.isSafeInteger(seconds) ? seconds : null;
};

export const submitRefundAttempt = async (
  paymentId: string,
  attempt: RefundAttempt,
  fetchRequest: typeof fetch = fetch,
): Promise<RefundApiResult> => {
  let response: Response;

  try {
    response = await fetchRequest(
      `/api/v1/transactions/${encodeURIComponent(paymentId)}/refunds`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": attempt.idempotencyKey,
        },
        body: JSON.stringify(attempt.body),
      },
    );
  } catch {
    return { kind: "uncertain", source: "network" };
  }

  if (response.status === 201) {
    let refund: Transaction | null = null;
    try {
      const body: unknown = await response.json();
      if (
        isTransaction(body) &&
        body.type === "refund" &&
        body.parentId === paymentId &&
        body.amount === attempt.body.amount
      ) {
        refund = body;
      }
    } catch {
      refund = null;
    }
    return { kind: "created", refund };
  }
  if (response.status === 409) return { kind: "conflict" };
  if (response.status === 422) {
    const code = await readErrorCode(response);
    if (code === "NOT_REFUNDABLE") return { kind: "notRefundable" };
    if (code === "AMOUNT_EXCEEDS_REFUNDABLE") {
      return { kind: "amountExceedsBalance" };
    }
  }
  if (response.status === 429) {
    return {
      kind: "rateLimited",
      retryAfterSeconds: getRetryAfterSeconds(response),
    };
  }
  if (response.status === 500) return { kind: "serverError" };
  if (response.status === 504) return { kind: "uncertain", source: "timeout" };
  if (response.status >= 500) return { kind: "uncertain", source: "network" };

  return { kind: "rejected", status: response.status };
};
