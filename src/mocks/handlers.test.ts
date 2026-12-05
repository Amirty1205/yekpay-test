import { setupServer } from "msw/node";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Transaction } from "../types/transactions";

vi.mock("../data/transactionGenerator", () => ({
  generateTransactions: () => [
    {
      id: "payment_1",
      type: "payment",
      parentId: null,
      status: "succeeded",
      amount: "10000",
      fee: "200",
      currency: "USD",
      createdAt: "2026-12-05T08:00:00.000Z",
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
      description: "Test payment",
    },
    {
      id: "payment_2",
      type: "payment",
      parentId: null,
      status: "pending",
      amount: "20000",
      fee: "400",
      currency: "EUR",
      createdAt: "2026-12-05T09:00:00.000Z",
      orderId: "ORD-100002",
      customer: {
        name: "Emma Roe",
        email: "emma@example.com",
        country: "GB",
      },
      card: {
        brand: "Mastercard",
        last4: "1111",
        country: "GB",
      },
      description: "Second payment",
    },
    {
      id: "payment_3",
      type: "payment",
      parentId: null,
      status: "failed",
      amount: "30000",
      fee: "600",
      currency: "GBP",
      createdAt: "2026-12-04T09:00:00.000Z",
      orderId: "ORD-100003",
      customer: {
        name: "Sam Lee",
        email: "sam@example.com",
        country: "GB",
      },
      card: {
        brand: "Amex",
        last4: "9876",
        country: "GB",
      },
      description: "Third payment",
    },
  ],
}));

interface PaginationResponse {
  items: Transaction[];
  total: number;
  page: number;
  size: number;
}

interface ErrorResponse {
  message?: string;
  code?: string;
}

const apiUrl = "http://localhost";

const readJson = async <T>(response: Response): Promise<T> =>
  response.json() as Promise<T>;

describe("MSW transaction handlers", () => {
  let server: ReturnType<typeof setupServer>;
  let store: typeof import("../data/transactionStore");

  beforeEach(async () => {
    vi.resetModules();
    vi.restoreAllMocks();
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    store = await import("../data/transactionStore");
    const mockModule = await import("./handler");
    mockModule.resetMockApiState();
    server = setupServer(...mockModule.handlers);
    vi.stubGlobal("location", new URL(apiUrl));
    server.listen();
  });

  afterEach(async () => {
    const mockModule = await import("./handler");
    mockModule.resetMockApiState();
    server.close();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const getWithDelay = async (path: string): Promise<Response> => {
    vi.useFakeTimers();
    const responsePromise = fetch(`${apiUrl}${path}`);
    await vi.advanceTimersByTimeAsync(2_000);
    return responsePromise;
  };

  const postJson = async (
    path: string,
    body: unknown,
    idempotencyKey?: string,
  ): Promise<Response> => {
    vi.useFakeTimers();
    const headers = new Headers({ "Content-Type": "application/json" });
    if (idempotencyKey) {
      headers.set("Idempotency-Key", idempotencyKey);
    }

    const responsePromise = fetch(`${apiUrl}${path}`, {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    await vi.advanceTimersByTimeAsync(8_000);
    return responsePromise;
  };

  describe("GET /api/v1/transactions", () => {
    it("returns paginated transactions", async () => {
      const response = await getWithDelay("/api/v1/transactions?page=2&size=2");
      const body = await readJson<PaginationResponse>(response);

      expect(response.status).toBe(200);
      expect(body.page).toBe(2);
      expect(body.size).toBe(2);
      expect(body.total).toBe(3);
      expect(body.items).toHaveLength(1);
      expect(body).not.toHaveProperty("data");
    });

    it("supports date, status, and search filters", async () => {
      const response = await getWithDelay(
        "/api/v1/transactions?from=2026-12-05T00:00:00.000Z&to=2026-12-06T00:00:00.000Z&status=succeeded&q=4242",
      );
      const body = await readJson<PaginationResponse>(response);

      expect(response.status).toBe(200);
      expect(body.total).toBe(1);
      expect(body.items.map((transaction) => transaction.id)).toEqual([
        "payment_1",
      ]);
    });

    it("returns a simulated 500 error", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.01);

      const response = await getWithDelay("/api/v1/transactions");
      const body = await readJson<ErrorResponse>(response);

      expect(response.status).toBe(500);
      expect(body.message).toBe("Internal server error");
    });
  });

  describe("GET /api/v1/transactions/:id", () => {
    it("returns transaction details with refunds", async () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(0.5);

      const refundResponse = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "1000", reason: "Details test" },
        "details-refund",
      );
      expect(refundResponse.status).toBe(201);

      const response = await getWithDelay("/api/v1/transactions/payment_1");
      const body = await readJson<Transaction & { refunds: Transaction[] }>(
        response,
      );

      expect(response.status).toBe(200);
      expect(body.id).toBe("payment_1");
      expect(body.refunds).toHaveLength(1);
      expect(body.refunds[0].parentId).toBe("payment_1");
    });

    it("returns 404 for an unknown transaction", async () => {
      const response = await getWithDelay(
        "/api/v1/transactions/unknown_payment",
      );
      const body = await readJson<ErrorResponse>(response);

      expect(response.status).toBe(404);
      expect(body.message).toBe("Transaction not found");
    });

    it("returns a simulated 500 error", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.01);

      const response = await getWithDelay("/api/v1/transactions/payment_1");
      const body = await readJson<ErrorResponse>(response);

      expect(response.status).toBe(500);
      expect(body.message).toBe("Internal server error");
    });
  });

  describe("POST /api/v1/transactions/:id/refunds", () => {
    it("creates a pending refund and returns 201", async () => {
      const response = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "2500", reason: "Customer request" },
        "valid-refund",
      );
      const body = await readJson<Transaction>(response);

      expect(response.status).toBe(201);
      expect(body.type).toBe("refund");
      expect(body.status).toBe("pending");
      expect(body.amount).toBe("2500");
      expect(store.getRefundableAmount("payment_1")).toBe(7500n);
    });

    it("returns 400 when the idempotency key is missing", async () => {
      const response = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "100", reason: "Missing key" },
      );
      const body = await readJson<ErrorResponse>(response);

      expect(response.status).toBe(400);
      expect(body.message).toBe("Idempotency-Key header is required");
    });

    it("returns 400 for an invalid request body", async () => {
      const invalidResponse = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "-100", reason: "Invalid" },
        "invalid-body",
      );
      expect(invalidResponse.status).toBe(400);

      vi.useFakeTimers();
      const malformedResponse = await fetch(
        `${apiUrl}/api/v1/transactions/payment_1/refunds`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "malformed-body",
          },
          body: "{",
        },
      );
      expect(malformedResponse.status).toBe(400);
    });

    it("returns 404 for an unknown payment", async () => {
      const response = await postJson(
        "/api/v1/transactions/unknown_payment/refunds",
        { amount: "100", reason: "Unknown" },
        "unknown-payment",
      );

      expect(response.status).toBe(404);
    });

    it("returns 422 when exceeding the refundable amount", async () => {
      const response = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "10001", reason: "Too large" },
        "too-large",
      );
      const body = await readJson<ErrorResponse>(response);

      expect(response.status).toBe(422);
      expect(body.code).toBe("AMOUNT_EXCEEDS_REFUNDABLE");
    });

    it("returns 422 when the payment is not refundable", async () => {
      const response = await postJson(
        "/api/v1/transactions/payment_2/refunds",
        { amount: "1000", reason: "Pending payment" },
        "not-refundable",
      );
      const body = await readJson<ErrorResponse>(response);

      expect(response.status).toBe(422);
      expect(body.code).toBe("NOT_REFUNDABLE");
    });

    it("returns the original refund for a repeated idempotency key", async () => {
      const first = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "2000", reason: "Same request" },
        "repeat-request",
      );
      const firstBody = await readJson<Transaction>(first);
      const second = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "2000", reason: "Same request" },
        "repeat-request",
      );
      const secondBody = await readJson<Transaction>(second);

      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(secondBody).toEqual(firstBody);
      expect(
        store.getTransactions().filter((item) => item.type === "refund"),
      ).toHaveLength(1);
    });

    it("returns 409 when an idempotency key is reused with a different body", async () => {
      await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "1500", reason: "Original request" },
        "conflicting-request",
      );
      const conflict = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "1600", reason: "Different request" },
        "conflicting-request",
      );
      const body = await readJson<ErrorResponse>(conflict);

      expect(conflict.status).toBe(409);
      expect(body.message).toContain("different request body");
    });

    it("does not create a refund after a simulated 500", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.01);

      const response = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "3000", reason: "Server error" },
        "server-error",
      );
      const body = await readJson<ErrorResponse>(response);

      expect(response.status).toBe(500);
      expect(body.message).toBe("Internal server error");
      expect(
        store.getTransactions().filter((item) => item.type === "refund"),
      ).toHaveLength(0);
    });

    it("pending refunds reserve refundable balance", async () => {
      await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "6000", reason: "Reserve balance" },
        "reserve-balance",
      );
      expect(store.getRefundableAmount("payment_1")).toBe(4000n);

      const response = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "5000", reason: "Exceeds reservation" },
        "reserve-too-large",
      );

      expect(response.status).toBe(422);
    });

    it("failed refunds release the reserved balance", async () => {
      await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "4000", reason: "Failed refund" },
        "failed-refund",
      );
      expect(store.getRefundableAmount("payment_1")).toBe(6000n);

      vi.spyOn(Math, "random").mockReturnValue(0.01);
      await vi.advanceTimersByTimeAsync(30_000);

      expect(store.getRefundableAmount("payment_1")).toBe(10000n);
      const payment = store
        .getTransactions()
        .find((item) => item.id === "payment_1");
      expect(payment?.status).toBe("succeeded");
    });

    it("marks a payment partially refunded after a successful partial refund", async () => {
      await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "4000", reason: "Partial refund" },
        "partial-success",
      );
      await vi.advanceTimersByTimeAsync(30_000);

      const payment = store
        .getTransactions()
        .find((item) => item.id === "payment_1");

      expect(payment?.status).toBe("partially_refunded");
      expect(store.getRefundableAmount("payment_1")).toBe(6000n);
    });

    it("prevents concurrent refunds from exceeding the payment amount", async () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(0.5);

      const createRequest = (idempotencyKey: string) =>
        fetch(`${apiUrl}/api/v1/transactions/payment_1/refunds`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            amount: "6000",
            reason: "Concurrent refund test",
          }),
        });

      // Start both requests before advancing time.
      const firstRequest = createRequest("concurrent-refund-1");
      const secondRequest = createRequest("concurrent-refund-2");

      // Allow both requests to process.
      await vi.advanceTimersByTimeAsync(8_000);

      const [firstResponse, secondResponse] = await Promise.all([
        firstRequest,
        secondRequest,
      ]);

      const statuses = [firstResponse.status, secondResponse.status].sort();

      expect(statuses).toEqual([201, 422]);

      const refunds = store
        .getTransactions()
        .filter(
          (transaction) =>
            transaction.type === "refund" &&
            transaction.parentId === "payment_1",
        );

      expect(refunds).toHaveLength(1);
      expect(refunds[0].amount).toBe("6000");
      expect(refunds[0].status).toBe("pending");

      expect(store.getRefundableAmount("payment_1")).toBe(4000n);
    });

    it("creates only one refund for simultaneous requests with the same idempotency key", async () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(0.5);

      const createRequest = () =>
        fetch(`${apiUrl}/api/v1/transactions/payment_1/refunds`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "concurrent-same-key",
          },
          body: JSON.stringify({
            amount: "3000",
            reason: "Concurrent idempotency test",
          }),
        });

      const firstRequest = createRequest();
      const secondRequest = createRequest();

      await vi.advanceTimersByTimeAsync(8_000);

      const [firstResponse, secondResponse] = await Promise.all([
        firstRequest,
        secondRequest,
      ]);

      const firstBody = await readJson<Transaction>(firstResponse);
      const secondBody = await readJson<Transaction>(secondResponse);

      expect(firstResponse.status).toBe(201);
      expect(secondResponse.status).toBe(201);
      expect(firstBody).toEqual(secondBody);

      const refunds = store
        .getTransactions()
        .filter(
          (transaction) =>
            transaction.type === "refund" &&
            transaction.parentId === "payment_1",
        );

      expect(refunds).toHaveLength(1);
      expect(store.getRefundableAmount("payment_1")).toBe(7000n);
    });

    it("marks a payment refunded after a successful full refund", async () => {
      await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "10000", reason: "Full refund" },
        "full-success",
      );
      await vi.advanceTimersByTimeAsync(30_000);

      const payment = store
        .getTransactions()
        .find((item) => item.id === "payment_1");

      expect(payment?.status).toBe("refunded");
      expect(store.getRefundableAmount("payment_1")).toBe(0n);
    });
  });

  describe("refund timeout and idempotency", () => {
    it("returns 201 when processing completes within 8 seconds", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);

      const response = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "1000", reason: "Fast refund" },
        "fast-refund",
      );

      expect(response.status).toBe(201);
    });

    it("returns 504 without registering a refund when processing exceeds 8 seconds", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);

      const response = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "1000", reason: "Slow refund" },
        "slow-refund",
      );

      expect(response.status).toBe(504);
      expect(
        store.getTransactions().filter((item) => item.type === "refund"),
      ).toHaveLength(0);
    });

    it("returns the registered refund on retry after a timeout", async () => {
      const randomResults = [0.5, 0.5, 0.99, 0.1];
      vi.spyOn(Math, "random").mockImplementation(
        () => randomResults.shift() ?? 0.5,
      );

      const requestBody = { amount: "1000", reason: "Registered timeout" };
      const firstResponse = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        requestBody,
        "registered-timeout",
      );

      expect(firstResponse.status).toBe(504);

      const refunds = store
        .getTransactions()
        .filter(
          (transaction) =>
            transaction.type === "refund" &&
            transaction.parentId === "payment_1",
        );
      expect(refunds).toHaveLength(1);
      expect(refunds[0].status).toBe("pending");

      const retryResponse = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        requestBody,
        "registered-timeout",
      );
      const retriedRefund = await readJson<Transaction>(retryResponse);

      expect(retryResponse.status).toBe(201);
      expect(retriedRefund.id).toBe(refunds[0].id);
      expect(
        store
          .getTransactions()
          .filter(
            (transaction) =>
              transaction.type === "refund" &&
              transaction.parentId === "payment_1",
          ),
      ).toHaveLength(1);
    });

    it("allows a retry to create a refund after an unregistered timeout", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      const timedOut = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "1000", reason: "Retryable refund" },
        "retryable-refund",
      );
      expect(timedOut.status).toBe(504);

      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const retried = await postJson(
        "/api/v1/transactions/payment_1/refunds",
        { amount: "1000", reason: "Retryable refund" },
        "retryable-refund",
      );

      expect(retried.status).toBe(201);
      expect(
        store.getTransactions().filter((item) => item.type === "refund"),
      ).toHaveLength(1);
    });
  });

  describe("rate limiting", () => {
    it("accepts five requests and rejects the sixth with Retry-After", async () => {
      vi.useFakeTimers();

      for (let index = 0; index < 5; index += 1) {
        const response = await fetch(
          `${apiUrl}/api/v1/transactions/payment_1/refunds`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ amount: "100", reason: "Rate test" }),
          },
        );
        expect(response.status).not.toBe(429);
      }

      const limited = await fetch(
        `${apiUrl}/api/v1/transactions/payment_1/refunds`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ amount: "100", reason: "Rate test" }),
        },
      );

      expect(limited.status).toBe(429);
      expect(limited.headers.get("Retry-After")).toMatch(/^[1-9]\d*$/);
    });

    it("accepts requests again after the rate-limit window expires", async () => {
      vi.useFakeTimers();

      for (let index = 0; index < 6; index += 1) {
        await fetch(`${apiUrl}/api/v1/transactions/payment_1/refunds`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ amount: "100", reason: "Window test" }),
        });
      }

      await vi.advanceTimersByTimeAsync(1_001);

      const accepted = await fetch(
        `${apiUrl}/api/v1/transactions/payment_1/refunds`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ amount: "100", reason: "Window test" }),
        },
      );

      expect(accepted.status).not.toBe(429);
    });
  });

  describe("automatic transaction generation", () => {
    it("generates and exposes a valid transaction after 5-15 seconds", async () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const mockModule = await import("./handler");
      mockModule.resetMockApiState();

      const before = store.getTransactions().length;
      await vi.advanceTimersByTimeAsync(10_000);

      const generated = store
        .getTransactions()
        .find((transaction) => transaction.id.startsWith("generated_txn_"));

      expect(store.getTransactions().length).toBe(before + 1);
      expect(generated).toBeDefined();
      expect(generated?.type).toBe("payment");
      expect(generated?.amount).toMatch(/^[1-9]\d*$/);
      expect(generated?.customer.email).toContain("@");
      expect(generated?.card.last4).toMatch(/^\d{4}$/);

      const detail = await getWithDelay(
        `/api/v1/transactions/${generated?.id}`,
      );
      expect(detail.status).toBe(200);
    });

    it("does not start duplicate generation intervals", async () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const mockModule = await import("./handler");
      mockModule.resetMockApiState();
      mockModule.resetMockApiState();

      const before = store.getTransactions().length;
      await vi.advanceTimersByTimeAsync(10_000);

      expect(store.getTransactions().length).toBe(before + 1);
    });
  });
});
