import { http, HttpResponse } from "msw";
import { getTransactions } from "../data/transactionStore";

export const handlers = [
  http.get("/api/v1/transactions", () => {
    const transactions = getTransactions();

    return HttpResponse.json({
      data: transactions,
      total: transactions.length,
      page: 1,
      size: transactions.length,
    });
  }),
];