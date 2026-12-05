import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";

async function enableMocking() {
  const { worker } = await import("./mocks/browser");
  await worker.start({
    serviceWorker: {
      url: `${import.meta.env.BASE_URL}mockServiceWorker.js`,
    },
  });
}

enableMocking()
  .then(async () => {
    const { default: App } = await import("./App.tsx");

    ReactDOM.createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    console.error(
      "[MSW] Failed to start the mock service worker; the app was not mounted.",
      error,
    );
  });