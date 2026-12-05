import { useEffect, useState } from "react";
import {
  addGeneratedTransaction,
  isAutomaticTransactionGenerationRunning,
  pauseAutomaticTransactionGeneration,
  startAutomaticTransactionGeneration,
} from "../../data/transactionStore";
import { resetMockApiState } from "../../mocks/handler";
import styles from "./DevelopmentControlPanel.module.css";

function DevelopmentControlPanel() {
  const [isRunning, setIsRunning] = useState(
    isAutomaticTransactionGenerationRunning,
  );

  useEffect(() => {
    const syncRunningState = () =>
      setIsRunning(isAutomaticTransactionGenerationRunning());
    window.addEventListener("pageshow", syncRunningState);
    window.addEventListener("pagehide", syncRunningState);

    return () => {
      window.removeEventListener("pageshow", syncRunningState);
      window.removeEventListener("pagehide", syncRunningState);
    };
  }, []);

  const regenerateDataset = () => {
    const wasRunning = isAutomaticTransactionGenerationRunning();
    resetMockApiState();
    if (!wasRunning) pauseAutomaticTransactionGeneration();
    setIsRunning(isAutomaticTransactionGenerationRunning());
  };

  const pauseGeneration = () => {
    pauseAutomaticTransactionGeneration();
    setIsRunning(isAutomaticTransactionGenerationRunning());
  };

  const startGeneration = () => {
    startAutomaticTransactionGeneration();
    setIsRunning(isAutomaticTransactionGenerationRunning());
  };

  const addTransaction = () => {
    addGeneratedTransaction();
  };

  return (
    <details className={styles.panel}>
      <summary className={styles.summary}>
        کنترل توسعه API آزمایشی
        <span className={styles.developmentLabel}>فقط توسعه</span>
      </summary>
      <div className={styles.controls}>
        <p className={styles.status} role="status">
          تولید خودکار: {isRunning ? "فعال" : "متوقف"}
        </p>
        <div className={styles.buttons}>
          <button type="button" onClick={regenerateDataset}>
            تولید دوباره 3,000 تراکنش
          </button>
          <button
            type="button"
            onClick={pauseGeneration}
            disabled={!isRunning}
          >
            توقف تولید خودکار
          </button>
          <button
            type="button"
            onClick={startGeneration}
            disabled={isRunning}
          >
            شروع تولید خودکار
          </button>
          <button type="button" onClick={addTransaction}>
            افزودن تراکنش ورودی
          </button>
        </div>
      </div>
    </details>
  );
}

export default DevelopmentControlPanel;
