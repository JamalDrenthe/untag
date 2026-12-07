import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  FolderArchive,
  Image as ImageIcon,
  Music2,
  Zap,
} from 'lucide-react'
import type { Language } from './translations'
import { HamburgerDrawer, HamburgerTrigger } from './components/HamburgerMenu'
import {
  Reveal,
  StaggerGroup,
  StaggerItem,
  TiltSurface,
  snappySpring,
} from './components/MotionPrimitives'

export type LandingCategory = 'music' | 'beeld' | 'zip'

interface PortalHomePageProps {
  language: Language
  theme: 'dark' | 'light'
  onSwitchLanguage: (lang: Language) => void
  onSwitchTheme: (theme: 'dark' | 'light') => void
  onSelectCategory: (category: LandingCategory) => void
  onOpenApp: () => void
  onLogin?: () => void
  onRegister?: () => void
  isAuthenticated?: boolean
}

export function PortalHomePage({
  language,
  theme,
  onSwitchLanguage,
  onSwitchTheme,
  onSelectCategory,
  onOpenApp,
  onLogin,
  onRegister,
  isAuthenticated,
}: PortalHomePageProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  const isNl = language === 'nl'
  const logo = theme === 'dark' ? '/jdlogo-dark-transparent.png' : '/jdlogo-mark-light.png'
  const goLogin = onLogin ?? onOpenApp
  const goRegister = onRegister ?? onOpenApp

  const categories: Array<{
    id: LandingCategory
    index: string
    title: string
    formats: string
    description: string
    highlights: string
    cta: string
    icon: typeof Music2
  }> = [
    {
      id: 'music',
      index: '01',
      title: 'Music',
      formats: 'MP3 / WAV',
      description: isNl
        ? 'Verwijder Suno en Udio watermarks, WOAS bronlinks en verborgen ID3 en RIFF tags zonder hercodering, inclusief BPM en Camelot analyse.'
        : 'Remove Suno and Udio watermarks, WOAS source links, and hidden ID3/RIFF tags without re-encoding, including BPM and Camelot analysis.',
      highlights: isNl
        ? 'Bitperfect audio · ID3v2.4 & RIFF · BPM & Key DSP'
        : 'Bit-perfect audio · ID3v2.4 & RIFF · BPM & Key DSP',
      cta: isNl ? 'Open Music' : 'Open Music',
      icon: Music2,
    },
    {
      id: 'beeld',
      index: '02',
      title: 'Beeld',
      formats: 'JPG · PNG · PDF · MP4',
      description: isNl
        ? 'Wis GPS coördinaten, cameraserienummers, XMP historie, PDF auteursvelden en verborgen MP4/QuickTime tracking atoms.'
        : 'Strip GPS coordinates, camera serial numbers, XMP history, PDF author fields, and hidden MP4/QuickTime tracking atoms.',
      highlights: isNl
        ? 'EXIF & GPS strip · PDF info · MP4 moov/udta'
        : 'EXIF & GPS strip · PDF info · MP4 moov/udta',
      cta: isNl ? 'Open Beeld' : 'Open Beeld',
      icon: ImageIcon,
    },
    {
      id: 'zip',
      index: '03',
      title: 'Zip',
      formats: 'ZIP',
      description: isNl
        ? 'Zuiver archiefbundels van __MACOSX, .DS_Store, interne bestandscommentaren, OS tijdstempels en ingesloten metadata in één batch.'
        : 'Clean archive bundles from __MACOSX, .DS_Store, internal archive comments, OS timestamps, and nested metadata in one batch.',
      highlights: isNl
        ? 'Geen __MACOSX / .DS_Store · Archiefheader strip · Batch'
        : 'No __MACOSX / .DS_Store · Header strip · Batch',
      cta: isNl ? 'Open Zip' : 'Open Zip',
      icon: FolderArchive,
    },
  ]

  return (
    <div className="landing-container portal-container">
      {/* ── Minimal Header: Brand + Hamburger Menu Only ── */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a
            href="#/"
            className="brand whitespace-nowrap shrink-0"
            aria-label="untag home"
            onClick={(e) => {
              e.preventDefault()
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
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
        context="portal"
        language={language}
        theme={theme}
        onSwitchLanguage={onSwitchLanguage}
        onSwitchTheme={onSwitchTheme}
        isAuthenticated={isAuthenticated}
        onOpenDashboard={onOpenApp}
        onGoLogin={goLogin}
        onGoRegister={goRegister}
        onSelectLandingCategory={(category) => onSelectCategory(category)}
      />

      {/* ── Portal Hero: Logo + untag + Keuzemenu ── */}
      <main className="portal-main">
        <section className="portal-hero">
          <StaggerGroup inView={false} className="portal-hero-stack">
            <StaggerItem>
              <div className="portal-brand-lockup" aria-label="untag">
                <img src={logo} className="portal-brand-logo" alt="Jamal Drenthe Logo" />
                <span className="portal-brand-name">
                  untag<span className="brand-period">.</span>
                </span>
              </div>
            </StaggerItem>

            <StaggerItem>
              <h1 className="portal-headline">
                {isNl ? (
                  <>
                    <span className="text-highlight">Verwijder verborgen metadata</span>.
                  </>
                ) : (
                  <>
                    <span className="text-highlight">Strip hidden metadata</span>.
                  </>
                )}
              </h1>
            </StaggerItem>

            <StaggerItem>
              <p className="portal-subtitle">
                {isNl
                  ? 'Selecteer een categorie om per bestandstype te zien hoe untag watermarks, trackingtags en bronsporen verwijdert zonder kwaliteitsverlies.'
                  : 'Select a category to explore how untag removes watermarks, tracking tags, and hidden source trails with zero quality loss.'}
              </p>
            </StaggerItem>
          </StaggerGroup>

          {/* ── Interactive Selection Menu (Music / Beeld / Zip) ── */}
          <StaggerGroup
            inView={false}
            className="portal-choice-grid"
            aria-label={isNl ? 'Keuzemenu landingspagina’s' : 'Landing page selection menu'}
          >
            {categories.map((cat) => {
              const Icon = cat.icon
              return (
                <StaggerItem key={cat.id}>
                  <TiltSurface maxTilt={3.5} className="h-full portal-choice-tilt">
                    <button
                      type="button"
                      className="portal-choice-card"
                      onClick={() => onSelectCategory(cat.id)}
                    >
                      <div className="portal-choice-top">
                        <span className="portal-choice-index">{cat.index}</span>
                        <span className="portal-choice-formats">{cat.formats}</span>
                      </div>

                      <div className="portal-choice-icon-row">
                        <div className="portal-choice-icon">
                          <Icon size={22} />
                        </div>
                        <h2>{cat.title}</h2>
                      </div>

                      <p className="portal-choice-desc">{cat.description}</p>

                      <div className="portal-choice-meta">{cat.highlights}</div>

                      <div className="portal-choice-footer">
                        <span className="portal-choice-cta">
                          <span>{cat.cta}</span>
                          <ArrowRight size={15} />
                        </span>
                      </div>
                    </button>
                  </TiltSurface>
                </StaggerItem>
              )
            })}
          </StaggerGroup>

          {/* ── Quick Studio Action (authenticated only; auth stays in Menu) ── */}
          {isAuthenticated && (
            <Reveal delay={0.12} className="portal-quick-actions">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={snappySpring}
                className="landing-primary-btn"
                onClick={onOpenApp}
              >
                <Zap size={17} />
                <span>{isNl ? 'Open Studio Dashboard' : 'Open Studio Dashboard'}</span>
                <ArrowRight size={17} />
              </motion.button>
            </Reveal>
          )}

        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="landing-footer">
        <div className="footer-top">
          <div className="footer-brand-block">
            <a
              href="#/"
              className="brand"
              onClick={(e) => {
                e.preventDefault()
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
            >
              <img src={logo} className="brand-mark" alt="JD" />
              <span className="brand-word">
                untag<span className="brand-period">.</span>
              </span>
            </a>
          </div>

          <div className="footer-nav-col">
            <h4>{isNl ? 'Landingspagina’s' : 'Landing Pages'}</h4>
            <button type="button" className="footer-link-btn" onClick={() => onSelectCategory('music')}>
              Music (MP3 / WAV)
            </button>
            <button type="button" className="footer-link-btn" onClick={() => onSelectCategory('beeld')}>
              Beeld (JPG, PNG, PDF, MP4)
            </button>
            <button type="button" className="footer-link-btn" onClick={() => onSelectCategory('zip')}>
              Zip (ZIP)
            </button>
            <button type="button" className="footer-link-btn" onClick={onOpenApp}>
              Studio Dashboard
            </button>
          </div>

          <div className="footer-nav-col">
            <h4>Jamal Drenthe</h4>
            <a href="https://www.jamaldrenthe.com" target="_blank" rel="noreferrer">
              jamaldrenthe.com
            </a>
          </div>
        </div>

        <div className="footer-bottom">
          <p>
            © {new Date().getFullYear()} Jamal Drenthe.{' '}
            {isNl ? 'Alle rechten voorbehouden.' : 'All rights reserved.'}
          </p>
          <p className="footer-privacy-note">
            {isNl
              ? 'Binaire verwerking in browsergeheugen · Privé opslag per account.'
              : 'In-memory binary processing · Private per-account vault.'}
          </p>
        </div>
      </footer>
    </div>
  )
}
