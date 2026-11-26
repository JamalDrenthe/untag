import React, { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  Coins,
  Globe2,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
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

interface AuthPageProps {
  mode: 'login' | 'register'
  language: Language
  theme: 'dark' | 'light'
  onSwitchLanguage: (lang: Language) => void
  onSwitchTheme: (theme: 'dark' | 'light') => void
  onSwitchMode: (mode: 'login' | 'register') => void
  onBackToLanding: () => void
  onSuccess: () => void
}

function formatFirebaseAuthError(error: unknown, isNl: boolean): string {
  const code = (error as { code?: string })?.code || ''
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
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
    return isNl
      ? 'Voer een geldig e-mailadres in.'
      : 'Please enter a valid email address.'
  }
  if (code.includes('popup-closed-by-user')) {
    return isNl
      ? 'Google-inlogvenster is gesloten voordat het inloggen was voltooid.'
      : 'Google sign-in popup was closed before completion.'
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
  onSuccess,
}: AuthPageProps) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resetSent, setResetSent] = useState(false)

  const isNl = language === 'nl'
  const isRegister = mode === 'register'
  const logo = theme === 'dark' ? '/jdlogo-dark-transparent.png' : '/jdlogo-mark-light.png'

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!auth || !firebaseConfigured) {
      setError(
        isNl
          ? 'Firebase authenticatie wordt momenteel geconfigureerd.'
          : 'Firebase authentication is currently being configured.',
      )
      return
    }
    if (!email.trim() || !password) {
      setError(
        isNl
          ? 'Vul je e-mailadres en wachtwoord in.'
          : 'Please enter your email address and password.',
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
      {/* Topbar */}
      <header className="landing-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <button
            className="soft-button"
            onClick={onBackToLanding}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              height: '36px',
              padding: '0 12px',
              fontSize: '11px',
              fontWeight: 700,
            }}
          >
            <ArrowLeft size={15} />
            <span>{isNl ? 'Terug naar Website' : 'Back to Website'}</span>
          </button>
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault()
              onBackToLanding()
            }}
            className="brand"
            aria-label="untag home"
          >
            <img src={logo} className="brand-mark" alt="Jamal Drenthe Logo" />
            <span className="brand-word">
              untag<span className="brand-period">.</span>
            </span>
          </a>
        </div>

        <div className="landing-nav-actions">
          <button
            className="icon-button"
            onClick={() => onSwitchLanguage(isNl ? 'en' : 'nl')}
            aria-label={isNl ? 'Switch to English' : 'Wissel naar Nederlands'}
          >
            <Globe2 size={16} />
            <span className="toggle-label">{language.toUpperCase()}</span>
          </button>
          <button
            className="icon-button theme-button"
            onClick={() => onSwitchTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={isNl ? 'Thema wisselen' : 'Toggle theme'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            className="soft-button"
            style={{ height: '37px', padding: '0 14px', fontSize: '11px', fontWeight: 800 }}
            onClick={() => onSwitchMode(isRegister ? 'login' : 'register')}
          >
            {isRegister
              ? isNl
                ? 'Inloggen'
                : 'Sign in'
              : isNl
                ? 'Account maken'
                : 'Create account'}
          </button>
        </div>
      </header>

      {/* Main Split Auth Layout */}
      <div className="auth-page-grid">
        {/* Left column: Value prop & 5 free credits badge */}
        <div className="auth-page-pitch">
          <div className="landing-badge" style={{ marginBottom: '20px' }}>
            <Coins size={14} className="text-mint" />
            <span>
              {isNl
                ? 'Nieuwe accounts starten direct met 5 gratis credits'
                : 'New accounts start immediately with 5 free credits'}
            </span>
          </div>

          <h1 className="auth-pitch-title">
            {isRegister
              ? isNl
                ? 'Maak jouw persoonlijke untag Studio account.'
                : 'Create your personal untag Studio account.'
              : isNl
                ? 'Welkom terug in jouw untag Studio.'
                : 'Welcome back to your untag Studio.'}
          </h1>

          <p className="auth-pitch-subtitle">
            {isNl
              ? 'Verwijder verborgen Suno/Udio AI-tags en WOAS bron-URL’s bit-perfect zonder hercodering. Al jouw opgeschoonde MP3/WAV masters en metadata blijven veilig bewaard in jouw eigen Untagged bibliotheek.'
              : 'Strip hidden Suno/Udio AI tags and WOAS source URLs bit-perfectly with zero re-encoding. All your cleaned MP3/WAV masters and metadata are safely stored in your personal Untagged library.'}
          </p>

          <div className="auth-benefit-list">
            <div className="auth-benefit-item">
              <div className="auth-benefit-icon">
                <Coins size={18} />
              </div>
              <div>
                <h3>{isNl ? '5 Gratis Starter Credits bij Registratie' : '5 Free Starter Credits on Registration'}</h3>
                <p>
                  {isNl
                    ? '1 track untaggen = 1 credit. Test direct 5 volledige MP3 of WAV tracks gratis uit.'
                    : '1 track untag = 1 credit. Untag 5 full MP3 or WAV tracks immediately for free.'}
                </p>
              </div>
            </div>

            <div className="auth-benefit-item">
              <div className="auth-benefit-icon">
                <AudioLines size={18} />
              </div>
              <div>
                <h3>{isNl ? 'Persoonlijke "Untagged" Cloud Bibliotheek' : 'Personal "Untagged" Cloud Library'}</h3>
                <p>
                  {isNl
                    ? 'Beluister, inspecteer en download al je opgeschoonde tracks en ID3v2.4/RIFF tags op elk gewenst moment.'
                    : 'Preview, inspect, and download all your cleaned tracks and ID3v2.4/RIFF tags anytime.'}
                </p>
              </div>
            </div>

            <div className="auth-benefit-item">
              <div className="auth-benefit-icon">
                <ShieldCheck size={18} />
              </div>
              <div>
                <h3>{isNl ? 'Vaste Producer & Copyright Defaults' : 'Persistent Producer & Copyright Defaults'}</h3>
                <p>
                  {isNl
                    ? 'Sla jouw artiestennaam, composer, publisher, ISRC en WOAR/WOAS eenmalig op voor al je toekomstige releases.'
                    : 'Save your artist name, composer, publisher, ISRC, and WOAR/WOAS once for all future releases.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right column: Dedicated Form Card */}
        <div className="auth-card-wrap">
          <section className="auth-page-card" aria-labelledby="auth-page-heading">
            <div className="auth-mode-tabs">
              <button
                type="button"
                className={`auth-mode-tab ${!isRegister ? 'active' : ''}`}
                onClick={() => {
                  onSwitchMode('login')
                  setError('')
                  setResetSent(false)
                }}
              >
                <LogIn size={15} />
                <span>{isNl ? 'Inloggen' : 'Sign in'}</span>
              </button>
              <button
                type="button"
                className={`auth-mode-tab ${isRegister ? 'active' : ''}`}
                onClick={() => {
                  onSwitchMode('register')
                  setError('')
                  setResetSent(false)
                }}
              >
                <UserPlus size={15} />
                <span>{isNl ? 'Registreren (+5 credits)' : 'Register (+5 credits)'}</span>
              </button>
            </div>

            <div className="auth-card-header">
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
                    ? 'Ontvang direct 5 gratis credits om je eerste tracks op te schonen.'
                    : 'Receive 5 free credits immediately to clean your first tracks.'
                  : isNl
                    ? 'Toegang tot de Studio, jouw Untagged bibliotheek en credits.'
                    : 'Access the Studio, your Untagged library, and credits.'}
              </p>
            </div>

            <button
              type="button"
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
            </button>

            <div className="auth-divider">
              <span>{isNl ? 'of met e-mailadres' : 'or with email address'}</span>
            </div>

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="auth-form">
              {isRegister && (
                <label className="form-field">
                  <span>{isNl ? 'Artiest- of Producernaam (optioneel)' : 'Artist or Producer name (optional)'}</span>
                  <div className="auth-input-wrap">
                    <input
                      type="text"
                      autoComplete="name"
                      placeholder={isNl ? 'Bijv. Jamal Drenthe' : 'E.g. Jamal Drenthe'}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                </label>
              )}

              <label className="form-field">
                <span>{isNl ? 'E-mailadres' : 'Email address'}</span>
                <div className="auth-input-wrap">
                  <Mail size={14} className="auth-input-icon" />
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
                  <Lock size={14} className="auth-input-icon" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    placeholder={isRegister ? (isNl ? 'Minimaal 6 tekens' : 'At least 6 characters') : '••••••••'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </label>

              {error && <div className="error-note" style={{ margin: '6px 0 0', width: '100%' }}>{error}</div>}

              {resetSent && (
                <div className="local-note" style={{ margin: '6px 0 0', width: '100%' }}>
                  <Check size={14} />
                  <span>
                    {isNl
                      ? `Herstellink verstuurd naar ${email}. Controleer je inbox.`
                      : `Password reset email sent to ${email}. Check your inbox.`}
                  </span>
                </div>
              )}

              <button type="submit" className="primary-button auth-submit-btn" disabled={busy}>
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
                      ? 'Account aanmaken & 5 credits claimen'
                      : 'Create account & claim 5 free credits'
                    : isNl
                      ? 'Inloggen op Dashboard'
                      : 'Sign in to Dashboard'}
                </span>
                <ArrowRight size={15} />
              </button>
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
                    {isNl ? 'Registreer gratis (+5 credits)' : 'Register for free (+5 credits)'}
                  </button>
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
