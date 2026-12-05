import { http, HttpResponse } from "msw";
import {
  getTransactions,
  getRefundableAmount,
  createRefund,
  updateRefundStatus,
  resetTransactionStore,
  startAutomaticTransactionGeneration,
} from "../data/transactionStore";
import { filterTransactions } from "../data/transactionFilters";
import { paginateTransactions } from "../data/transactionPagination";
import type { Transaction } from "../types/transactions";

const idempotencyStore = new Map<
  string,
  { body: string; refund: Transaction }
>();
const inFlightStore = new Map<
  string,
  {
    body: string;
    promise: Promise<
      | { status: "created"; refund: Transaction }
      | { status: "unable" }
      | { status: "timeout" }
    >;
  }
>();
const lifecycleTimers = new Set<ReturnType<typeof setTimeout>>();
const processingTimers = new Set<ReturnType<typeof setTimeout>>();

const rateLimitWindow = 1_000;
const rateLimitMaxRequests = 5;
const requestTimestamps: number[] = [];

const rateLimitExceeded = (now = Date.now()): boolean => {
  while (
    requestTimestamps.length > 0 &&
    now - requestTimestamps[0] >= rateLimitWindow
  ) {
    requestTimestamps.shift();
  }

  if (requestTimestamps.length >= rateLimitMaxRequests) {
    return true;
  }

  requestTimestamps.push(now);
  return false;
};

const getRetryAfter = (now = Date.now()): string => {
  const oldest = requestTimestamps[0];
  if (oldest === undefined) return "1";
  return String(
    Math.max(1, Math.ceil((oldest + rateLimitWindow - now) / 1000)),
  );
};

const delay = (min: number, max: number): Promise<void> =>
  new Promise((resolve) =>
    setTimeout(resolve, min + Math.random() * (max - min)),
  );

const fixedDelay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const scheduleRefundLifecycle = (refund: Transaction): void => {
  const lifecycleTimer = setTimeout(
    () => {
      lifecycleTimers.delete(lifecycleTimer);

      const failed = Math.random() < 0.1;

      updateRefundStatus(refund.id, failed ? "failed" : "succeeded");
    },
    10_000 + Math.random() * 20_000,
  );

  lifecycleTimers.add(lifecycleTimer);
};

const shouldSimulateServerError = (): boolean => Math.random() < 0.05;

const rateLimitResponse = (retryAfter: string) =>
  HttpResponse.json(
    { message: "Too many requests" },
    {
      status: 429,
      headers: { "Retry-After": retryAfter },
    },
  );

export const resetMockApiState = (): void => {
  idempotencyStore.clear();
  inFlightStore.clear();
  requestTimestamps.length = 0;

  for (const timer of lifecycleTimers) {
    clearTimeout(timer);
  }
  lifecycleTimers.clear();

  for (const timer of processingTimers) {
    clearTimeout(timer);
  }
  processingTimers.clear();

  resetTransactionStore();
  startAutomaticTransactionGeneration();
};

startAutomaticTransactionGeneration();

export const handlers = [
  http.get("/api/v1/transactions", async ({ request }) => {
    if (rateLimitExceeded()) {
      return rateLimitResponse(getRetryAfter());
    }

    await delay(300, 2000);
    if (shouldSimulateServerError()) {
      return HttpResponse.json(
        { message: "Internal server error" },
        { status: 500 },
      );
    }

    const url = new URL(request.url);

    const transactions = filterTransactions(getTransactions(), {
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      status: url.searchParams.get("status"),
      q: url.searchParams.get("q"),
    });

    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("size") ?? 50);

    const result = paginateTransactions(transactions, { page, size });

    return HttpResponse.json({
      items: result.data,
      page: result.page,
      size: result.size,
      total: result.total,
    });
  }),

  http.get("/api/v1/transactions/:id", async ({ params }) => {
    if (rateLimitExceeded()) {
      return rateLimitResponse(getRetryAfter());
    }

    await delay(300, 2000);
    if (shouldSimulateServerError()) {
      return HttpResponse.json(
        { message: "Internal server error" },
        { status: 500 },
      );
    }

    const transaction = getTransactions().find(
      (item) => item.id === String(params.id),
    );

    if (!transaction) {
      return HttpResponse.json(
        { message: "Transaction not found" },
        { status: 404 },
      );
    }

    const refunds = getTransactions().filter(
      (item) => item.type === "refund" && item.parentId === transaction.id,
    );

    return HttpResponse.json({ ...transaction, refunds });
  }),

  http.post("/api/v1/transactions/:id/refunds", async ({ request, params }) => {
    if (rateLimitExceeded()) {
      return rateLimitResponse(getRetryAfter());
    }

    const idempotencyKey = request.headers.get("Idempotency-Key");

    if (!idempotencyKey) {
      return HttpResponse.json(
        { message: "Idempotency-Key header is required" },
        { status: 400 },
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return HttpResponse.json(
        { message: "Invalid request body" },
        { status: 400 },
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      !("amount" in body) ||
      !("reason" in body) ||
      typeof body.amount !== "string" ||
      typeof body.reason !== "string" ||
      !body.reason.trim() ||
      !/^[1-9]\d*$/.test(body.amount)
    ) {
      return HttpResponse.json(
        { message: "Invalid refund request" },
        { status: 400 },
      );
    }

    const paymentId = String(params.id);

    const idempotencyStoreKey = `${paymentId}:${idempotencyKey}`;
    const requestBody = JSON.stringify({
      amount: body.amount,
      reason: body.reason,
    });

    const existingRequest = idempotencyStore.get(idempotencyStoreKey);

    if (existingRequest) {
      if (existingRequest.body !== requestBody) {
        return HttpResponse.json(
          { message: "Idempotency key reused with a different request body" },
          { status: 409 },
        );
      }

      return HttpResponse.json(existingRequest.refund, { status: 201 });
    }

    const inFlightRequest = inFlightStore.get(idempotencyStoreKey);

    if (inFlightRequest) {
      if (inFlightRequest.body !== requestBody) {
        return HttpResponse.json(
          { message: "Idempotency key reused with a different request body" },
          { status: 409 },
        );
      }

      const inFlightResult = await Promise.race([
        inFlightRequest.promise,
        fixedDelay(8_000).then(() => ({ status: "timeout" as const })),
      ]);

      if (inFlightResult.status === "created") {
        return HttpResponse.json(inFlightResult.refund, { status: 201 });
      }

      if (inFlightResult.status === "unable") {
        return HttpResponse.json(
          { message: "Unable to create refund" },
          { status: 422 },
        );
      }

      return HttpResponse.json(
        { message: "Refund request timed out" },
        { status: 504 },
      );
    }

    if (shouldSimulateServerError()) {
      return HttpResponse.json(
        { message: "Internal server error" },
        { status: 500 },
      );
    }

    const payment = getTransactions().find(
      (transaction) => transaction.id === paymentId,
    );

    if (!payment || payment.type !== "payment") {
      return HttpResponse.json(
        { message: "Payment not found" },
        { status: 404 },
      );
    }

    const refundableAmount = getRefundableAmount(paymentId);

    if (refundableAmount === 0n) {
      return HttpResponse.json({ code: "NOT_REFUNDABLE" }, { status: 422 });
    }

    if (BigInt(body.amount) > refundableAmount) {
      return HttpResponse.json(
        { code: "AMOUNT_EXCEEDS_REFUNDABLE" },
        { status: 422 },
      );
    }

    const refundAmount = body.amount;
    const refundReason = body.reason.trim();
    let cancelProcessingTimer: (() => void) | undefined;
    let processingTimer: ReturnType<typeof setTimeout> | null = null;
    const processingPromise = new Promise<
      | { status: "created"; refund: Transaction }
      | { status: "unable" }
      | { status: "timeout" }
    >((resolve) => {
      const processingDelay = 1_000 + Math.random() * 9_000;
      processingTimer = setTimeout(() => {
        if (processingTimer !== null) {
          processingTimers.delete(processingTimer);
        }
        const refund = createRefund(paymentId, refundAmount, refundReason);

        if (refund) {
          idempotencyStore.set(idempotencyStoreKey, {
            body: requestBody,
            refund,
          });

          scheduleRefundLifecycle(refund);
        }

        inFlightStore.delete(idempotencyStoreKey);
        resolve(refund ? { status: "created", refund } : { status: "unable" });
      }, processingDelay);
      if (processingTimer !== null) {
        processingTimers.add(processingTimer);
      }

      cancelProcessingTimer = () => {
        if (processingTimer !== null) {
          processingTimers.delete(processingTimer);
          clearTimeout(processingTimer);
          processingTimer = null;
        }
        inFlightStore.delete(idempotencyStoreKey);
        resolve({ status: "timeout" });
      };
    });

    inFlightStore.set(idempotencyStoreKey, {
      body: requestBody,
      promise: processingPromise,
    });

    const result = await Promise.race([
      processingPromise,
      fixedDelay(8_000).then(() => ({ status: "timeout" as const })),
    ]);

    if (result.status === "created") {
      return HttpResponse.json(result.refund, { status: 201 });
    }

    if (result.status === "unable") {
      return HttpResponse.json(
        { message: "Unable to create refund" },
        { status: 422 },
      );
    }

    if (cancelProcessingTimer) {
      cancelProcessingTimer();
    }

    if (Math.random() < 0.5) {
      const timedOutRefund = createRefund(
        paymentId,
        refundAmount,
        refundReason,
      );

      if (timedOutRefund) {
        idempotencyStore.set(idempotencyStoreKey, {
          body: requestBody,
          refund: timedOutRefund,
        });
        scheduleRefundLifecycle(timedOutRefund);
      }
    }

    return HttpResponse.json(
      { message: "Refund request timed out" },
      { status: 504 },
    );
  }),
];
