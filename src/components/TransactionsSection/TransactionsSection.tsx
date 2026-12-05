
import styles from './TransactionsSection.module.css';

function TransactionsSection() {
  return (
    <section className={styles.section}>
      <div className={styles.filterPanel}>
        {/* Search and filters will go here */}
      </div>

      <div className={styles.transactionList}>
        {/* Transactions will go here */}
      </div>
    </section>
  );
}

export default TransactionsSection;
