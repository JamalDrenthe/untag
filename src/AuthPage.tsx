import React, { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  AudioLines,
  Check,
  Coins,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react'
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth'
import { auth, firebaseConfigured, googleProvider } from './lib/firebase'
import type { Language } from './translations'
import type { LandingCategory } from './PortalHomePage'
import { HamburgerDrawer, HamburgerTrigger } from './components/HamburgerMenu'
import {
  CollapsePanel,
  StaggerGroup,
  StaggerItem,
  snappySpring,
  studioSpring,
} from './components/MotionPrimitives'

interface AuthPageProps {
  mode: 'login' | 'register'
  language: Language
  theme: 'dark' | 'light'
  onSwitchLanguage: (lang: Language) => void
  onSwitchTheme: (theme: 'dark' | 'light') => void
  onSwitchMode: (mode: 'login' | 'register') => void
  onBackToLanding: () => void
  onSelectCategory?: (category: LandingCategory) => void
  onSuccess: () => void
  onLocalAuth?: (email: string, displayName?: string) => void
}

function formatFirebaseAuthError(error: unknown, isNl: boolean): string {
  const code = (error as { code?: string })?.code || ''
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return isNl
      ? 'Ongeldig e-mailadres of wachtwoord. Controleer je gegevens of maak een nieuw account aan.'
      : 'Invalid email address or password. Check your credentials or create a new account.'
  }
  if (code.includes('email-already-in-use')) {
    return isNl
      ? 'Dit e-mailadres is al geregistreerd. Log in of vraag een nieuw wachtwoord aan.'
      : 'This email address is already registered. Sign in or reset your password.'
  }
  if (code.includes('weak-password')) {
    return isNl
      ? 'Kies een sterker wachtwoord van minimaal 6 tekens.'
      : 'Please choose a stronger password of at least 6 characters.'
  }
  if (code.includes('invalid-email')) {
    return isNl ? 'Voer een geldig e-mailadres in.' : 'Please enter a valid email address.'
  }
  if (code.includes('popup-closed-by-user')) {
    return isNl
      ? 'Het Google inlogvenster is gesloten voordat het inloggen was voltooid.'
      : 'Google sign-in popup was closed before completion.'
  }
  if (code.includes('operation-not-allowed')) {
    return isNl
      ? 'Deze inlogmethode staat nog uit in Firebase Authentication. Gebruik inloggen met Google hierboven.'
      : 'This sign-in provider is disabled in Firebase Authentication. Use Continue with Google above.'
  }
  if (code.includes('too-many-requests')) {
    return isNl
      ? 'Te veel pogingen achter elkaar. Wacht even en probeer het daarna opnieuw.'
      : 'Too many attempts in a row. Please wait a moment and try again.'
  }
  return isNl
    ? 'Authenticatie is niet gelukt. Controleer je verbinding en probeer het opnieuw.'
    : 'Authentication failed. Check your connection and try again.'
}

export function AuthPage({
  mode,
  language,
  theme,
  onSwitchLanguage,
  onSwitchTheme,
  onSwitchMode,
  onBackToLanding,
  onSelectCategory,
  onSuccess,
  onLocalAuth,
}: AuthPageProps) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resetSent, setResetSent] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  const isNl = language === 'nl'
  const isRegister = mode === 'register'
  const logo = theme === 'dark' ? '/jdlogo-dark-transparent.png' : '/jdlogo-mark-light.png'

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError(
        isNl
          ? 'Vul je e-mailadres en wachtwoord in.'
          : 'Please enter your email address and password.',
      )
      return
    }
    if (!auth || !firebaseConfigured) {
      if (onLocalAuth) {
        onLocalAuth(email.trim(), name.trim() || undefined)
        onSuccess()
        return
      }
      setError(
        isNl
          ? 'Firebase authenticatie wordt momenteel geconfigureerd.'
          : 'Firebase authentication is currently being configured.',
      )
      return
    }

    setBusy(true)
    setError('')
    setResetSent(false)

    try {
      if (isRegister) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() }).catch(() => undefined)
        }
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password)
      }
      onSuccess()
    } catch (err) {
      setError(formatFirebaseAuthError(err, isNl))
    } finally {
      setBusy(false)
    }
  }

  const handleGoogleSignIn = async () => {
    if (!auth || !firebaseConfigured) {
      if (onLocalAuth) {
        onLocalAuth('studio@local.dev', 'Studio Producer')
        onSuccess()
        return
      }
      setError(
        isNl
          ? 'Firebase authenticatie wordt momenteel geconfigureerd.'
          : 'Firebase authentication is currently being configured.',
      )
      return
    }
    setBusy(true)
    setError('')
    setResetSent(false)
    try {
      await signInWithPopup(auth, googleProvider)
      onSuccess()
    } catch (err) {
      setError(formatFirebaseAuthError(err, isNl))
    } finally {
      setBusy(false)
    }
  }

  const handlePasswordReset = async () => {
    if (!auth || !firebaseConfigured) return
    if (!email.trim()) {
      setError(
        isNl
          ? 'Vul eerst je e-mailadres hierboven in om een wachtwoord-reset link te ontvangen.'
          : 'Enter your email address above first to receive a password reset link.',
      )
      return
    }
    setBusy(true)
    setError('')
    try {
      await sendPasswordResetEmail(auth, email.trim())
      setResetSent(true)
    } catch (err) {
      setError(formatFirebaseAuthError(err, isNl))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      {/* Sticky Minimalist Header with Always-On Hamburger Menu */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault()
              onBackToLanding()
            }}
            className="brand whitespace-nowrap shrink-0"
            aria-label="untag home"
          >
            <img src={logo} className="brand-mark" alt="Jamal Drenthe Logo" />
            <span className="brand-word">
              untag<span className="brand-period">.</span>
            </span>
          </a>

          <div className="landing-nav-actions">
            <HamburgerTrigger
              isOpen={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              language={language}
            />
          </div>
        </div>
      </header>

      <HamburgerDrawer
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        context="auth"
        authMode={mode}
        language={language}
        theme={theme}
        onSwitchLanguage={onSwitchLanguage}
        onSwitchTheme={onSwitchTheme}
        onGoLanding={onBackToLanding}
        onSelectLandingCategory={onSelectCategory}
        onGoLogin={() => onSwitchMode('login')}
        onGoRegister={() => onSwitchMode('register')}
      />

      {/* Mobile-First Split Auth Layout (Form First on Mobile/Tablet, Pitch Left on Desktop) */}
      <div className="auth-page-grid">
        {/* Form Card */}
        <motion.div
          className="auth-card-wrap"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={studioSpring}
        >
          <section className="auth-page-card" aria-labelledby="auth-page-heading">
            {/* Shared Layout Mode Switcher */}
            <div className="auth-mode-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={!isRegister}
                className={`auth-mode-tab ${!isRegister ? 'active' : ''}`}
                onClick={() => {
                  onSwitchMode('login')
                  setError('')
                  setResetSent(false)
                }}
              >
                {!isRegister && (
                  <motion.span
                    layoutId="authModePill"
                    className="auth-mode-pill"
                    transition={snappySpring}
                  />
                )}
                <span className="auth-mode-tab-inner">
                  <LogIn size={14} />
                  <span>{isNl ? 'Inloggen' : 'Sign in'}</span>
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={isRegister}
                className={`auth-mode-tab ${isRegister ? 'active' : ''}`}
                onClick={() => {
                  onSwitchMode('register')
                  setError('')
                  setResetSent(false)
                }}
              >
                {isRegister && (
                  <motion.span
                    layoutId="authModePill"
                    className="auth-mode-pill"
                    transition={snappySpring}
                  />
                )}
                <span className="auth-mode-tab-inner">
                  <UserPlus size={14} />
                  <span>{isNl ? 'Registreren' : 'Register'}</span>
                </span>
              </button>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="auth-card-header"
              >
                <span className="section-eyebrow">
                  {isRegister
                    ? isNl
                      ? 'NIEUW STUDIO ACCOUNT'
                      : 'NEW STUDIO ACCOUNT'
                    : isNl
                      ? 'BEVEILIGD DASHBOARD'
                      : 'SECURE DASHBOARD'}
                </span>
                <h2 id="auth-page-heading">
                  {isRegister
                    ? isNl
                      ? 'Account aanmaken'
                      : 'Create your account'
                    : isNl
                      ? 'Log in op je account'
                      : 'Sign in to your account'}
                </h2>
                <p>
                  {isRegister
                    ? isNl
                      ? 'Maak een account aan om je eerste tracks op te schonen en op te slaan.'
                      : 'Create an account to clean and archive your first tracks.'
                    : isNl
                      ? 'Toegang tot de Studio, jouw Untagged bibliotheek en credits.'
                      : 'Access the Studio, your Untagged library, and credits.'}
                </p>
              </motion.div>
            </AnimatePresence>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              className="google-button auth-google-btn"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
            >
              <span className="google-g">G</span>
              <span>
                {isRegister
                  ? isNl
                    ? 'Registreren met Google'
                    : 'Sign up with Google'
                  : isNl
                    ? 'Doorgaan met Google'
                    : 'Continue with Google'}
              </span>
            </motion.button>

            <div className="auth-divider">
              <span>{isNl ? 'of met e-mailadres' : 'or with email address'}</span>
            </div>

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="auth-form">
              <CollapsePanel isOpen={isRegister}>
                <label className="form-field" style={{ paddingBottom: '12px' }}>
                  <span>
                    {isNl
                      ? 'Artiest- of Producernaam (optioneel)'
                      : 'Artist or Producer name (optional)'}
                  </span>
                  <div className="auth-input-wrap">
                    <User size={15} className="auth-input-icon" />
                    <input
                      type="text"
                      autoComplete="name"
                      placeholder={isNl ? 'Bijv. Jamal Drenthe' : 'E.g. Jamal Drenthe'}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                </label>
              </CollapsePanel>

              <label className="form-field">
                <span>{isNl ? 'E-mailadres' : 'Email address'}</span>
                <div className="auth-input-wrap">
                  <Mail size={15} className="auth-input-icon" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="producer@studio.nl"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </label>

              <label className="form-field">
                <div className="auth-field-label-row">
                  <span>{isNl ? 'Wachtwoord' : 'Password'}</span>
                  {!isRegister && (
                    <button
                      type="button"
                      className="auth-forgot-btn"
                      onClick={() => void handlePasswordReset()}
                      disabled={busy}
                    >
                      <KeyRound size={11} />
                      <span>{isNl ? 'Wachtwoord vergeten?' : 'Forgot password?'}</span>
                    </button>
                  )}
                </div>
                <div className="auth-input-wrap">
                  <Lock size={15} className="auth-input-icon" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    placeholder={
                      isRegister ? (isNl ? 'Minimaal 6 tekens' : 'At least 6 characters') : '••••••••'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </label>

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="error-note auth-inline-alert"
                  >
                    {error}
                  </motion.div>
                )}
                {resetSent && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="local-note auth-inline-alert"
                  >
                    <Check size={14} />
                    <span>
                      {isNl
                        ? `Herstellink verstuurd naar ${email}. Controleer je inbox.`
                        : `Password reset email sent to ${email}. Check your inbox.`}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                type="submit"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                className="primary-button auth-submit-btn"
                disabled={busy}
              >
                {busy ? (
                  <span className="spinner" />
                ) : isRegister ? (
                  <UserPlus size={16} />
                ) : (
                  <LogIn size={16} />
                )}
                <span>
                  {isRegister
                    ? isNl
                      ? 'Account aanmaken'
                      : 'Create account'
                    : isNl
                      ? 'Inloggen op Dashboard'
                      : 'Sign in to Dashboard'}
                </span>
                <ArrowRight size={15} />
              </motion.button>
            </form>

            <div className="auth-card-footer">
              {isRegister ? (
                <p>
                  {isNl ? 'Heb je al een untag account?' : 'Already have an untag account?'}{' '}
                  <button type="button" onClick={() => onSwitchMode('login')}>
                    {isNl ? 'Direct inloggen' : 'Sign in here'}
                  </button>
                </p>
              ) : (
                <p>
                  {isNl ? 'Nog geen account?' : 'Don’t have an account yet?'}{' '}
                  <button type="button" onClick={() => onSwitchMode('register')}>
                    {isNl ? 'Registreer gratis' : 'Register for free'}
                  </button>
                </p>
              )}
            </div>
          </section>
        </motion.div>

        {/* Pitch & Benefits Column */}
        <StaggerGroup inView={false} className="auth-page-pitch">
          <StaggerItem>
            <h1 className="auth-pitch-title">
              {isRegister
                ? isNl
                  ? 'Maak jouw persoonlijke untag Studio account.'
                  : 'Create your personal untag Studio account.'
                : isNl
                  ? 'Welkom terug in jouw untag Studio.'
                  : 'Welcome back to your untag Studio.'}
            </h1>
          </StaggerItem>

          <StaggerItem>
            <p className="auth-pitch-subtitle">
              {isNl
                ? 'Verwijder verborgen AI en tracking metadata uit Music, Beeld en Zip zonder hercodering. Al jouw opgeschoonde bestanden, auditrapporten en metadata blijven veilig bewaard in jouw eigen Untagged bibliotheek.'
                : 'Strip hidden AI and tracking metadata from Music, Beeld, and Zip with zero re-encoding. All your cleaned files, audit reports, and metadata stay safely stored in your personal Untagged library.'}
            </p>
          </StaggerItem>

          <div className="auth-benefit-list">
            <StaggerItem>
              <div className="auth-benefit-item">
                <div className="auth-benefit-icon">
                  <Coins size={18} />
                </div>
                <div>
                  <h3>
                    {isNl
                      ? 'Direct aan de slag in de Studio'
                      : 'Start Cleaning Immediately'}
                  </h3>
                  <p>
                    {isNl
                      ? 'Schoon MP3 en WAV masters, afbeeldingen, PDF, MP4 en ZIP archieven op zonder kwaliteitsverlies.'
                      : 'Clean MP3 and WAV masters, images, PDFs, MP4 videos, and ZIP archives with zero quality loss.'}
                  </p>
                </div>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="auth-benefit-item">
                <div className="auth-benefit-icon">
                  <AudioLines size={18} />
                </div>
                <div>
                  <h3>
                    {isNl
                      ? '500 MB Cloud Opslag (uitbreidbaar met +1 GB of +1 TB)'
                      : '500 MB Cloud Storage (expandable by +1 GB or +1 TB)'}
                  </h3>
                  <p>
                    {isNl
                      ? 'Bekijk, inspecteer en download al je bewerkte Music, Beeld en Zip bestanden inclusief voor en na rapporten.'
                      : 'Preview, inspect, and download all your edited Music, Beeld, and Zip assets including before and after reports.'}
                  </p>
                </div>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="auth-benefit-item">
                <div className="auth-benefit-icon">
                  <ShieldCheck size={18} />
                </div>
                <div>
                  <h3>
                    {isNl
                      ? 'Vaste Producer & Copyright Defaults'
                      : 'Persistent Producer & Copyright Defaults'}
                  </h3>
                  <p>
                    {isNl
                      ? 'Sla jouw artiestennaam, composer, publisher, ISRC en WOAR/WOAS eenmalig op voor al je toekomstige releases.'
                      : 'Save your artist name, composer, publisher, ISRC, and WOAR/WOAS once for all future releases.'}
                  </p>
                </div>
              </div>
            </StaggerItem>
          </div>
        </StaggerGroup>
      </div>
    </div>
  )
}
