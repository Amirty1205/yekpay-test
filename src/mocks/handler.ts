import { http, HttpResponse } from "msw";
import { getTransactions } from "../data/transactionStore";
import { filterTransactions } from "../data/transactionFilters";

export const handlers = [
  http.get("/api/v1/transactions", ({ request }) => {
    const url = new URL(request.url);

    const transactions = filterTransactions(getTransactions(), {
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      status: url.searchParams.get("status"),
    });

    return HttpResponse.json({
      data: transactions,
      total: transactions.length,
      page: 1,
      size: transactions.length,
    });
  }),
];