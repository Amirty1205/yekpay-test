import { useEffect, useState } from 'react'
import { Bell, ChevronDown, UserRound, X } from 'lucide-react'
import styles from './OverviewHeader.module.css'

type CurrencyTotal = {
  code: string
  amount: number
  count: number
}

const MOCK_CURRENCY_TOTALS: CurrencyTotal[] = [
  { code: 'EUR', amount: 128450, count: 42 },
  { code: 'USD', amount: 86200, count: 35 },
  { code: 'AED', amount: 54300, count: 21 },
  { code: 'GBP', amount: 31800, count: 17 },
  { code: 'TRY', amount: 127500, count: 12 },
  { code: 'JPY', amount: 198000, count: 9 },
  { code: 'KWD', amount: 4200, count: 5 },
]

const topCurrencies = [...MOCK_CURRENCY_TOTALS]
  .sort((a, b) => b.count - a.count)
  .slice(0, 3)

const [dominantCurrency, ...otherCurrencies] = topCurrencies

const amountFormatter = new Intl.NumberFormat('fa-IR', {
  maximumFractionDigits: 0,
})

function formatAmount(amount: number) {
  return amountFormatter.format(amount)
}

function formatCount(count: number) {
  return `${amountFormatter.format(count)} تراکنش`
}

function OverviewHeader() {
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false)

  useEffect(() => {
    if (!isCurrencySheetOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsCurrencySheetOpen(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isCurrencySheetOpen])

  return (
    <>
      <header className={styles.header} aria-label="خلاصه تراکنش‌های امروز">
        <div className={styles.content}>
          <div className={styles.topBar}>
            <div className={styles.avatar} role="img" aria-label="تصویر پروفایل پذیرنده">
              <UserRound size={22} strokeWidth={1.8} aria-hidden="true" />
            </div>

            <button type="button" className={styles.iconButton} aria-label="اعلان‌ها">
              <Bell size={20} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          <div className={styles.summary}>
            <p className={styles.eyebrow}>تراکنش‌های امروز</p>

            <div className={styles.primaryTotal}>
              <div className={styles.primaryCodeRow}>
                <span className={styles.primaryCode} dir="ltr">
                  {dominantCurrency.code}
                </span>
                <span className={styles.primaryMeta}>{formatCount(dominantCurrency.count)}</span>
              </div>
              <strong className={styles.primaryAmount}>
                {formatAmount(dominantCurrency.amount)}
              </strong>
            </div>

            <div className={styles.secondaryTotals}>
              {otherCurrencies.map((currency) => (
                <div key={currency.code} className={styles.secondaryTotal}>
                  <div className={styles.secondaryHead}>
                    <span className={styles.secondaryCode} dir="ltr">
                      {currency.code}
                    </span>
                    <span className={styles.secondaryMeta}>{formatCount(currency.count)}</span>
                  </div>
                  <strong className={styles.secondaryAmount}>
                    {formatAmount(currency.amount)}
                  </strong>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            className={styles.moreButton}
            onClick={() => setIsCurrencySheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isCurrencySheetOpen}
          >
            <span>همه ارزها</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {isCurrencySheetOpen && (
        <div
          className={styles.overlay}
          role="presentation"
          onClick={() => setIsCurrencySheetOpen(false)}
        >
          <section
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-labelledby="currency-sheet-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.sheetHandle} aria-hidden="true" />

            <div className={styles.sheetHead}>
              <div>
                <h2 id="currency-sheet-title" className={styles.sheetTitle}>
                  همه ارزها
                </h2>
                <p className={styles.sheetSubtitle}>مجموع تراکنش‌های امروز به تفکیک ارز</p>
              </div>

              <button
                type="button"
                className={styles.closeButton}
                onClick={() => setIsCurrencySheetOpen(false)}
                aria-label="بستن"
                autoFocus
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <ul className={styles.currencyList}>
              {MOCK_CURRENCY_TOTALS.map((currency) => (
                <li key={currency.code} className={styles.currencyRow}>
                  <div>
                    <span className={styles.currencyCode} dir="ltr">
                      {currency.code}
                    </span>
                    <span className={styles.currencyCount}>{formatCount(currency.count)}</span>
                  </div>
                  <strong className={styles.currencyAmount}>
                    {formatAmount(currency.amount)}
                  </strong>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  )
}

export default OverviewHeader
