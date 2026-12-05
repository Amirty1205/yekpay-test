import { http, HttpResponse } from "msw";
import {
  getTransactions,
  getRefundableAmount,
  createRefund,
  updateRefundStatus,
} from "../data/transactionStore";
import { filterTransactions } from "../data/transactionFilters";
import { paginateTransactions } from "../data/transactionPagination";
import type { Transaction } from "../types/transactions";

const idempotencyStore = new Map<
  string,
  { body: string; refund: Transaction }
>();

const delay = (min: number, max: number): Promise<void> =>
  new Promise((resolve) =>
    setTimeout(resolve, min + Math.random() * (max - min)),
  );

const shouldSimulateServerError = (): boolean => Math.random() < 0.05;

export const handlers = [
  http.get("/api/v1/transactions", async ({ request }) => {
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

    return HttpResponse.json(result);
  }),

  http.get("/api/v1/transactions/:id", async ({ params }) => {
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

    if (refundableAmount === 0n || BigInt(body.amount) > refundableAmount) {
      return HttpResponse.json(
        {
          message:
            "Payment is not refundable or amount exceeds refundable balance",
        },
        { status: 422 },
      );
    }

    const refund = createRefund(paymentId, body.amount, body.reason.trim());

    if (!refund) {
      return HttpResponse.json(
        { message: "Unable to create refund" },
        { status: 422 },
      );
    }

    idempotencyStore.set(idempotencyStoreKey, {
      body: requestBody,
      refund,
    });
    void delay(10_000, 30_000).then(() => {
      const failed = Math.random() < 0.1;

      updateRefundStatus(refund.id, failed ? "failed" : "succeeded");
    });

    return HttpResponse.json(refund, { status: 201 });
  }),
];
