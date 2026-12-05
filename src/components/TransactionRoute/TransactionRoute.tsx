import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import styles from "./TransactionRoute.module.css";

type RouteState = "loading" | "found" | "notFound" | "error";

function TransactionRoute() {
  const { id } = useParams();
  const [routeState, setRouteState] = useState<RouteState>("loading");

  useEffect(() => {
    const controller = new AbortController();
    let isCurrentRequest = true;

    const loadTransaction = async (): Promise<void> => {
      setRouteState("loading");

      try {
        const response = await fetch(
          `/api/v1/transactions/${encodeURIComponent(id ?? "")}`,
          { signal: controller.signal },
        );

        if (!isCurrentRequest) return;
        if (response.status === 404) {
          setRouteState("notFound");
          return;
        }
        if (!response.ok) {
          setRouteState("error");
          return;
        }

        setRouteState("found");
      } catch (requestError) {
        if (!isCurrentRequest) return;
        if (
          requestError instanceof DOMException &&
          requestError.name === "AbortError"
        ) {
          return;
        }
        setRouteState("error");
      }
    };

    void loadTransaction();

    return () => {
      isCurrentRequest = false;
      controller.abort();
    };
  }, [id]);

  return (
    <section className={styles.page} aria-live="polite">
      {routeState === "loading" && <p>در حال بررسی تراکنش...</p>}
      {routeState === "found" && (
        <>
          <h1>جزئیات تراکنش</h1>
          <p>نمایش جزئیات تراکنش در مرحله بعد اضافه می‌شود.</p>
        </>
      )}
      {routeState === "notFound" && (
        <>
          <h1>تراکنش پیدا نشد</h1>
          <p>تراکنشی با این شناسه وجود ندارد.</p>
        </>
      )}
      {routeState === "error" && (
        <>
          <h1>دریافت تراکنش ناموفق بود</h1>
          <p>لطفاً دوباره تلاش کنید.</p>
        </>
      )}
      <Link to="/transactions" className={styles.backLink}>
        بازگشت به تراکنش‌ها
      </Link>
    </section>
  );
}

export default TransactionRoute;
