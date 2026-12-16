import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  AudioLines,
  ChevronRight,
  Coins,
  FolderArchive,
  Globe2,
  HelpCircle,
  Home,
  Image as ImageIcon,
  Layers,
  Library,
  LogIn,
  LogOut,
  Moon,
  Music2,
  Scale,
  Settings2,
  Sun,
  UserPlus,
  X,
  Zap,
} from 'lucide-react'
import type { Language } from '../translations'
import type { LandingCategory } from '../PortalHomePage'
import { drawerSpring, snappySpring, useResponsiveMotion } from './MotionPrimitives'

export type NavContext = 'portal' | 'landing' | 'auth' | 'dashboard'
export type DashboardTabId = 'studio' | 'untagged' | 'credits' | 'profile'

interface HamburgerTriggerProps {
  isOpen: boolean
  onClick: () => void
  language: Language
}

export function HamburgerTrigger({ isOpen, onClick, language }: HamburgerTriggerProps) {
  const isNl = language === 'nl'

  return (
    <motion.button
      type="button"
      className={`hamburger-trigger ${isOpen ? 'is-open' : ''}`}
      onClick={onClick}
      whileTap={{ scale: 0.94 }}
      aria-expanded={isOpen}
      aria-label={isOpen ? (isNl ? 'Sluit menu' : 'Close menu') : isNl ? 'Open menu' : 'Open menu'}
    >
      <span className="hamburger-trigger-label">
        {isOpen ? (isNl ? 'Sluit' : 'Close') : 'Menu'}
      </span>
      <span className="hamburger-bars" aria-hidden="true">
        <motion.span
          className="hamburger-bar"
          animate={
            isOpen
              ? { rotate: 45, y: 6, width: '18px' }
              : { rotate: 0, y: 0, width: '18px' }
          }
          transition={snappySpring}
        />
        <motion.span
          className="hamburger-bar hamburger-bar-mid"
          animate={
            isOpen
              ? { opacity: 0, scaleX: 0 }
              : { opacity: 1, scaleX: 1 }
          }
          transition={{ duration: 0.16 }}
        />
        <motion.span
          className="hamburger-bar"
          animate={
            isOpen
              ? { rotate: -45, y: -6, width: '18px' }
              : { rotate: 0, y: 0, width: '13px' }
          }
          transition={snappySpring}
        />
      </span>
    </motion.button>
  )
}

interface HamburgerDrawerProps {
  isOpen: boolean
  onClose: () => void
  context: NavContext
  language: Language
  theme: 'dark' | 'light'
  onSwitchLanguage: (lang: Language) => void
  onSwitchTheme: (theme: 'dark' | 'light') => void
  // Auth & User state
  isAuthenticated?: boolean
  userEmail?: string
  credits?: number
  studioQueueCount?: number
  untaggedCount?: number
  // Navigation callbacks
  activeDashboardTab?: DashboardTabId
  activeLandingCategory?: LandingCategory
  authMode?: 'login' | 'register'
  onNavigateDashboardTab?: (tab: DashboardTabId) => void
  onSelectLandingCategory?: (category: LandingCategory) => void
  onGoLanding?: () => void
  onGoLogin?: () => void
  onGoRegister?: () => void
  onOpenDashboard?: () => void
  onSignOut?: () => void
}

const listContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.06,
    },
  },
}

const listItemVariants = {
  hidden: { opacity: 0, x: 14 },
  visible: {
    opacity: 1,
    x: 0,
    transition: snappySpring,
  },
}

export function HamburgerDrawer({
  isOpen,
  onClose,
  context,
  language,
  theme,
  onSwitchLanguage,
  onSwitchTheme,
  isAuthenticated = false,
  userEmail,
  credits = 0,
  studioQueueCount = 0,
  untaggedCount = 0,
  activeDashboardTab = 'studio',
  activeLandingCategory,
  authMode = 'login',
  onNavigateDashboardTab,
  onSelectLandingCategory,
  onGoLanding,
  onGoLogin,
  onGoRegister,
  onOpenDashboard,
  onSignOut,
}: HamburgerDrawerProps) {
  const { isMobile, reducedMotion } = useResponsiveMotion()
  const isNl = language === 'nl'
  const logo = theme === 'dark' ? '/jdlogo-dark-transparent.png' : '/jdlogo-mark-light.png'

  const panel = useRef<HTMLElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  // Keep keyboard focus in the modal drawer and restore it on dismissal.
  useEffect(() => {
    if (!isOpen) return

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButton.current?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const elements = panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')
      const first = elements[0]
      const last = elements[elements.length - 1]
      const active = document.activeElement
      if (first && last && (!panel.current.contains(active) || (e.shiftKey ? active === first : active === last))) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
      if (opener?.isConnected && (panel.current?.contains(document.activeElement) || document.activeElement === document.body)) opener.focus()
    }
  }, [isOpen])

  const handleSectionScroll = (selector: string) => {
    onClose()
    window.setTimeout(() => {
      const el = document.querySelector(selector)
      if (el) {
        el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
      } else if (onGoLanding) {
        onGoLanding()
      }
    }, 80)
  }

  const categoryLinks: Array<{
    id: LandingCategory
    icon: typeof Music2
    label: string
    sub: string
  }> = [
    {
      id: 'music',
      icon: Music2,
      label: 'Music',
      sub: 'MP3 / WAV',
    },
    {
      id: 'beeld',
      icon: ImageIcon,
      label: 'Beeld',
      sub: 'JPG, PNG, PDF, MP4',
    },
    {
      id: 'zip',
      icon: FolderArchive,
      label: 'Zip',
      sub: 'ZIP Archieven',
    },
  ]

  const landingLinks = [
    ...(activeLandingCategory === 'beeld' || activeLandingCategory === 'zip'
      ? [
          {
            href: '#studio',
            icon: Zap,
            label: activeLandingCategory === 'beeld' ? 'Beeld Studio' : 'Zip Studio',
            sub: isNl ? 'Upload, bewerk & schoon bestanden' : 'Upload, edit & clean files',
          },
        ]
      : []),
    {
      href: '#showcase',
      icon: AudioLines,
      label: isNl ? 'Voor & Na Demo' : 'Before & After Demo',
      sub: isNl ? 'Zie wat er wordt opgeschoond' : 'See what gets cleaned',
    },
    {
      href: '#features',
      icon: Layers,
      label: isNl ? 'Mogelijkheden' : 'Capabilities',
      sub: isNl ? 'Bitperfecte metadata chirurgie' : 'Bit-perfect metadata surgery',
    },
    {
      href: '#how-it-works',
      icon: Zap,
      label: isNl ? 'Hoe het werkt' : 'How it works',
      sub: isNl ? 'In 3 stappen schone bestanden' : 'Clean files in 3 steps',
    },
    ...(activeLandingCategory === 'music'
      ? [
          {
            href: '#comparison',
            icon: Scale,
            label: isNl ? 'Vergelijking' : 'Comparison',
            sub: isNl ? 'untag vs. klassieke tools' : 'untag vs. legacy software',
          },
        ]
      : []),
    {
      href: '#faq',
      icon: HelpCircle,
      label: isNl ? 'Veelgestelde vragen' : 'FAQ',
      sub: isNl ? 'Antwoorden over privacy & formats' : 'Answers on privacy & formats',
    },
  ]

  const dashboardTabs: Array<{
    id: DashboardTabId
    icon: typeof Zap
    label: string
    sub: string
    badge?: number
  }> = [
    {
      id: 'studio',
      icon: Zap,
      label: isNl ? 'Studio (Untaggen)' : 'Studio (Untag)',
      sub: isNl ? 'Inspecteer, analyseer & zuiver audio' : 'Inspect, analyze & clean audio',
      badge: studioQueueCount > 0 ? studioQueueCount : undefined,
    },
    {
      id: 'untagged',
      icon: Library,
      label: isNl ? 'Untagged Bibliotheek' : 'Untagged Library',
      sub: isNl ? 'Beluister & download schone masters' : 'Preview & download clean masters',
      badge: untaggedCount,
    },
    {
      id: 'credits',
      icon: Coins,
      label: isNl ? 'Credits & Pakketten' : 'Credits & Packages',
      sub: isNl ? 'Saldo opwaarderen & historie' : 'Top up balance & history',
    },
    {
      id: 'profile',
      icon: Settings2,
      label: isNl ? 'Profiel Standaarden' : 'Profile Defaults',
      sub: isNl ? 'Vaste artiest, rechten & URL tags' : 'Persistent artist, rights & URL tags',
    },
  ]

  // Responsive motion variants: Bottom sheet on mobile (<640px), Right floating glass panel on tablet & desktop (>=640px)
  const drawerInitial = reducedMotion
    ? { opacity: 0 }
    : isMobile
      ? { y: '100%', opacity: 0.9 }
      : { x: '104%', opacity: 0.9 }

  const drawerAnimate = reducedMotion
    ? { opacity: 1 }
    : isMobile
      ? { y: 0, opacity: 1 }
      : { x: 0, opacity: 1 }

  const drawerExit = reducedMotion
    ? { opacity: 0 }
    : isMobile
      ? { y: '100%', opacity: 0.85 }
      : { x: '104%', opacity: 0.85 }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="nav-drawer-portal" role="dialog" aria-modal="true" aria-label="Menu">
          {/* Frosted Backdrop */}
          <motion.div
            className="nav-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
          />

          {/* Responsive Drawer Surface */}
          <motion.aside
            ref={panel}
            className={`nav-drawer-panel ${isMobile ? 'is-mobile-sheet' : 'is-desktop-drawer'}`}
            initial={drawerInitial}
            animate={drawerAnimate}
            exit={drawerExit}
            transition={reducedMotion ? { duration: 0.15 } : drawerSpring}
            drag={isMobile && !reducedMotion ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={(_, info) => {
              if (isMobile && (info.offset.y > 90 || info.velocity.y > 420)) {
                onClose()
              }
            }}
          >
            {isMobile && (
              <div className="nav-sheet-grabber-wrap" aria-hidden="true">
                <span className="nav-sheet-grabber" />
              </div>
            )}

            {/* Drawer Header */}
            <div className="nav-drawer-header">
              <div className="brand">
                <img src={logo} className="brand-mark" alt="Jamal Drenthe" />
                <span className="brand-word">
                  untag<span className="brand-period">.</span>
                </span>
                {context === 'dashboard' && (
                  <span className="studio-pill-badge">STUDIO</span>
                )}
              </div>

              <motion.button
                type="button"
                ref={closeButton}
                className="nav-drawer-close"
                onClick={onClose}
                whileTap={{ scale: 0.92 }}
                aria-label={isNl ? 'Sluit menu' : 'Close menu'}
              >
                <X size={18} />
              </motion.button>
            </div>

            {/* Scrollable Body */}
            <div className="nav-drawer-body">
              {/* ── DASHBOARD CONTEXT ── */}
              {context === 'dashboard' && (
                <>
                  <div className="drawer-account-card">
                    <div className="drawer-account-top">
                      <div>
                        <span className="drawer-eyebrow">
                          {isNl ? 'ACTIEF ACCOUNT' : 'ACTIVE ACCOUNT'}
                        </span>
                        <strong className="drawer-email">
                          {userEmail || 'Studio Producer'}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className={`drawer-credits-chip ${credits === 0 ? 'is-empty' : ''}`}
                        onClick={() => {
                          onNavigateDashboardTab?.('credits')
                          onClose()
                        }}
                      >
                        <Coins size={14} />
                        <span>{credits}</span>
                        <small>credits</small>
                      </button>
                    </div>

                    <button
                      type="button"
                      className="drawer-topup-btn"
                      onClick={() => {
                        onNavigateDashboardTab?.('credits')
                        onClose()
                      }}
                    >
                      <span>{isNl ? '+ Credits opwaarderen' : '+ Top up credits'}</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>

                  <div className="drawer-section-label">
                    {isNl ? 'DASHBOARD NAVIGATIE' : 'DASHBOARD NAVIGATION'}
                  </div>

                  <motion.div
                    className="drawer-nav-list"
                    variants={listContainerVariants}
                    initial="hidden"
                    animate="visible"
                  >
                    {dashboardTabs.map((tab) => {
                      const Icon = tab.icon
                      const isActive = activeDashboardTab === tab.id
                      return (
                        <motion.button
                          key={tab.id}
                          type="button"
                          variants={listItemVariants}
                          whileTap={{ scale: 0.985 }}
                          className={`drawer-nav-item ${isActive ? 'is-active' : ''}`}
                          onClick={() => {
                            onNavigateDashboardTab?.(tab.id)
                            onClose()
                          }}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="drawerActiveHighlight"
                              className="drawer-nav-active-bg"
                              transition={snappySpring}
                            />
                          )}
                          <span className="drawer-nav-icon">
                            <Icon size={18} />
                          </span>
                          <span className="drawer-nav-text">
                            <span className="drawer-nav-title">
                              {tab.label}
                              {tab.badge !== undefined && (
                                <span className="drawer-count-badge">{tab.badge}</span>
                              )}
                            </span>
                            <span className="drawer-nav-sub">{tab.sub}</span>
                          </span>
                          <ChevronRight size={16} className="drawer-nav-arrow" />
                        </motion.button>
                      )
                    })}
                  </motion.div>

                  {(onGoLanding || onSelectLandingCategory) && (
                    <div className="drawer-secondary-block">
                      <div className="drawer-section-label">
                        {isNl ? 'LANDINGSPAGINA’S' : 'LANDING PAGES'}
                      </div>
                      <motion.div
                        className="drawer-nav-list"
                        variants={listContainerVariants}
                        initial="hidden"
                        animate="visible"
                      >
                        {onGoLanding && (
                          <motion.button
                            type="button"
                            variants={listItemVariants}
                            whileTap={{ scale: 0.985 }}
                            className="drawer-nav-item"
                            onClick={() => {
                              onGoLanding()
                              onClose()
                            }}
                          >
                            <span className="drawer-nav-icon">
                              <Home size={17} />
                            </span>
                            <span className="drawer-nav-text">
                              <span className="drawer-nav-title">
                                {isNl ? 'Home' : 'Portal Home'}
                              </span>
                              <span className="drawer-nav-sub">
                                {isNl ? 'Keuzemenu alle categorieën' : 'All categories selector'}
                              </span>
                            </span>
                            <ChevronRight size={16} className="drawer-nav-arrow" />
                          </motion.button>
                        )}
                        {onSelectLandingCategory &&
                          categoryLinks.map((cat) => {
                            const Icon = cat.icon
                            return (
                              <motion.button
                                key={cat.id}
                                type="button"
                                variants={listItemVariants}
                                whileTap={{ scale: 0.985 }}
                                className="drawer-nav-item"
                                onClick={() => {
                                  onSelectLandingCategory(cat.id)
                                  onClose()
                                }}
                              >
                                <span className="drawer-nav-icon">
                                  <Icon size={17} />
                                </span>
                                <span className="drawer-nav-text">
                                  <span className="drawer-nav-title">{cat.label}</span>
                                  <span className="drawer-nav-sub">{cat.sub}</span>
                                </span>
                                <ChevronRight size={16} className="drawer-nav-arrow" />
                              </motion.button>
                            )
                          })}
                      </motion.div>
                    </div>
                  )}
                </>
              )}

              {/* ── PORTAL & LANDING CONTEXT ── */}
              {(context === 'portal' || context === 'landing') && (
                <>
                  <div className="drawer-cta-card">
                    <div className="drawer-cta-badge">
                      <span>
                        {isAuthenticated
                          ? isNl
                            ? 'Ingelogd op Studio'
                            : 'Signed in to Studio'
                          : 'untag Studio Account'}
                      </span>
                    </div>

                    {isAuthenticated ? (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        className="landing-primary-btn drawer-full-btn"
                        onClick={() => {
                          onOpenDashboard?.()
                          onClose()
                        }}
                      >
                        <Zap size={16} />
                        <span>Open Studio Dashboard</span>
                        <ArrowRight size={16} />
                      </motion.button>
                    ) : (
                      <div className="drawer-auth-btn-pair">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          className="landing-primary-btn drawer-full-btn"
                          onClick={() => {
                            onGoRegister?.()
                            onClose()
                          }}
                        >
                          <UserPlus size={16} />
                          <span>{isNl ? 'Gratis Registreren' : 'Register Free'}</span>
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          className="landing-secondary-btn drawer-full-btn"
                          onClick={() => {
                            onGoLogin?.()
                            onClose()
                          }}
                        >
                          <LogIn size={15} />
                          <span>{isNl ? 'Inloggen' : 'Sign in'}</span>
                        </motion.button>
                      </div>
                    )}
                  </div>

                  <div className="drawer-section-label">
                    {isNl ? 'LANDINGSPAGINA’S' : 'LANDING PAGES'}
                  </div>

                  <motion.div
                    className="drawer-nav-list"
                    variants={listContainerVariants}
                    initial="hidden"
                    animate="visible"
                  >
                    {onGoLanding && (
                      <motion.button
                        type="button"
                        variants={listItemVariants}
                        whileTap={{ scale: 0.985 }}
                        className={`drawer-nav-item ${context === 'portal' ? 'is-active' : ''}`}
                        onClick={() => {
                          onGoLanding()
                          onClose()
                        }}
                      >
                        <span className="drawer-nav-icon">
                          <Home size={17} />
                        </span>
                        <span className="drawer-nav-text">
                          <span className="drawer-nav-title">
                            {isNl ? 'Home' : 'Portal Home'}
                          </span>
                          <span className="drawer-nav-sub">
                            {isNl ? 'Keuzemenu alle categorieën' : 'All categories selector'}
                          </span>
                        </span>
                        <ChevronRight size={16} className="drawer-nav-arrow" />
                      </motion.button>
                    )}

                    {categoryLinks.map((cat) => {
                      const Icon = cat.icon
                      const isActive = context === 'landing' && activeLandingCategory === cat.id
                      return (
                        <motion.button
                          key={cat.id}
                          type="button"
                          variants={listItemVariants}
                          whileTap={{ scale: 0.985 }}
                          className={`drawer-nav-item ${isActive ? 'is-active' : ''}`}
                          onClick={() => {
                            onSelectLandingCategory?.(cat.id)
                            onClose()
                          }}
                        >
                          <span className="drawer-nav-icon">
                            <Icon size={17} />
                          </span>
                          <span className="drawer-nav-text">
                            <span className="drawer-nav-title">{cat.label}</span>
                            <span className="drawer-nav-sub">{cat.sub}</span>
                          </span>
                          <ChevronRight size={16} className="drawer-nav-arrow" />
                        </motion.button>
                      )
                    })}
                  </motion.div>

                  {context === 'landing' && (
                    <>
                      <div className="drawer-section-label" style={{ marginTop: 18 }}>
                        {isNl ? 'OP DEZE PAGINA' : 'ON THIS PAGE'}
                      </div>

                      <motion.nav
                        className="drawer-nav-list"
                        variants={listContainerVariants}
                        initial="hidden"
                        animate="visible"
                        aria-label={isNl ? 'Paginanavigatie' : 'Page navigation'}
                      >
                        {landingLinks.map((item) => {
                          const Icon = item.icon
                          return (
                            <motion.button
                              key={item.href}
                              type="button"
                              variants={listItemVariants}
                              whileTap={{ scale: 0.985 }}
                              className="drawer-nav-item"
                              onClick={() => handleSectionScroll(item.href)}
                            >
                              <span className="drawer-nav-icon">
                                <Icon size={17} />
                              </span>
                              <span className="drawer-nav-text">
                                <span className="drawer-nav-title">{item.label}</span>
                                <span className="drawer-nav-sub">{item.sub}</span>
                              </span>
                              <ChevronRight size={16} className="drawer-nav-arrow" />
                            </motion.button>
                          )
                        })}
                      </motion.nav>
                    </>
                  )}
                </>
              )}

              {/* ── AUTH CONTEXT ── */}
              {context === 'auth' && (
                <>
                  <div className="drawer-section-label">
                    {isNl ? 'ACCOUNT TOEGANG' : 'ACCOUNT ACCESS'}
                  </div>
                  <motion.div
                    className="drawer-nav-list"
                    variants={listContainerVariants}
                    initial="hidden"
                    animate="visible"
                  >
                    <motion.button
                      type="button"
                      variants={listItemVariants}
                      whileTap={{ scale: 0.985 }}
                      className={`drawer-nav-item ${authMode === 'login' ? 'is-active' : ''}`}
                      onClick={() => {
                        onGoLogin?.()
                        onClose()
                      }}
                    >
                      <span className="drawer-nav-icon">
                        <LogIn size={17} />
                      </span>
                      <span className="drawer-nav-text">
                        <span className="drawer-nav-title">
                          {isNl ? 'Inloggen' : 'Sign in'}
                        </span>
                        <span className="drawer-nav-sub">
                          {isNl ? 'Open je bestaande Studio account' : 'Access your existing Studio account'}
                        </span>
                      </span>
                      <ChevronRight size={16} className="drawer-nav-arrow" />
                    </motion.button>

                    <motion.button
                      type="button"
                      variants={listItemVariants}
                      whileTap={{ scale: 0.985 }}
                      className={`drawer-nav-item ${authMode === 'register' ? 'is-active' : ''}`}
                      onClick={() => {
                        onGoRegister?.()
                        onClose()
                      }}
                    >
                      <span className="drawer-nav-icon">
                        <UserPlus size={17} />
                      </span>
                      <span className="drawer-nav-text">
                        <span className="drawer-nav-title">
                          {isNl ? 'Gratis Registreren' : 'Register Free'}
                        </span>
                        <span className="drawer-nav-sub">
                          {isNl ? 'Maak een nieuw Studio account aan' : 'Create a new Studio account'}
                        </span>
                      </span>
                      <ChevronRight size={16} className="drawer-nav-arrow" />
                    </motion.button>

                    <motion.button
                      type="button"
                      variants={listItemVariants}
                      whileTap={{ scale: 0.985 }}
                      className="drawer-nav-item"
                      onClick={() => {
                        onGoLanding?.()
                        onClose()
                      }}
                    >
                      <span className="drawer-nav-icon">
                        <Home size={17} />
                      </span>
                      <span className="drawer-nav-text">
                        <span className="drawer-nav-title">
                          {isNl ? 'Home' : 'Portal Home'}
                        </span>
                        <span className="drawer-nav-sub">
                          {isNl ? 'Keuzemenu alle categorieën' : 'All categories selector'}
                        </span>
                      </span>
                      <ChevronRight size={16} className="drawer-nav-arrow" />
                    </motion.button>

                    {onSelectLandingCategory &&
                      categoryLinks.map((cat) => {
                        const Icon = cat.icon
                        return (
                          <motion.button
                            key={cat.id}
                            type="button"
                            variants={listItemVariants}
                            whileTap={{ scale: 0.985 }}
                            className="drawer-nav-item"
                            onClick={() => {
                              onSelectLandingCategory(cat.id)
                              onClose()
                            }}
                          >
                            <span className="drawer-nav-icon">
                              <Icon size={17} />
                            </span>
                            <span className="drawer-nav-text">
                              <span className="drawer-nav-title">{cat.label}</span>
                              <span className="drawer-nav-sub">{cat.sub}</span>
                            </span>
                            <ChevronRight size={16} className="drawer-nav-arrow" />
                          </motion.button>
                        )
                      })}
                  </motion.div>
                </>
              )}
            </div>

            {/* Drawer Footer: Preferences & Sign out */}
            <div className="nav-drawer-footer">
              <div className="drawer-prefs-row">
                {/* Language Segmented Control */}
                <div className="drawer-segmented" role="group" aria-label="Language">
                  {(['nl', 'en'] as const).map((lang) => {
                    const active = language === lang
                    return (
                      <button
                        key={lang}
                        type="button"
                        className={`drawer-segment-btn ${active ? 'active' : ''}`}
                        onClick={() => onSwitchLanguage(lang)}
                      >
                        <Globe2 size={13} />
                        <span>{lang.toUpperCase()}</span>
                      </button>
                    )
                  })}
                </div>

                {/* Theme Segmented Control */}
                <div className="drawer-segmented" role="group" aria-label="Theme">
                  <button
                    type="button"
                    className={`drawer-segment-btn ${theme === 'dark' ? 'active' : ''}`}
                    onClick={() => onSwitchTheme('dark')}
                  >
                    <Moon size={13} />
                    <span>Dark</span>
                  </button>
                  <button
                    type="button"
                    className={`drawer-segment-btn ${theme === 'light' ? 'active' : ''}`}
                    onClick={() => onSwitchTheme('light')}
                  >
                    <Sun size={13} />
                    <span>Light</span>
                  </button>
                </div>
              </div>

              {context === 'dashboard' && onSignOut && (
                <button
                  type="button"
                  className="drawer-signout-btn"
                  onClick={() => {
                    onClose()
                    onSignOut()
                  }}
                >
                  <LogOut size={15} />
                  <span>{isNl ? 'Uitloggen' : 'Sign out'}</span>
                </button>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
