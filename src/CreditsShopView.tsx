import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Coins,
  CreditCard,
  History,
  ShieldCheck,
  Zap,
} from 'lucide-react'
import type { User } from 'firebase/auth'
import {
  CREDIT_PACKAGES,
  purchaseCreditPackage,
  type CreditPackage,
  type CreditTransaction,
} from './lib/untag/account'
import type { Language } from './translations'
import {
  StaggerGroup,
  StaggerItem,
  TiltSurface,
  snappySpring,
  studioSpring,
} from './components/MotionPrimitives'

interface CreditsShopViewProps {
  user: User
  credits: number
  totalUntagged: number
  transactions: CreditTransaction[]
  language: Language
  onPurchaseSuccess: (newBalance: number, tx: CreditTransaction) => void
  onToast: (msg: string) => void
}

function formatTxDate(iso: string, isNl: boolean): string {
  try {
    return new Date(iso).toLocaleDateString(isNl ? 'nl-NL' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export function CreditsShopView({
  user,
  credits,
  totalUntagged,
  transactions,
  language,
  onPurchaseSuccess,
  onToast,
}: CreditsShopViewProps) {
  const [buyingId, setBuyingId] = useState<string | null>(null)
  const isNl = language === 'nl'

  const handleBuyPackage = async (pkg: CreditPackage) => {
    setBuyingId(pkg.id)
    try {
      const { newCredits, transaction } = await purchaseCreditPackage(user, pkg)
      onPurchaseSuccess(newCredits, transaction)
      onToast(
        isNl
          ? `+${pkg.credits} credits bijgeschreven op je account!`
          : `+${pkg.credits} credits added to your account!`,
      )
    } catch {
      onToast(
        isNl
          ? 'Kon credits niet bijschrijven. Probeer het opnieuw.'
          : 'Failed to add credits. Please try again.',
      )
    } finally {
      setBuyingId(null)
    }
  }

  return (
    <motion.section
      className="dashboard-section"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={studioSpring}
    >
      {/* Header & Balance Summary */}
      <div className="dashboard-page-header">
        <div>
          <div className="section-eyebrow">
            {isNl ? 'CREDITS & FACTURATIE' : 'CREDITS & BILLING'}
          </div>
          <h2>{isNl ? 'Koop Credits' : 'Buy Credits'}</h2>
          <p className="dashboard-page-subtitle">
            {isNl
              ? '1 credit = 1 volledig ge-untaggede MP3 of WAV master (tot 100 MB), inclusief in-browser BPM & Key detectie en cloud-opslag in jouw Untagged bibliotheek.'
              : '1 credit = 1 fully untagged MP3 or WAV master (up to 100 MB), including in-browser BPM & Key detection and cloud storage in your Untagged library.'}
          </p>
        </div>

        <motion.div
          key={credits}
          initial={{ scale: 0.96 }}
          animate={{ scale: 1 }}
          transition={snappySpring}
          className="credits-balance-hero-card"
        >
          <div className="balance-card-item">
            <span className="balance-card-label">{isNl ? 'Huidig Saldo' : 'Current Balance'}</span>
            <div className="balance-card-value">
              <Coins size={20} className="text-mint" />
              <strong>{credits}</strong>
              <span>credits</span>
            </div>
          </div>
          <div className="balance-card-divider" />
          <div className="balance-card-item">
            <span className="balance-card-label">
              {isNl ? 'Tracks Ge-untagged' : 'Tracks Untagged'}
            </span>
            <div className="balance-card-value">
              <strong>{totalUntagged}</strong>
              <span>tracks</span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* 3 Credit Packages Grid (1-col Mobile -> 2-col Tablet -> 3-col Desktop) */}
      <StaggerGroup inView={false} className="credits-packages-grid">
        {CREDIT_PACKAGES.map((pkg) => {
          const isBuying = buyingId === pkg.id
          const features = isNl ? pkg.featuresNl : pkg.featuresEn

          return (
            <StaggerItem key={pkg.id}>
              <TiltSurface
                maxTilt={4}
                className={`credit-package-card h-full ${pkg.popular ? 'is-popular' : ''}`}
              >
                {pkg.popular && (
                  <div className="popular-package-ribbon">
                    <Zap size={12} />
                    <span>{isNl ? 'MEEST GEKOZEN' : 'MOST POPULAR'}</span>
                  </div>
                )}

                <div className="package-header">
                  <span className="package-name">{isNl ? pkg.nameNl : pkg.nameEn}</span>
                  <div className="package-credits-badge">
                    <Coins size={15} />
                    <span>{pkg.credits} Credits</span>
                  </div>
                </div>

                <p className="package-tagline">{isNl ? pkg.taglineNl : pkg.taglineEn}</p>

                <div className="package-price-block">
                  <div className="package-price">
                    € {pkg.priceEur.toFixed(2).replace('.', isNl ? ',' : '.')}
                  </div>
                  <span className="package-per-credit">
                    {pkg.perCreditEur} {isNl ? 'per track • eenmalig' : 'per track • one-off'}
                  </span>
                </div>

                <ul className="package-features-list">
                  {features.map((feat, idx) => (
                    <li key={idx}>
                      <Check size={15} className="text-mint" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  className={
                    pkg.popular ? 'primary-button package-buy-btn' : 'soft-button package-buy-btn'
                  }
                  onClick={() => void handleBuyPackage(pkg)}
                  disabled={isBuying || buyingId !== null}
                >
                  {isBuying ? <span className="spinner" /> : <CreditCard size={16} />}
                  <span>
                    {isNl ? `Koop ${pkg.credits} Credits` : `Buy ${pkg.credits} Credits`}
                  </span>
                </motion.button>
              </TiltSurface>
            </StaggerItem>
          )
        })}
      </StaggerGroup>

      {/* Modular Payment Info Note */}
      <div className="payment-modular-banner">
        <div className="payment-modular-inner">
          <ShieldCheck size={18} className="text-mint shrink-0" />
          <div>
            <strong>
              {isNl
                ? 'Directe Credit Bijschrijving & Veilige Firestore Transactielog'
                : 'Instant Credit Top-Up & Verified Firestore Transaction Log'}
            </strong>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--muted)' }}>
              {isNl
                ? 'Credits worden atomair op je account bijgeschreven en vastgelegd in Firestore. Klaar voor iDEAL / Bancontact / Creditcard via Stripe of Mollie.'
                : 'Credits are atomically added to your account and recorded in Firestore. Ready for iDEAL / Bancontact / Card checkout via Stripe or Mollie.'}
            </p>
          </div>
        </div>
      </div>

      {/* Transaction History Log */}
      <div className="transactions-history-card">
        <div className="section-title-line" style={{ marginBottom: '14px' }}>
          <h4>
            <span className="section-icon">
              <History size={15} />
            </span>
            <span>{isNl ? 'Transactiehistorie' : 'Transaction History'}</span>
            <span className="subtle-count">{transactions.length}</span>
          </h4>
        </div>

        {transactions.length === 0 ? (
          <p className="no-metadata" style={{ margin: 0 }}>
            {isNl ? 'Nog geen credit-transacties gevonden.' : 'No credit transactions found yet.'}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="metadata-table">
              <thead>
                <tr>
                  <th>{isNl ? 'Datum' : 'Date'}</th>
                  <th>{isNl ? 'Omschrijving' : 'Description'}</th>
                  <th>{isNl ? 'Mutatie' : 'Change'}</th>
                  <th>{isNl ? 'Saldo erna' : 'Balance after'}</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => {
                  const isPositive = tx.creditsDelta > 0
                  return (
                    <tr key={tx.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatTxDate(tx.createdAt, isNl)}</td>
                      <td style={{ color: 'var(--text)', fontWeight: 600 }}>
                        {isNl ? tx.descriptionNl : tx.descriptionEn}
                      </td>
                      <td>
                        <span
                          className={isPositive ? 'inline-clean-hint' : 'inline-strip-hint'}
                          style={{ marginLeft: 0 }}
                        >
                          {isPositive ? <ArrowDownLeft size={10} /> : <ArrowUpRight size={10} />}
                          {isPositive ? `+${tx.creditsDelta}` : tx.creditsDelta} credits
                        </span>
                      </td>
                      <td>
                        <code>{tx.balanceAfter} credits</code>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </motion.section>
  )
}
