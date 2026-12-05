import { describe, expect, it } from "vitest";
import type { Transaction } from "../types/transactions";
import {
  applyTransactionStoreChange,
  type TransactionListData,
  type TransactionListQuery,
} from "./transactionListUpdates";

const createPayment = (
  id: string,
  createdAt: string,
  status = "pending",
  orderId = `ORD-${id}`,
): Transaction => ({
  id,
  type: "payment",
  parentId: null,
  status,
  amount: "1000",
  fee: "20",
  currency: "USD",
  createdAt,
  orderId,
  customer: {
    name: "Test customer",
    email: "customer@example.com",
    country: "US",
  },
  card: { brand: "Visa", last4: "4242", country: "US" },
  description: "Test payment",
});

const createRefund = (
  payment: Transaction,
  id: string,
  status: string,
): Transaction => ({
  ...payment,
  id,
  type: "refund",
  parentId: payment.id,
  status,
  amount: "2500",
  description: "Test refund",
});

const query: TransactionListQuery = {
  from: "2026-12-06T00:00:00.000Z",
  to: "2026-12-07T00:00:00.000Z",
  status: null,
  q: null,
  page: 1,
  size: 50,
};

const addChange = (
  transaction: Transaction,
  snapshot: readonly Transaction[] = [transaction],
): Extract<
  Parameters<typeof applyTransactionStoreChange>[1],
  { type: "added" }
> => ({
  type: "added",
  transaction,
  snapshot,
});

describe("applyTransactionStoreChange", () => {
  it("inserts only transactions matching active filters and updates the count", () => {
    const current: TransactionListData = { items: [], total: 0 };
    const matching = createPayment(
      "matching",
      "2026-12-06T10:00:00.000Z",
      "pending",
      "ORD-NEW",
    );
    const filteredQuery = { ...query, status: "pending", q: "NEW" };

    const updated = applyTransactionStoreChange(
      current,
      addChange(matching),
      filteredQuery,
    );
    const filteredOut = applyTransactionStoreChange(
      updated,
      addChange(
        createPayment(
          "filtered",
          "2026-12-06T11:00:00.000Z",
          "failed",
          "ORD-OTHER",
        ),
      ),
      filteredQuery,
    );

    expect(updated).toEqual({ items: [matching], total: 1 });
    expect(filteredOut).toEqual(updated);
  });

  it("prepends new payments, caps the visible page, and counts off-page matches", () => {
    const items = Array.from({ length: 50 }, (_, index) =>
      createPayment(
        `payment-${index}`,
        new Date(Date.UTC(2026, 11, 6, 12, 0) - index * 60_000).toISOString(),
        "succeeded",
      ),
    );
    const current: TransactionListData = { items, total: 100 };
    const newest = createPayment(
      "newest",
      "2026-12-06T13:00:00.000Z",
      "succeeded",
    );
    const pageQuery = { ...query, status: "succeeded" };

    const withNewest = applyTransactionStoreChange(
      current,
      addChange(newest, [newest, ...items]),
      pageQuery,
    );
    const pending = createPayment(
      "off-page",
      "2026-12-06T10:00:00.000Z",
      "pending",
    );
    const succeeded: Transaction = { ...pending, status: "succeeded" };
    const withOffPageStatusChange = applyTransactionStoreChange(
      withNewest,
      {
        type: "updated",
        previous: pending,
        transaction: succeeded,
        snapshot: [newest, ...items, succeeded],
      },
      pageQuery,
    );

    expect(withNewest.items).toHaveLength(50);
    expect(withNewest.items[0]).toEqual(newest);
    expect(withNewest.items[49]).toEqual(items[48]);
    expect(withNewest.total).toBe(101);
    expect(withOffPageStatusChange.items).toEqual(withNewest.items);
    expect(withOffPageStatusChange.total).toBe(102);
  });

  it("updates one visible transaction and adjusts counts when its status filter changes", () => {
    const other = createPayment("other", "2026-12-06T11:00:00.000Z");
    const previous = createPayment(
      "updated",
      "2026-12-06T10:00:00.000Z",
      "pending",
    );
    const updated: Transaction = { ...previous, status: "succeeded" };
    const change = {
      type: "updated" as const,
      previous,
      transaction: updated,
      snapshot: [other, updated],
    };
    const allStatuses: TransactionListData = {
      items: [other, previous],
      total: 2,
    };
    const updatedList = applyTransactionStoreChange(
      allStatuses,
      change,
      query,
    );
    const pendingList = applyTransactionStoreChange(
      { items: [previous], total: 1 },
      change,
      { ...query, status: "pending" },
    );
    const succeededList = applyTransactionStoreChange(
      { items: [], total: 0 },
      change,
      { ...query, status: "succeeded" },
    );

    expect(updatedList.items).toEqual([other, updated]);
    expect(updatedList.total).toBe(2);
    expect(pendingList).toEqual({ items: [], total: 0 });
    expect(succeededList).toEqual({ items: [updated], total: 1 });
  });

  it("adds user-created refunds as refund rows and updates the same row in place", () => {
    const payment = createPayment("payment", "2026-12-06T12:00:00.000Z");
    const pendingRefund = createRefund(payment, "refund_1", "pending");
    const queryWithSearch = { ...query, q: payment.orderId };
    const added = applyTransactionStoreChange(
      { items: [payment], total: 1 },
      {
        type: "added",
        transaction: pendingRefund,
        snapshot: [pendingRefund, payment],
      },
      queryWithSearch,
    );
    const succeededRefund = { ...pendingRefund, status: "succeeded" };
    const updated = applyTransactionStoreChange(
      added,
      {
        type: "updated",
        previous: pendingRefund,
        transaction: succeededRefund,
        snapshot: [succeededRefund, payment],
      },
      queryWithSearch,
    );

    expect(added.items).toHaveLength(2);
    expect(added.items[0]).toMatchObject({
      id: "refund_1",
      type: "refund",
      parentId: payment.id,
      status: "pending",
    });
    expect(added.total).toBe(2);
    expect(updated.items[0]).toMatchObject({
      id: "refund_1",
      type: "refund",
      parentId: payment.id,
      status: "succeeded",
    });
    expect(updated.items[1]).toBe(payment);
    expect(updated.total).toBe(2);
  });

  it("lists multiple refunds separately without duplicating their payment or rows", () => {
    const payment = createPayment("payment", "2026-12-06T12:00:00.000Z");
    const firstRefund = createRefund(payment, "refund_1", "pending");
    const secondRefund = createRefund(payment, "refund_2", "pending");
    const queryWithSearch = { ...query, q: payment.orderId };

    const withFirstRefund = applyTransactionStoreChange(
      { items: [payment], total: 1 },
      addChange(firstRefund, [firstRefund, payment]),
      queryWithSearch,
    );
    const withBothRefunds = applyTransactionStoreChange(
      withFirstRefund,
      addChange(secondRefund, [secondRefund, firstRefund, payment]),
      queryWithSearch,
    );
    const duplicateAddition = applyTransactionStoreChange(
      withBothRefunds,
      addChange(secondRefund, [secondRefund, firstRefund, payment]),
      queryWithSearch,
    );

    expect(withBothRefunds.items.map(({ id }) => id)).toEqual([
      "refund_2",
      "refund_1",
      payment.id,
    ]);
    expect(
      withBothRefunds.items
        .filter((transaction) => transaction.type === "refund")
        .map(({ parentId }) => parentId),
    ).toEqual([payment.id, payment.id]);
    expect(withBothRefunds.total).toBe(3);
    expect(duplicateAddition).toBe(withBothRefunds);

    const succeededRefund = { ...firstRefund, status: "succeeded" };
    const afterTransition = applyTransactionStoreChange(
      withBothRefunds,
      {
        type: "updated",
        previous: firstRefund,
        transaction: succeededRefund,
        snapshot: [secondRefund, succeededRefund, payment],
      },
      queryWithSearch,
    );

    expect(afterTransition.items).toHaveLength(3);
    expect(afterTransition.items[0]).toBe(secondRefund);
    expect(afterTransition.items[1]).toMatchObject({
      id: firstRefund.id,
      type: "refund",
      status: "succeeded",
    });
    expect(afterTransition.items[2]).toBe(payment);
    expect(afterTransition.total).toBe(3);
  });
});
