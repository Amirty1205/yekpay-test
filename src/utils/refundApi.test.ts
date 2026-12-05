import { describe, expect, it } from "vitest";
import type { Transaction } from "../types/transactions";
import type { RefundAttempt } from "./refunds";
import { submitRefundAttempt } from "./refundApi";

const attempt: RefundAttempt = {
  idempotencyKey: "refund-attempt-1",
  body: { amount: "2500", reason: "Customer request" },
};

const registeredRefund: Transaction = {
  id: "refund_1",
  type: "refund",
  parentId: "payment_1",
  status: "pending",
  amount: "2500",
  fee: "0",
  currency: "USD",
  createdAt: "2026-12-05T08:10:00.000Z",
  orderId: "ORD-100001",
  customer: {
    name: "John Doe",
    email: "john@example.com",
    country: "US",
  },
  card: {
    brand: "Visa",
    last4: "4242",
    country: "US",
  },
  description: "Customer request",
};

const createFetcher = (
  status: number,
  body: unknown = {},
  headers?: HeadersInit,
): typeof fetch =>
  async () => {
    const responseHeaders = new Headers(headers);
    responseHeaders.set("Content-Type", "application/json");
    return new Response(JSON.stringify(body), {
      status,
      headers: responseHeaders,
    });
  };

describe("submitRefundAttempt", () => {
  it("posts the integer amount and reason with the idempotency key", async () => {
    let requestInput: RequestInfo | URL | undefined;
    let requestInit: RequestInit | undefined;
    const fetcher: typeof fetch = async (input, init) => {
      requestInput = input;
      requestInit = init;
      return new Response(JSON.stringify(registeredRefund), { status: 201 });
    };

    const result = await submitRefundAttempt("payment_1", attempt, fetcher);

    expect(requestInput).toBe("/api/v1/transactions/payment_1/refunds");
    expect(new Headers(requestInit?.headers).get("Idempotency-Key")).toBe(
      attempt.idempotencyKey,
    );
    expect(requestInit?.body).toBe(JSON.stringify(attempt.body));
    expect(result).toEqual({ kind: "created", refund: registeredRefund });
  });

  it("maps conflict and validation responses", async () => {
    expect(
      await submitRefundAttempt("payment_1", attempt, createFetcher(409)),
    ).toEqual({ kind: "conflict" });
    expect(
      await submitRefundAttempt(
        "payment_1",
        attempt,
        createFetcher(422, { code: "NOT_REFUNDABLE" }),
      ),
    ).toEqual({ kind: "notRefundable" });
    expect(
      await submitRefundAttempt(
        "payment_1",
        attempt,
        createFetcher(422, { code: "AMOUNT_EXCEEDS_REFUNDABLE" }),
      ),
    ).toEqual({ kind: "amountExceedsBalance" });
  });

  it("maps rate limits and server errors", async () => {
    expect(
      await submitRefundAttempt(
        "payment_1",
        attempt,
        createFetcher(429, {}, { "Retry-After": "3" }),
      ),
    ).toEqual({ kind: "rateLimited", retryAfterSeconds: 3 });
    expect(
      await submitRefundAttempt("payment_1", attempt, createFetcher(500)),
    ).toEqual({ kind: "serverError" });
    expect(
      await submitRefundAttempt("payment_1", attempt, createFetcher(504)),
    ).toEqual({ kind: "uncertain", source: "timeout" });
  });

  it("reuses the exact attempt key and body after an uncertain network failure", async () => {
    const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    let count = 0;
    const fetcher: typeof fetch = async (input, init) => {
      calls.push({ input, init });
      count += 1;
      if (count === 1) throw new TypeError("Network unavailable");
      return new Response(JSON.stringify(registeredRefund), { status: 201 });
    };

    const first = await submitRefundAttempt("payment_1", attempt, fetcher);
    const retry = await submitRefundAttempt("payment_1", attempt, fetcher);

    expect(first).toEqual({ kind: "uncertain", source: "network" });
    expect(retry).toEqual({ kind: "created", refund: registeredRefund });
    expect(calls).toHaveLength(2);
    expect(calls[0].input).toBe(calls[1].input);
    expect(calls[0].init?.body).toBe(calls[1].init?.body);
    expect(
      new Headers(calls[0].init?.headers).get("Idempotency-Key"),
    ).toBe(new Headers(calls[1].init?.headers).get("Idempotency-Key"));
  });
});
