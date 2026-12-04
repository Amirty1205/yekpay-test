import { http, HttpResponse } from "msw";
import { getTransactions } from "../data/transactionStore";
import { filterTransactions } from "../data/transactionFilters";
import { paginateTransactions } from "../data/transactionPagination";

export const handlers = [
  http.get("/api/v1/transactions", ({ request }) => {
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
];
