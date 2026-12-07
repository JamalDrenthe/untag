import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  Coins,
  CreditCard,
  HardDrive,
  History,
  Lock,
  ShieldCheck,
  User as UserIcon,
  Zap,
} from 'lucide-react'
import type { User } from 'firebase/auth'
import {
  CREDIT_PACKAGES,
  DEFAULT_STORAGE_QUOTA_BYTES,
  STORAGE_1TB_BYTES,
  STORAGE_PACKAGES,
  detectCardBrand,
  purchaseCreditPackage,
  purchaseStoragePackage,
  savePaymentCard,
  validateCardInput,
  verifyPaymentCardAndGrantBonus,
  type AccountStorageStats,
  type CardValidationError,
  type CreditPackage,
  type CreditTransaction,
  type SavedPaymentCard,
  type StoragePackage,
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
  storageStats?: AccountStorageStats
  paymentCard: SavedPaymentCard | null
  cardVerificationBonusGranted: boolean
  transactions: CreditTransaction[]
  language: Language
  onCardVerified: (
    card: SavedPaymentCard,
    newBalance: number,
    tx?: CreditTransaction,
  ) => void
  onPurchaseSuccess: (newBalance: number, tx: CreditTransaction) => void
  onStorageUpgraded?: (newQuotaBytes: number, tx: CreditTransaction) => void
  onToast: (msg: string) => void
}

function formatStorageCapacity(bytes: number): string {
  if (bytes >= STORAGE_1TB_BYTES) {
    const tb = bytes / STORAGE_1TB_BYTES
    return `${Number.isInteger(tb) ? tb : tb.toFixed(2)} TB`
  }
  if (bytes >= 1024 * 1024 * 1024) {
    const gb = bytes / (1024 * 1024 * 1024)
    return `${Number.isInteger(gb) ? gb : gb.toFixed(2)} GB`
  }
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / (1024 * 1024))} MB`
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }
  return `${Math.max(0, bytes)} B`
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

function formatCardNumberDisplay(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 19)
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ')
}

function formatExpiryInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4)
  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`
  }
  return digits
}

function cardErrorMessage(code: CardValidationError, isNl: boolean): string {
  switch (code) {
    case 'INVALID_NAME':
      return isNl
        ? 'Vul de volledige naam op de creditcard in.'
        : 'Please enter the full cardholder name.'
    case 'INVALID_CARD_NUMBER':
      return isNl
        ? 'Ongeldig creditcardnummer. Controleer de cijfers en probeer opnieuw.'
        : 'Invalid credit card number. Please check the digits and try again.'
    case 'INVALID_EXPIRY':
      return isNl
        ? 'Gebruik een geldige vervaldatum in het formaat MM/JJ.'
        : 'Please enter a valid expiry date in MM/YY format.'
    case 'EXPIRED_CARD':
      return isNl
        ? 'Deze creditcard is verlopen. Gebruik een geldige kaart.'
        : 'This credit card has expired. Please use a valid card.'
    case 'INVALID_CVC':
      return isNl
        ? 'Vul een geldige CVC/CVV-beveiligingscode in (3 of 4 cijfers).'
        : 'Please enter a valid 3 or 4 digit CVC/CVV security code.'
  }
}

export function CreditsShopView({
  user,
  credits,
  totalUntagged,
  storageStats,
  paymentCard,
  cardVerificationBonusGranted,
  transactions,
  language,
  onCardVerified,
  onPurchaseSuccess,
  onStorageUpgraded,
  onToast,
}: CreditsShopViewProps) {
  const [buyingId, setBuyingId] = useState<string | null>(null)
  const [cardholderName, setCardholderName] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [expiry, setExpiry] = useState('')
  const [cvc, setCvc] = useState('')
  const [cardStage, setCardStage] = useState<'idle' | 'saving' | 'verifying'>('idle')
  const [cardError, setCardError] = useState('')
  const [editingCard, setEditingCard] = useState(false)

  const cardSectionRef = useRef<HTMLDivElement>(null)
  const cardNumberInputRef = useRef<HTMLInputElement>(null)
  const isNl = language === 'nl'
  const quotaBytes = storageStats?.storageQuotaBytes || DEFAULT_STORAGE_QUOTA_BYTES
  const usedBytes = storageStats?.storageUsedBytes || 0

  const isCardVerified = paymentCard?.status === 'verified'
  const detectedBrand = cardNumber.replace(/\D/g, '').length >= 1 ? detectCardBrand(cardNumber) : null

  const handleSaveAndVerifyCard = async (e: React.FormEvent) => {
    e.preventDefault()
    setCardError('')

    const validation = validateCardInput({
      cardholderName,
      cardNumber,
      expiry,
      cvc,
    })

    if (!validation.valid) {
      setCardError(cardErrorMessage(validation.errorCode, isNl))
      return
    }

    // Clear raw card number & CVC from memory immediately after validation
    const safeCardMeta = validation.card
    setCardNumber('')
    setCvc('')

    try {
      setCardStage('saving')
      await savePaymentCard(user, safeCardMeta)

      setCardStage('verifying')
      await new Promise((resolve) => window.setTimeout(resolve, 650))

      const result = await verifyPaymentCardAndGrantBonus(user)
      onCardVerified(result.paymentCard, result.newCredits, result.transaction)
      setEditingCard(false)
      setCardholderName('')
      setExpiry('')

      if (result.bonusGranted) {
        onToast(
          isNl
            ? 'Creditcard opgeslagen & geverifieerd! +5 credits bijgeschreven.'
            : 'Credit card saved & verified! +5 credits added.',
        )
      } else {
        onToast(
          isNl
            ? 'Creditcardgegevens bijgewerkt & geverifieerd.'
            : 'Credit card details updated & verified.',
        )
      }
    } catch {
      setCardError(
        isNl
          ? 'Kon creditcardgegevens niet opslaan en verifiëren. Probeer het opnieuw.'
          : 'Could not save and verify credit card details. Please try again.',
      )
    } finally {
      setCardStage('idle')
    }
  }

  const handleBuyPackage = async (pkg: CreditPackage) => {
    if (!isCardVerified) {
      setCardError(
        isNl
          ? 'Vul eerst je creditcardgegevens in en wacht op verificatie om extra pakketten te kopen.'
          : 'Enter and verify your credit card details first before purchasing additional packages.',
      )
      setEditingCard(true)
      cardSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      window.setTimeout(() => cardNumberInputRef.current?.focus(), 300)
      return
    }

    setBuyingId(pkg.id)
    try {
      const { newCredits, transaction } = await purchaseCreditPackage(user, pkg)
      onPurchaseSuccess(newCredits, transaction)
      onToast(
        isNl
          ? `+${pkg.credits} credits bijgeschreven op je account!`
          : `+${pkg.credits} credits added to your account!`,
      )
    } catch (err) {
      if (err instanceof Error && err.message === 'CARD_NOT_VERIFIED') {
        setEditingCard(true)
        onToast(
          isNl
            ? 'Verifieer eerst je creditcardgegevens.'
            : 'Please verify your credit card details first.',
        )
      } else {
        onToast(
          isNl
            ? 'Kon credits niet bijschrijven. Probeer het opnieuw.'
            : 'Failed to add credits. Please try again.',
        )
      }
    } finally {
      setBuyingId(null)
    }
  }

  const handleBuyStoragePackage = async (pkg: StoragePackage) => {
    if (!isCardVerified) {
      setCardError(
        isNl
          ? 'Vul eerst je creditcardgegevens in en wacht op verificatie om opslag uit te breiden.'
          : 'Enter and verify your credit card details first before upgrading storage.',
      )
      setEditingCard(true)
      cardSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      window.setTimeout(() => cardNumberInputRef.current?.focus(), 300)
      return
    }

    setBuyingId(pkg.id)
    try {
      const { newQuotaBytes, transaction } = await purchaseStoragePackage(user, pkg)
      onStorageUpgraded?.(newQuotaBytes, transaction)
      onToast(
        isNl
          ? `${pkg.labelNl} direct toegevoegd! Nieuw totaal: ${formatStorageCapacity(newQuotaBytes)}.`
          : `${pkg.labelEn} added! New total quota: ${formatStorageCapacity(newQuotaBytes)}.`,
      )
    } catch (err) {
      if (err instanceof Error && err.message === 'CARD_NOT_VERIFIED') {
        setEditingCard(true)
        onToast(
          isNl
            ? 'Verifieer eerst je creditcardgegevens.'
            : 'Please verify your credit card details first.',
        )
      } else {
        onToast(
          isNl
            ? 'Kon opslaguitbreiding niet verwerken. Probeer het opnieuw.'
            : 'Failed to upgrade storage. Please try again.',
        )
      }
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
            {isNl ? 'BUNDELS, OPSLAG & BETAALMETHODE' : 'BUNDLES, STORAGE & PAYMENT'}
          </div>
          <h2>{isNl ? 'Bundels & Accountopslag' : 'Bundles & Account Storage'}</h2>
          <p className="dashboard-page-subtitle">
            {isNl
              ? 'Bundels voor Audio (Music), Beeld en Zip. Elk account beschikt standaard over 500 MB opslag en is direct uit te breiden met +1 GB of +1 TB. Na opslag en verificatie van je creditcard ontvang je direct 5 gratis credits.'
              : 'Bundles designed for Audio (Music), Beeld, and Zip. Every account starts with 500 MB storage and expands anytime by +1 GB or +1 TB. Save and verify your credit card to receive 5 bonus credits right away.'}
          </p>
        </div>

        <motion.div
          key={`${credits}-${quotaBytes}`}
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
              {isNl ? 'Accountgeheugen' : 'Account Storage'}
            </span>
            <div className="balance-card-value">
              <HardDrive size={18} className="text-mint" />
              <strong>{formatStorageCapacity(quotaBytes)}</strong>
              <span>({formatStorageCapacity(usedBytes)} {isNl ? 'bezet' : 'used'})</span>
            </div>
          </div>
          <div className="balance-card-divider" />
          <div className="balance-card-item">
            <span className="balance-card-label">
              {isNl ? 'Totaal Opgeschoond' : 'Total Cleaned'}
            </span>
            <div className="balance-card-value">
              <strong>{totalUntagged}</strong>
              <span>{isNl ? 'bestanden' : 'files'}</span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Credit Card Entry & Verification Panel */}
      <div ref={cardSectionRef} className="card-verification-panel">
        <div className="card-verification-header">
          <div className="card-verification-title-group">
            <div className="card-verification-icon">
              <CreditCard size={19} />
            </div>
            <div>
              <div className="section-eyebrow" style={{ marginBottom: '2px' }}>
                {isNl ? 'STAP 1 • CREDITCARD GEGEVENS' : 'STEP 1 • CREDIT CARD DETAILS'}
              </div>
              <h3>
                {isCardVerified && !editingCard
                  ? isNl
                    ? 'Creditcard opgeslagen & geverifieerd'
                    : 'Credit card saved & verified'
                  : isNl
                    ? 'Vul je creditcardgegevens in (+5 credits na verificatie)'
                    : 'Enter your credit card details (+5 credits after verification)'}
              </h3>
            </div>
          </div>

          {isCardVerified ? (
            <span className="card-status-badge is-verified">
              <ShieldCheck size={14} />
              <span>{isNl ? 'Geverifieerd' : 'Verified'}</span>
            </span>
          ) : cardStage !== 'idle' ? (
            <span className="card-status-badge is-pending">
              <Clock size={14} />
              <span>
                {cardStage === 'saving'
                  ? isNl
                    ? 'Opslaan...'
                    : 'Saving...'
                  : isNl
                    ? 'Verifiëren...'
                    : 'Verifying...'}
              </span>
            </span>
          ) : (
            <span className="card-status-badge is-reward">
              <Coins size={14} />
              <span>{isNl ? '+5 credits na verificatie' : '+5 credits on verification'}</span>
            </span>
          )}
        </div>

        {isCardVerified && paymentCard && !editingCard ? (
          <div className="verified-card-summary">
            <div className="verified-card-details">
              <div className="verified-card-chip">
                <CreditCard size={16} className="text-mint" />
                <strong>{paymentCard.brand}</strong>
                <code>•••• •••• •••• {paymentCard.last4}</code>
              </div>
              <div className="verified-card-meta">
                <span>{paymentCard.cardholderName}</span>
                <span>·</span>
                <span>
                  {isNl ? 'Vervalt' : 'Exp'}{' '}
                  {String(paymentCard.expMonth).padStart(2, '0')}/{String(paymentCard.expYear).slice(-2)}
                </span>
                {cardVerificationBonusGranted && (
                  <>
                    <span>·</span>
                    <span className="text-mint" style={{ fontWeight: 700 }}>
                      {isNl ? '+5 verificatie-credits toegekend' : '+5 verification credits granted'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              className="soft-button"
              onClick={() => {
                setCardError('')
                setEditingCard(true)
              }}
            >
              <span>{isNl ? 'Kaart wijzigen' : 'Update card'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSaveAndVerifyCard(e)} className="card-verification-form">
            <p className="card-verification-desc">
              {cardVerificationBonusGranted
                ? isNl
                  ? 'Werk hieronder je opgeslagen creditcard bij. Alleen het kaarttype, de laatste 4 cijfers en vervaldatum worden veilig opgeslagen.'
                  : 'Update your saved credit card below. Only the card brand, last 4 digits, and expiry date are stored securely.'
                : isNl
                  ? 'Om meer credits te ontvangen vul je hieronder je creditcardgegevens in. Zodra je gegevens zijn opgeslagen en door ons geverifieerd, worden er automatisch 5 credits aan je account toegevoegd.'
                  : 'To get more credits, enter your credit card details below. As soon as your details are saved and verified by us, 5 credits are automatically added to your account.'}
            </p>

            <div className="card-form-grid">
              <label className="form-field card-field-wide">
                <span>{isNl ? 'Naam op kaart' : 'Cardholder name'}</span>
                <div className="auth-input-wrap">
                  <UserIcon size={15} className="auth-input-icon" />
                  <input
                    type="text"
                    required
                    autoComplete="cc-name"
                    placeholder={isNl ? 'Bijv. Jamal Drenthe' : 'E.g. Jamal Drenthe'}
                    value={cardholderName}
                    onChange={(e) => setCardholderName(e.target.value)}
                    disabled={cardStage !== 'idle'}
                  />
                </div>
              </label>

              <label className="form-field card-field-wide">
                <div className="auth-field-label-row">
                  <span>{isNl ? 'Creditcardnummer' : 'Card number'}</span>
                  {detectedBrand && (
                    <span className="card-brand-pill">{detectedBrand}</span>
                  )}
                </div>
                <div className="auth-input-wrap">
                  <CreditCard size={15} className="auth-input-icon" />
                  <input
                    ref={cardNumberInputRef}
                    type="text"
                    inputMode="numeric"
                    required
                    autoComplete="cc-number"
                    placeholder="4242 4242 4242 4242"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberDisplay(e.target.value))}
                    disabled={cardStage !== 'idle'}
                  />
                </div>
              </label>

              <label className="form-field">
                <span>{isNl ? 'Vervaldatum (MM/JJ)' : 'Expiry date (MM/YY)'}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  autoComplete="cc-exp"
                  placeholder="12/28"
                  maxLength={5}
                  value={expiry}
                  onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                  disabled={cardStage !== 'idle'}
                />
              </label>

              <label className="form-field">
                <span>CVC / CVV</span>
                <div className="auth-input-wrap">
                  <Lock size={14} className="auth-input-icon" />
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    autoComplete="cc-csc"
                    placeholder="123"
                    maxLength={4}
                    value={cvc}
                    onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    disabled={cardStage !== 'idle'}
                  />
                </div>
              </label>
            </div>

            <AnimatePresence>
              {cardError && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="error-note auth-inline-alert"
                  role="alert"
                >
                  {cardError}
                </motion.div>
              )}
            </AnimatePresence>

            <div className="card-form-actions">
              <span className="card-security-note">
                <Lock size={12} />
                {isNl
                  ? 'CVC wordt nooit opgeslagen; alleen gemaskeerde kaartgegevens worden bewaard.'
                  : 'CVC is never stored; only masked card metadata is retained.'}
              </span>

              <div className="card-form-buttons">
                {isCardVerified && editingCard && (
                  <button
                    type="button"
                    className="soft-button"
                    onClick={() => {
                      setEditingCard(false)
                      setCardError('')
                      setCardNumber('')
                      setCvc('')
                    }}
                    disabled={cardStage !== 'idle'}
                  >
                    {isNl ? 'Annuleren' : 'Cancel'}
                  </button>
                )}

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  className="primary-button"
                  disabled={cardStage !== 'idle'}
                >
                  {cardStage !== 'idle' ? (
                    <>
                      <span className="spinner" />
                      <span>
                        {cardStage === 'saving'
                          ? isNl
                            ? 'Gegevens opslaan...'
                            : 'Saving details...'
                          : isNl
                            ? 'Verifiëren...'
                            : 'Verifying...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={16} />
                      <span>
                        {cardVerificationBonusGranted
                          ? isNl
                            ? 'Creditcard opslaan & verifiëren'
                            : 'Save & verify credit card'
                          : isNl
                            ? 'Opslaan, verifiëren & +5 credits ontvangen'
                            : 'Save, verify & receive +5 credits'}
                      </span>
                    </>
                  )}
                </motion.button>
              </div>
            </div>
          </form>
        )}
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
                    {pkg.perCreditEur} {isNl ? 'per music credit · Audio, Beeld & Zip' : 'per music credit · Audio, Beeld & Zip'}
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
                    {!isCardVerified
                      ? isNl
                        ? `Verifieer kaart voor ${pkg.credits} Credits`
                        : `Verify card for ${pkg.credits} Credits`
                      : isNl
                        ? `Koop ${pkg.credits} Credits`
                        : `Buy ${pkg.credits} Credits`}
                  </span>
                </motion.button>
              </TiltSurface>
            </StaggerItem>
          )
        })}
      </StaggerGroup>

      {/* Account Storage Expansion (+1 GB / +1 TB on top of 500 MB Base) */}
      <div className="storage-upgrade-section">
        <div className="section-title-line" style={{ marginBottom: '14px' }}>
          <div>
            <div className="section-eyebrow">
              {isNl ? 'ACCOUNTOPSLAG UITBREIDEN' : 'EXPAND ACCOUNT STORAGE'}
            </div>
            <h3 style={{ margin: '4px 0 0', fontSize: '18px', fontWeight: 800 }}>
              {isNl
                ? 'Standaard 500 MB inbegrepen, direct uitbreidbaar met +1 GB of +1 TB'
                : '500 MB standard included, expandable anytime with +1 GB or +1 TB'}
            </h3>
          </div>
          <span className="package-credits-badge">
            <HardDrive size={14} />
            <span>
              {isNl ? 'Huidig geheugen:' : 'Current quota:'} {formatStorageCapacity(quotaBytes)}
            </span>
          </span>
        </div>

        <StaggerGroup inView={false} className="storage-packages-grid">
          {STORAGE_PACKAGES.map((pkg) => {
            const isBuying = buyingId === pkg.id
            const features = isNl ? pkg.featuresNl : pkg.featuresEn

            return (
              <StaggerItem key={pkg.id}>
                <TiltSurface
                  maxTilt={3.5}
                  className={`credit-package-card h-full ${pkg.popular ? 'is-popular' : ''}`}
                >
                  {pkg.popular && (
                    <div className="popular-package-ribbon">
                      <Zap size={12} />
                      <span>{isNl ? 'BESTE WAARDE' : 'BEST VALUE'}</span>
                    </div>
                  )}

                  <div className="package-header">
                    <span className="package-name">{isNl ? pkg.labelNl : pkg.labelEn}</span>
                    <div className="package-credits-badge">
                      <HardDrive size={14} />
                      <span>{pkg.id === 'storage_1gb' ? '+1 GB' : '+1 TB'}</span>
                    </div>
                  </div>

                  <p className="package-tagline">{isNl ? pkg.taglineNl : pkg.taglineEn}</p>

                  <div className="package-price-block">
                    <div className="package-price">
                      € {pkg.priceEur.toFixed(2).replace('.', isNl ? ',' : '.')}
                    </div>
                    <span className="package-per-credit">
                      {isNl ? 'Eenmalige opslaguitbreiding' : 'One-time storage upgrade'}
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
                    onClick={() => void handleBuyStoragePackage(pkg)}
                    disabled={isBuying || buyingId !== null}
                  >
                    {isBuying ? <span className="spinner" /> : <HardDrive size={16} />}
                    <span>
                      {!isCardVerified
                        ? isNl
                          ? `Verifieer kaart voor ${pkg.id === 'storage_1gb' ? '+1 GB' : '+1 TB'}`
                          : `Verify card for ${pkg.id === 'storage_1gb' ? '+1 GB' : '+1 TB'}`
                        : isNl
                          ? `Breid uit met ${pkg.id === 'storage_1gb' ? '+1 GB' : '+1 TB'}`
                          : `Add ${pkg.id === 'storage_1gb' ? '+1 GB' : '+1 TB'}`}
                    </span>
                  </motion.button>
                </TiltSurface>
              </StaggerItem>
            )
          })}
        </StaggerGroup>
      </div>

      {/* Modular Payment Info Note */}
      <div className="payment-modular-banner">
        <div className="payment-modular-inner">
          <ShieldCheck size={18} className="text-mint shrink-0" />
          <div>
            <strong>
              {isNl
                ? 'Geverifieerde Creditcard & Veilige Transactielog'
                : 'Verified Credit Card & Secure Transaction Log'}
            </strong>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--muted)' }}>
              {isNl
                ? 'Volledige kaartnummers en CVC codes worden nooit opgeslagen. Na opslag en verificatie van je creditcard worden automatisch 5 credits toegevoegd en kun je bundels of +1 GB / +1 TB opslag aanschaffen.'
                : 'Full card numbers and CVC codes are never stored. Once your credit card is saved and verified, 5 credits are added automatically and you can purchase bundles or +1 GB / +1 TB storage expansions.'}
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
                  const isStorageTx = Boolean(tx.storageDeltaBytes && tx.creditsDelta === 0)
                  const isPositive = tx.creditsDelta > 0 || isStorageTx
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
                          {isStorageTx
                            ? `+${formatStorageCapacity(tx.storageDeltaBytes || 0)}`
                            : `${isPositive ? `+${tx.creditsDelta}` : tx.creditsDelta} credits`}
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
