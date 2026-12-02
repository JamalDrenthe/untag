import React, { useState } from 'react'
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion'
import {
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  Cpu,
  FileAudio2,
  FolderArchive,
  Layers,
  Lock,
  LogIn,
  Radio,
  ShieldCheck,
  UploadCloud,
  UserPlus,
  Zap,
} from 'lucide-react'
import type { Language } from './translations'
import { HamburgerDrawer, HamburgerTrigger } from './components/HamburgerMenu'
import {
  CollapsePanel,
  Reveal,
  SonicWaveBars,
  StaggerGroup,
  StaggerItem,
  TiltSurface,
  snappySpring,
  studioSpring,
} from './components/MotionPrimitives'

interface LandingPageProps {
  language: Language
  theme: 'dark' | 'light'
  onSwitchLanguage: (lang: Language) => void
  onSwitchTheme: (theme: 'dark' | 'light') => void
  onOpenApp: () => void
  onLogin?: () => void
  onRegister?: () => void
  isAuthenticated?: boolean
  onDropFiles?: (files: FileList) => void
}

export function LandingPage({
  language,
  theme,
  onSwitchLanguage,
  onSwitchTheme,
  onOpenApp,
  onLogin,
  onRegister,
  isAuthenticated,
  onDropFiles,
}: LandingPageProps) {
  const [activeTab, setActiveTab] = useState<'dirty' | 'clean'>('dirty')
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [dragOver, setDragOver] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  const { scrollYProgress } = useScroll()
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.001,
  })

  const isNl = language === 'nl'
  const logo = theme === 'dark' ? '/jdlogo-dark-transparent.png' : '/jdlogo-mark-light.png'
  const goLogin = onLogin ?? onOpenApp
  const goRegister = onRegister ?? onOpenApp

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      if (onDropFiles) onDropFiles(e.dataTransfer.files)
      onOpenApp()
    }
  }

  const faqItems = [
    {
      q: isNl
        ? 'Blijft de audiokwaliteit van mijn bestanden echt 100% identiek?'
        : 'Does the audio quality remain 100% bit-for-bit identical?',
      a: isNl
        ? 'Ja, absoluut. untag decodeert en hercodeert de audiostreams nóóit. Bij MP3 worden de pure MPEG audioframes geïsoleerd en samengevoegd met een schone ID3v2.4 header. Bij WAV worden alleen de RIFF header- en LIST-INFO chunks aangepast, terwijl de data-chunk exact op de byte gelijk blijft.'
        : 'Yes, completely. untag never decompresses or re-encodes your audio frames. For MP3 files, the raw MPEG frames are isolated and combined with a clean ID3v2.4 header. For WAV files, only the RIFF chunks are replaced while the data chunk remains byte-for-byte identical.',
    },
    {
      q: isNl
        ? 'Waarom is het verwijderen van AI-watermarks (Suno/Udio) belangrijk?'
        : 'Why is removing AI watermarks and source tags so important?',
      a: isNl
        ? 'AI-muziekgeneratoren voegen verborgen tags toe in ID3-frames zoals COMM ("Made with Suno"), WOAS (URL naar de online generatie) en PRIV bytes. Muziekdistributeurs, streamingdiensten en DJ-pools scannen deze tags automatisch. Met untag verwijder je deze sporen en vervang je ze door je eigen artiesten- en auteursrechten.'
        : 'Generative AI tools embed proprietary metadata in frames like COMM ("Made with Suno"), WOAS (the internal generation link), and PRIV blocks. Distributors, streaming platforms, and DJ pools can automatically flag these files. untag purges these markers and stamps your own artist identity.',
    },
    {
      q: isNl
        ? 'Hoe werkt de opslag in mijn persoonlijke Untagged bibliotheek?'
        : 'How does storage in my personal Untagged library work?',
      a: isNl
        ? 'De binaire opschoning en DSP-analyse draaien lokaal in je browsergeheugen. Zodra een track ge-untagged is, wordt de schone master veilig gekoppeld aan jouw privé-account zodat je deze altijd opnieuw kunt beluisteren of als los bestand / ZIP kunt downloaden.'
        : 'Binary scrubbing and DSP analysis run locally in browser memory. Once untagged, your clean master is privately stored in your personal Untagged library so you can preview or download single tracks and batch ZIPs anytime.',
    },
    {
      q: isNl
        ? 'Hoe werkt de automatische BPM- en toonsoortdetectie?'
        : 'How does the automatic BPM and Key detection work?',
      a: isNl
        ? 'untag maakt gebruik van onze eigen in-browser DSP-engine in WebAssembly. Het berekent razendsnel de exacte BPM en analyseert harmonische chromagrammen direct naar standaard toonsoorten én het Camelot-wiel (bijv. 8A / Am).'
        : 'untag runs a proprietary in-browser DSP engine compiled to WebAssembly. It detects exact tempo via multi-feature beat-tracking and maps harmonic keys directly to standard musical notation and the Camelot wheel (e.g. 8A / Am).',
    },
    {
      q: isNl
        ? 'Welke formaten worden ondersteund?'
        : 'Which audio formats are supported?',
      a: isNl
        ? 'untag ondersteunt MP3 (MPEG-1/2 Audio Layer III met ID3v2.2, ID3v2.3, ID3v2.4 en ID3v1) en WAV (RIFF/WAVE PCM en IEEE Float tot 32-bit), tot 100 MB per bestand.'
        : 'untag supports MP3 (MPEG-1/2 Audio Layer III with ID3v2.2, ID3v2.3, ID3v2.4, ID3v1) and WAV (RIFF/WAVE PCM and IEEE Float up to 32-bit), up to 100 MB per file.',
    },
  ]

  return (
    <div className="landing-container">
      {/* ── Sticky Minimalist Header with Always-On Hamburger Menu ── */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a href="#hero" className="brand" aria-label="untag home">
            <img src={logo} className="brand-mark" alt="Jamal Drenthe Logo" />
            <span className="brand-word">
              untag<span className="brand-period">.</span>
            </span>
          </a>

          <div className="landing-nav-actions">
            {isAuthenticated ? (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                className="landing-cta-btn nav-quick-cta"
                onClick={onOpenApp}
              >
                <span>{isNl ? 'Dashboard' : 'Dashboard'}</span>
                <ArrowRight size={14} />
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                className="landing-cta-btn nav-quick-cta"
                onClick={goRegister}
              >
                <span>{isNl ? 'Start gratis (+5)' : 'Start free (+5)'}</span>
                <ArrowRight size={14} />
              </motion.button>
            )}

            <HamburgerTrigger
              isOpen={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              language={language}
            />
          </div>
        </div>

        {/* Smooth Scroll Progress Hairline */}
        <motion.div
          className="scroll-progress-bar"
          style={{ scaleX: smoothProgress }}
          aria-hidden="true"
        />
      </header>

      {/* Always-available Responsive Framer Motion Navigation Drawer */}
      <HamburgerDrawer
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        context="landing"
        language={language}
        theme={theme}
        onSwitchLanguage={onSwitchLanguage}
        onSwitchTheme={onSwitchTheme}
        isAuthenticated={isAuthenticated}
        onOpenDashboard={onOpenApp}
        onGoLogin={goLogin}
        onGoRegister={goRegister}
      />

      {/* ── Hero Section (Mobile-First -> Tablet -> Desktop) ── */}
      <section id="hero" className="landing-hero">
        <StaggerGroup inView={false} className="hero-stagger-stack">
          <StaggerItem>
            <div className="landing-badge">
              <SonicWaveBars bars={4} />
              <span>
                {isNl
                  ? 'Audio Metadata Sanitizer & DSP Studio • 5 Gratis Credits'
                  : 'Audio Metadata Sanitizer & DSP Studio • 5 Free Credits'}
              </span>
            </div>
          </StaggerItem>

          <StaggerItem>
            <h1 className="landing-title">
              {isNl ? (
                <>
                  Bevrijd je muziek van{' '}
                  <span className="text-highlight">verborgen AI-tags</span>.
                </>
              ) : (
                <>
                  Free your music from{' '}
                  <span className="text-highlight">hidden AI tags</span>.
                </>
              )}
            </h1>
          </StaggerItem>

          <StaggerItem>
            <p className="landing-subtitle">
              {isNl
                ? 'Verwijder Suno- en Udio-watermarks, zuiver verborgen bron-URL’s (WOAS), detecteer automatisch BPM en toonsoort en bewaar al je bit-perfecte masters veilig in je eigen Untagged bibliotheek.'
                : 'Strip Suno and Udio watermarks, sanitize hidden source URLs (WOAS), detect BPM & musical key automatically, and keep all your bit-perfect masters safe in your personal Untagged library.'}
            </p>
          </StaggerItem>

          <StaggerItem className="w-full">
            <div className="landing-hero-actions">
              {isAuthenticated ? (
                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  transition={snappySpring}
                  className="landing-primary-btn"
                  onClick={onOpenApp}
                >
                  <Zap size={17} />
                  <span>{isNl ? 'Open jouw Studio Dashboard' : 'Open your Studio Dashboard'}</span>
                  <ArrowRight size={17} />
                </motion.button>
              ) : (
                <>
                  <motion.button
                    type="button"
                    whileHover={{ y: -2, scale: 1.01 }}
                    whileTap={{ scale: 0.97 }}
                    transition={snappySpring}
                    className="landing-primary-btn"
                    onClick={goRegister}
                  >
                    <UserPlus size={17} />
                    <span>
                      {isNl ? 'Gratis Registreren (+5 Credits)' : 'Register Free (+5 Credits)'}
                    </span>
                    <ArrowRight size={17} />
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    transition={snappySpring}
                    className="landing-secondary-btn"
                    onClick={goLogin}
                  >
                    <LogIn size={16} />
                    <span>{isNl ? 'Inloggen' : 'Sign in'}</span>
                  </motion.button>
                </>
              )}

              <motion.a
                href="#showcase"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={snappySpring}
                className="landing-secondary-btn"
              >
                <span>{isNl ? 'Voor & Na demo' : 'Before & After'}</span>
                <ChevronDown size={16} />
              </motion.a>
            </div>
          </StaggerItem>

          <StaggerItem className="w-full">
            <div className="landing-trust-bar">
              <div className="trust-item">
                <ShieldCheck size={15} className="text-mint" />
                <span>{isNl ? '5 Gratis Credits' : '5 Free Credits'}</span>
              </div>
              <div className="trust-item">
                <Check size={15} className="text-mint" />
                <span>{isNl ? 'Zero Re-encoding (Bit-perfect)' : 'Zero Re-encoding (Bit-perfect)'}</span>
              </div>
              <div className="trust-item">
                <Cpu size={15} className="text-mint" />
                <span>{isNl ? 'BPM & Camelot Key' : 'BPM & Camelot Key'}</span>
              </div>
              <div className="trust-item">
                <Layers size={15} className="text-mint" />
                <span>{isNl ? 'Untagged Cloud Archief' : 'Untagged Cloud Vault'}</span>
              </div>
            </div>
          </StaggerItem>

          {/* ── Drag & Drop Quick Launcher ── */}
          <StaggerItem className="w-full flex justify-center">
            <TiltSurface
              maxTilt={3}
              className={`landing-dropzone ${dragOver ? 'is-dragover' : ''}`}
              onClick={isAuthenticated ? onOpenApp : goLogin}
            >
              <div
                className="dropzone-inner"
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <motion.div
                  className="dropzone-icon"
                  animate={dragOver ? { scale: 1.1, rotate: -4 } : { scale: 1, rotate: 0 }}
                  transition={snappySpring}
                >
                  <UploadCloud size={24} />
                </motion.div>

                <div className="dropzone-text">
                  <h3>
                    {isNl
                      ? 'Sleep een MP3 of WAV direct hierheen'
                      : 'Drop an MP3 or WAV directly here'}
                  </h3>
                  <p>
                    {isNl
                      ? 'Start direct in het beveiligde Studio Dashboard • Tot 100 MB per master'
                      : 'Launch directly in the protected Studio Dashboard • Up to 100 MB per master'}
                  </p>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  className="dropzone-btn"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (isAuthenticated) onOpenApp()
                    else goRegister()
                  }}
                >
                  {isAuthenticated
                    ? isNl
                      ? 'Open Studio'
                      : 'Open Studio'
                    : isNl
                      ? 'Start (+5 Credits)'
                      : 'Start (+5 Credits)'}
                </motion.button>
              </div>
            </TiltSurface>
          </StaggerItem>
        </StaggerGroup>
      </section>

      {/* ── Interactive Before & After Showcase ── */}
      <section id="showcase" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">{isNl ? 'INTERACTIEVE DEMO' : 'INTERACTIVE DEMO'}</span>
          <h2>
            {isNl
              ? 'Wat gebeurt er echt onder de motorkap?'
              : 'What really happens under the hood?'}
          </h2>
          <p>
            {isNl
              ? 'Wissel tussen een ruwe AI-generatie en een ge-untaggede studio master om het verschil op byte-niveau te zien.'
              : 'Toggle between a raw AI generation and an untagged studio master to inspect the byte-level difference.'}
          </p>
        </Reveal>

        <Reveal delay={0.08}>
          <div className="showcase-card">
            <div className="showcase-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'dirty'}
                className={`showcase-tab ${activeTab === 'dirty' ? 'active is-dirty' : ''}`}
                onClick={() => setActiveTab('dirty')}
              >
                {activeTab === 'dirty' && (
                  <motion.span
                    layoutId="showcaseTabPill"
                    className="showcase-tab-pill is-dirty"
                    transition={snappySpring}
                  />
                )}
                <span className="showcase-tab-content">
                  <span className="tab-indicator is-dirty" />
                  <span>
                    {isNl ? '1. Originele AI-track (Suno / Udio)' : '1. Original AI Track (Suno / Udio)'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'clean'}
                className={`showcase-tab ${activeTab === 'clean' ? 'active is-clean' : ''}`}
                onClick={() => setActiveTab('clean')}
              >
                {activeTab === 'clean' && (
                  <motion.span
                    layoutId="showcaseTabPill"
                    className="showcase-tab-pill is-clean"
                    transition={snappySpring}
                  />
                )}
                <span className="showcase-tab-content">
                  <span className="tab-indicator is-clean" />
                  <span>
                    {isNl ? '2. untag Opgeschoonde Master' : '2. untag Cleaned Master'}
                  </span>
                </span>
              </button>
            </div>

            <div className="showcase-body">
              <AnimatePresence mode="wait">
                {activeTab === 'dirty' ? (
                  <motion.div
                    key="dirty-pane"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="showcase-pane"
                  >
                    <div className="pane-header dirty-header">
                      <div className="pane-title">
                        <FileAudio2 size={18} />
                        <span>Neon_Dreams_v2_generation_raw.mp3</span>
                      </div>
                      <span className="pane-tag status-danger">
                        {isNl ? '3 Verborgen AI-tags gedetecteerd' : '3 Hidden AI tags detected'}
                      </span>
                    </div>

                    <div className="tag-table">
                      <div className="tag-row row-danger">
                        <div className="tag-id"><code>COMM</code></div>
                        <div className="tag-label">Comment</div>
                        <div className="tag-value">
                          <span>Made with Suno 2026-10-03 id=c810d794-0e31-419b-a3d8</span>
                          <span className="tag-badge badge-danger">AI Watermark</span>
                        </div>
                      </div>

                      <div className="tag-row row-danger">
                        <div className="tag-id"><code>WOAS</code></div>
                        <div className="tag-label">Official audio source</div>
                        <div className="tag-value">
                          <span>https://suno.com/song/c810d794-0e31-419b-a3d8</span>
                          <span className="tag-badge badge-warning">
                            {isNl ? 'Verborgen bron-URL' : 'Hidden source URL'}
                          </span>
                        </div>
                      </div>

                      <div className="tag-row row-danger">
                        <div className="tag-id"><code>PRIV</code></div>
                        <div className="tag-label">Private data</div>
                        <div className="tag-value">
                          <span>X-Algorithmic-Signature: 0x8F94A2B019E... (324 bytes)</span>
                          <span className="tag-badge badge-danger">Tracking signature</span>
                        </div>
                      </div>

                      <div className="tag-row">
                        <div className="tag-id"><code>TIT2</code></div>
                        <div className="tag-label">Title</div>
                        <div className="tag-value">Neon Dreams [dirty raw]</div>
                      </div>

                      <div className="tag-row row-missing">
                        <div className="tag-id"><code>TBPM</code></div>
                        <div className="tag-label">BPM</div>
                        <div className="tag-value text-muted">
                          <em>{isNl ? 'Geen BPM aanwezig' : 'No BPM present'}</em>
                        </div>
                      </div>

                      <div className="tag-row row-missing">
                        <div className="tag-id"><code>TKEY</code></div>
                        <div className="tag-label">Initial Key</div>
                        <div className="tag-value text-muted">
                          <em>{isNl ? 'Geen toonsoort / Camelot aanwezig' : 'No key / Camelot present'}</em>
                        </div>
                      </div>
                    </div>

                    <div className="pane-footer">
                      <p className="footer-warning">
                        {isNl
                          ? 'Distributeurs (DistroKid, TuneCore) en DJ-software kunnen deze AI-watermarks en interne generatie-IDs uitlezen.'
                          : 'Distributors (DistroKid, TuneCore) and DJ pools can detect these unstripped generation tags and internal IDs.'}
                      </p>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        className="soft-button"
                        onClick={() => setActiveTab('clean')}
                      >
                        <span>
                          {isNl ? 'Bekijk opgeschoond resultaat →' : 'See cleaned output →'}
                        </span>
                      </motion.button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="clean-pane"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="showcase-pane"
                  >
                    <div className="pane-header clean-header">
                      <div className="pane-title">
                        <FileAudio2 size={18} className="text-mint" />
                        <span>Neon_Dreams_Master.mp3</span>
                      </div>
                      <span className="pane-tag status-success">
                        <Check size={13} />
                        {isNl ? '100% Schoon • Bit-perfect' : '100% Clean • Bit-perfect'}
                      </span>
                    </div>

                    <div className="tag-table">
                      <div className="tag-row row-success">
                        <div className="tag-id"><code>TBPM</code></div>
                        <div className="tag-label">BPM</div>
                        <div className="tag-value">
                          <b>124 BPM</b>
                          <span className="tag-badge badge-mint">untag DSP Engine</span>
                        </div>
                      </div>

                      <div className="tag-row row-success">
                        <div className="tag-id"><code>TKEY</code></div>
                        <div className="tag-label">Initial Key</div>
                        <div className="tag-value">
                          <b>Am (8A)</b>
                          <span className="tag-badge badge-mint">Camelot Wheel</span>
                        </div>
                      </div>

                      <div className="tag-row">
                        <div className="tag-id"><code>TIT2</code></div>
                        <div className="tag-label">Title</div>
                        <div className="tag-value">Neon Dreams</div>
                      </div>

                      <div className="tag-row">
                        <div className="tag-id"><code>TPE1</code></div>
                        <div className="tag-label">Artist</div>
                        <div className="tag-value">Jamal Drenthe</div>
                      </div>

                      <div className="tag-row">
                        <div className="tag-id"><code>WOAS</code></div>
                        <div className="tag-label">Audio source URL</div>
                        <div className="tag-value">
                          <span>https://www.jamaldrenthe.com</span>
                          <span className="tag-badge badge-mint">
                            {isNl ? 'Vervangen' : 'Replaced'}
                          </span>
                        </div>
                      </div>

                      <div className="tag-row">
                        <div className="tag-id"><code>COMM</code></div>
                        <div className="tag-label">Comment</div>
                        <div className="tag-value">Produced by Jamal Drenthe</div>
                      </div>
                    </div>

                    <div className="pane-footer">
                      <p className="footer-success">
                        ✓{' '}
                        {isNl
                          ? 'Alle Suno-tags, PRIV signatures en tracking metadata zijn verwijderd. De audiodata is exact bit-voor-bit identiek gebleven.'
                          : 'All Suno tags, PRIV signatures, and tracking URLs have been eliminated. Audio streams remain 100% bit-for-bit intact.'}
                      </p>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        className="primary-button"
                        onClick={onOpenApp}
                      >
                        <Zap size={15} />
                        <span>
                          {isNl ? 'Probeer met je eigen track' : 'Try on your own track'}
                        </span>
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── Feature Bento Grid (Mobile 1-col -> Tablet 2-col -> Desktop 3-col) ── */}
      <section id="features" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">{isNl ? 'KRACHTIGE FEATURES' : 'CORE CAPABILITIES'}</span>
          <h2>
            {isNl ? 'Waarom producers en creators untag kiezen' : 'Why producers and creators choose untag'}
          </h2>
          <p>
            {isNl
              ? 'Gebouwd voor de hoogste audio-integriteit, vloeiend op mobiel, tablet en studio-desktop.'
              : 'Engineered for absolute audio integrity, responsive across mobile, tablet, and studio desktop.'}
          </p>
        </Reveal>

        <StaggerGroup className="bento-grid">
          <StaggerItem className="bento-span-wide">
            <TiltSurface className="bento-card h-full">
              <div>
                <div className="card-icon-wrap">
                  <AudioLines size={24} className="text-mint" />
                </div>
                <h3>{isNl ? 'Zero Re-encoding: 1:1 Bit-Perfect Audio' : 'Zero Re-encoding: 1:1 Bit-Perfect Audio'}</h3>
                <p>
                  {isNl
                    ? 'Conventionele audiosoftware decodeert het geluid en codeert het opnieuw bij het opslaan, wat leidt tot verlies van transiënten en compressie-artefacten. untag raakt het audiosignaal nooit aan; alleen de ID3v2.4 en RIFF header-containers worden op byte-niveau herschreven.'
                    : 'Most converters decode and re-encode the audio stream on export, causing transient loss and compression artifacts. untag leaves the audio payload untouched, reconstructing only the ID3v2.4 and RIFF chunk headers in pure bytes.'}
                </p>
              </div>
              <div className="card-badge-row">
                <span className="feature-pill">MP3 Layer-3</span>
                <span className="feature-pill">Broadcast WAV</span>
                <span className="feature-pill">PCM / IEEE Float</span>
                <span className="feature-pill">0% Degradatie</span>
              </div>
            </TiltSurface>
          </StaggerItem>

          <StaggerItem>
            <TiltSurface className="bento-card h-full">
              <div>
                <div className="card-icon-wrap">
                  <Cpu size={24} className="text-mint" />
                </div>
                <h3>untag Audio Intelligence</h3>
                <p>
                  {isNl
                    ? 'Aangedreven door onze eigen in-browser DSP-engine in WebAssembly. Detecteert realtime BPM, harmonische toonsoort (Camelot) en dansbaarheid in een geïsoleerde Web Worker.'
                    : 'Powered by our proprietary in-browser DSP engine running in WebAssembly. Real-time BPM, harmonic key (Camelot), and danceability detection inside an isolated Web Worker.'}
                </p>
              </div>
              <div className="card-badge-row">
                <span className="feature-pill">Camelot Wheel</span>
                <span className="feature-pill">Beat Tracking</span>
                <span className="feature-pill">Harmonic Key</span>
              </div>
            </TiltSurface>
          </StaggerItem>

          <StaggerItem>
            <TiltSurface className="bento-card h-full">
              <div>
                <div className="card-icon-wrap">
                  <Lock size={24} className="text-mint" />
                </div>
                <h3>{isNl ? 'Privé Studio & Cloud Kluis' : 'Private Studio & Cloud Vault'}</h3>
                <p>
                  {isNl
                    ? 'Analyse en opschoning gebeuren lokaal op je apparaat. Al je ge-untaggede tracks staan overzichtelijk klaar in jouw beveiligde persoonlijke bibliotheek.'
                    : 'Analysis and scrubbing happen locally on your device. Every untagged master is neatly archived in your encrypted personal library.'}
                </p>
              </div>
              <div className="card-badge-row">
                <span className="feature-pill">In-Browser Worker</span>
                <span className="feature-pill">Private Vault</span>
                <span className="feature-pill">Audio Preview</span>
              </div>
            </TiltSurface>
          </StaggerItem>

          <StaggerItem>
            <TiltSurface className="bento-card h-full">
              <div>
                <div className="card-icon-wrap">
                  <Radio size={24} className="text-mint" />
                </div>
                <h3>{isNl ? 'WOAS & Bron-URL Sanitizer' : 'WOAS & Source URL Sanitizer'}</h3>
                <p>
                  {isNl
                    ? 'AI-tools schrijven verborgen WOAS-frames met de generatielink van hun server. untag herkent dit direct en vervangt deze door jouw eigen artiesten-URL.'
                    : 'AI platforms inject hidden WOAS frames pointing to their internal generation URLs. untag surfaces this and replaces it cleanly with your own release URL.'}
                </p>
              </div>
              <div className="card-badge-row">
                <span className="feature-pill">WOAS / WOAR</span>
                <span className="feature-pill">COMM Sanitizer</span>
                <span className="feature-pill">APEv2 & Lyrics3</span>
              </div>
            </TiltSurface>
          </StaggerItem>

          <StaggerItem className="bento-span-wide">
            <TiltSurface className="bento-card h-full">
              <div>
                <div className="card-icon-wrap">
                  <FolderArchive size={24} className="text-mint" />
                </div>
                <h3>
                  {isNl
                    ? 'Batchverwerking & 1-Klik ZIP Export'
                    : 'Batch Processing & 1-Click ZIP Export'}
                </h3>
                <p>
                  {isNl
                    ? 'Laad meerdere tracks tegelijk in. Pas gedeelde album- en rechteninformatie met één druk op de knop toe en download je volledige selectie gebundeld als razendsnelle ZIP.'
                    : 'Load entire EPs or albums at once. Apply shared rights metadata across every track with one tap and export your session as a high-speed ZIP archive.'}
                </p>
              </div>
              <div className="card-badge-row">
                <span className="feature-pill">Multi-file Queue</span>
                <span className="feature-pill">Shared Tag Sync</span>
                <span className="feature-pill">Instant ZIP</span>
              </div>
            </TiltSurface>
          </StaggerItem>
        </StaggerGroup>
      </section>

      {/* ── How It Works (3 Steps) ── */}
      <section id="how-it-works" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">{isNl ? 'WERKWIJZE' : 'WORKFLOW'}</span>
          <h2>{isNl ? 'In 3 vloeiende stappen' : 'In 3 effortless steps'}</h2>
          <p>
            {isNl
              ? 'Ontworpen voor snelheid op elk scherm — van iPhone tot studio-monitor.'
              : 'Designed for speed on every screen — from iPhone to studio display.'}
          </p>
        </Reveal>

        <StaggerGroup className="steps-grid">
          {[
            {
              num: '01',
              title: isNl ? 'Laad je audio' : 'Load your audio',
              desc: isNl
                ? 'Kies of sleep één of meerdere MP3- of WAV-bestanden in de Studio. De binaire containers worden direct uitgelezen.'
                : 'Select or drop single or multiple MP3 or WAV files into the Studio. Binary containers are parsed in milliseconds.',
            },
            {
              num: '02',
              title: isNl ? 'Inspecteer & Analyseer' : 'Inspect & Analyze',
              desc: isNl
                ? 'Zie direct welke AI-watermarks en bronlinks aanwezig zijn terwijl de DSP-engine automatisch BPM en Camelot Key berekent.'
                : 'Spot embedded AI watermarks and source links immediately while the DSP engine computes exact BPM and Camelot Key.',
            },
            {
              num: '03',
              title: isNl ? 'Untag & Bewaar' : 'Untag & Archive',
              desc: isNl
                ? 'Met één klik zijn alle trackingtags gewist en staat je bit-perfecte master veilig klaar in je Untagged bibliotheek.'
                : 'One tap purges all tracking markers and archives your bit-perfect master directly to your Untagged library.',
            },
          ].map((step) => (
            <StaggerItem key={step.num}>
              <TiltSurface maxTilt={3.5} className="step-card h-full">
                <div className="step-number">{step.num}</div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </TiltSurface>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      {/* ── untag DSP Engine Deep Dive ── */}
      <section id="engine" className="landing-section">
        <Reveal className="engine-shell">
          <div className="engine-grid">
            <div className="engine-copy">
              <span className="section-kicker">
                {isNl ? 'AUDIO INTELLIGENCE' : 'AUDIO INTELLIGENCE'}
              </span>
              <h2>untag In-Browser DSP Engine</h2>
              <p>
                {isNl
                  ? 'Onze high-performance audio-engine draait gecompileerd in WebAssembly voor directe tempo-, harmonie- en groovemetingen zonder wachttijden.'
                  : 'Our high-performance audio engine runs compiled in WebAssembly for instant tempo, harmonic, and groove analysis with zero upload latency.'}
              </p>

              <div className="engine-points">
                <div className="engine-point">
                  <div className="point-icon"><Check size={16} /></div>
                  <div>
                    <h4>{isNl ? 'Multi-feature Beat Tracking' : 'Multi-feature Beat Tracking'}</h4>
                    <p>
                      {isNl
                        ? 'Analyseert het actieve middensegment van je track en filtert stille introducties automatisch uit.'
                        : 'Computes precise tempo across active track segments, automatically skipping ambient intros.'}
                    </p>
                  </div>
                </div>

                <div className="engine-point">
                  <div className="point-icon"><Check size={16} /></div>
                  <div>
                    <h4>{isNl ? 'EDMA Harmonische Toonsoort & Camelot' : 'EDMA Harmonic Key & Camelot'}</h4>
                    <p>
                      {isNl
                        ? 'Nauwkeurige chromagrammen mappen automatisch naar standaard notatie én het Camelot-wiel (bijv. 8A / Am).'
                        : 'High-resolution chromagrams map directly to standard notation and the Camelot wheel (e.g. 8A / Am).'}
                    </p>
                  </div>
                </div>

                <div className="engine-point">
                  <div className="point-icon"><Check size={16} /></div>
                  <div>
                    <h4>{isNl ? 'Zero-Copy Web Worker Threads' : 'Zero-Copy Web Worker Threads'}</h4>
                    <p>
                      {isNl
                        ? 'Alle berekeningen draaien op een aparte achtergrond-thread zodat animaties op 60/120fps blijven lopen.'
                        : 'Calculations run on dedicated background threads so UI motion stays locked at 60/120fps.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="engine-graphic">
              <TiltSurface maxTilt={5} className="wasm-card">
                <div className="wasm-card-top">
                  <div className="wasm-card-status">
                    <span className="wasm-status-dot" />
                    <span className="wasm-card-title">untag DSP Worker (WASM)</span>
                  </div>
                  <SonicWaveBars bars={6} />
                </div>

                <div className="wasm-metrics">
                  <div className="metric-box">
                    <span className="metric-label">DETECTED TEMPO</span>
                    <span className="metric-value">
                      124 <small>BPM</small>
                    </span>
                    <span className="metric-sub">Confidence: 98%</span>
                  </div>
                  <div className="metric-box">
                    <span className="metric-label">CAMELOT KEY</span>
                    <span className="metric-value">
                      8A <small>(Am)</small>
                    </span>
                    <span className="metric-sub">Profile: EDMA</span>
                  </div>
                  <div className="metric-box">
                    <span className="metric-label">DANCEABILITY</span>
                    <span className="metric-value">84%</span>
                    <span className="metric-sub">Groove Index: High</span>
                  </div>
                  <div className="metric-box">
                    <span className="metric-label">ZERO-COPY</span>
                    <span className="metric-value">
                      0.12 <small>sec</small>
                    </span>
                    <span className="metric-sub">Float32 Buffer</span>
                  </div>
                </div>
              </TiltSurface>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── Comparison Table ── */}
      <section id="comparison" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">{isNl ? 'WAAROM UNTAG' : 'WHY UNTAG'}</span>
          <h2>
            {isNl ? 'Vergelijk untag met traditionele tools' : 'Compare untag with legacy software'}
          </h2>
          <p>
            {isNl
              ? 'Speciaal ontworpen voor hedendaagse hybride muziekproducers.'
              : 'Purpose-built for modern hybrid music producers.'}
          </p>
        </Reveal>

        <Reveal delay={0.06}>
          <div className="table-responsive-card">
            <div className="table-responsive">
              <table className="comparison-table">
                <thead>
                  <tr>
                    <th>{isNl ? 'Functionaliteit' : 'Feature'}</th>
                    <th className="highlight-col">untag.</th>
                    <th>{isNl ? 'Desktop Taggers' : 'Desktop Taggers'}</th>
                    <th>{isNl ? 'Online Converters' : 'Online Converters'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>
                        {isNl ? 'Zero Re-encoding (Bit-perfect)' : 'Zero Re-encoding (Bit-perfect)'}
                      </strong>
                    </td>
                    <td className="highlight-col">
                      <Check size={16} className="text-mint mx-auto" />
                    </td>
                    <td>
                      <Check size={16} className="text-mint mx-auto" />
                    </td>
                    <td className="text-danger">
                      ✗ {isNl ? 'Vaak gehercomprimeerd' : 'Often re-compressed'}
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <strong>
                        {isNl ? 'AI Watermark Detectie (Suno/Udio)' : 'AI Watermark Detection (Suno/Udio)'}
                      </strong>
                    </td>
                    <td className="highlight-col">
                      <Check size={16} className="text-mint mx-auto" />
                    </td>
                    <td className="text-muted">✗ {isNl ? 'Handmatig zoeken' : 'Manual search'}</td>
                    <td className="text-danger">✗</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>
                        {isNl ? 'Realtime BPM & Camelot Key (DSP)' : 'Realtime BPM & Camelot Key (DSP)'}
                      </strong>
                    </td>
                    <td className="highlight-col">
                      <Check size={16} className="text-mint mx-auto" />
                    </td>
                    <td className="text-muted">✗ {isNl ? 'Niet inbegrepen' : 'Not included'}</td>
                    <td className="text-danger">✗</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>
                        {isNl ? 'WOAS & Bron-URL Sanitizer' : 'WOAS & Source URL Sanitizer'}
                      </strong>
                    </td>
                    <td className="highlight-col">
                      <Check size={16} className="text-mint mx-auto" />
                    </td>
                    <td className="text-muted">✗ {isNl ? 'Handmatig' : 'Manual'}</td>
                    <td className="text-danger">✗</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>
                        {isNl ? 'Werkt op Mobiel, Tablet & Desktop' : 'Works on Mobile, Tablet & Desktop'}
                      </strong>
                    </td>
                    <td className="highlight-col">
                      <Check size={16} className="text-mint mx-auto" />
                    </td>
                    <td className="text-muted">✗ {isNl ? 'Alleen desktop' : 'Desktop only'}</td>
                    <td>
                      <Check size={16} className="text-mint mx-auto" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── Interactive FAQ Accordion with Framer Motion CollapsePanel ── */}
      <section id="faq" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">FAQ</span>
          <h2>{isNl ? 'Veelgestelde vragen' : 'Frequently Asked Questions'}</h2>
          <p>
            {isNl
              ? 'Alles wat je moet weten over metadata, audio-integriteit en privacy.'
              : 'Everything you need to know regarding audio containers, integrity, and privacy.'}
          </p>
        </Reveal>

        <StaggerGroup className="faq-list">
          {faqItems.map((item, idx) => {
            const isOpen = openFaq === idx
            return (
              <StaggerItem key={idx}>
                <div className={`faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="faq-question"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <motion.span
                      animate={{ rotate: isOpen ? 180 : 0 }}
                      transition={studioSpring}
                      className="faq-chevron-wrap"
                    >
                      <ChevronDown size={18} className="faq-chevron" />
                    </motion.span>
                  </button>

                  <CollapsePanel isOpen={isOpen}>
                    <div className="faq-answer">
                      <p>{item.a}</p>
                    </div>
                  </CollapsePanel>
                </div>
              </StaggerItem>
            )
          })}
        </StaggerGroup>
      </section>

      {/* ── Big Call To Action Banner ── */}
      <section className="landing-cta-banner">
        <Reveal>
          <TiltSurface maxTilt={2.5} className="cta-banner-content">
            <div className="banner-badge">
              <ShieldCheck size={14} />
              <span>
                {isNl ? '5 Gratis Credits bij aanmelding' : '5 Free Credits on sign-up'}
              </span>
            </div>
            <h2>
              {isNl
                ? 'Klaar om je masters professioneel op te schonen?'
                : 'Ready to professionally clean your masters?'}
            </h2>
            <p>
              {isNl
                ? 'Maak gratis een account aan, ontvang direct 5 credits en beheer je volledige opgeschoonde catalogus op mobiel, tablet en desktop.'
                : 'Create your free account, receive 5 instant credits, and manage your cleaned catalog seamlessly across mobile, tablet, and desktop.'}
            </p>
            <div className="banner-actions">
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.97 }}
                transition={snappySpring}
                className="landing-primary-btn"
                onClick={isAuthenticated ? onOpenApp : goRegister}
              >
                <Zap size={18} />
                <span>
                  {isAuthenticated
                    ? isNl
                      ? 'Open Studio Dashboard'
                      : 'Open Studio Dashboard'
                    : isNl
                      ? 'Gratis Registreren (+5 Credits)'
                      : 'Register Free (+5 Credits)'}
                </span>
                <ArrowRight size={18} />
              </motion.button>
            </div>
          </TiltSurface>
        </Reveal>
      </section>

      {/* ── Footer ── */}
      <footer className="landing-footer">
        <div className="footer-top">
          <div className="footer-brand-block">
            <a href="#hero" className="brand">
              <img src={logo} className="brand-mark" alt="JD" />
              <span className="brand-word">
                untag<span className="brand-period">.</span>
              </span>
            </a>
            <p className="footer-tagline">
              {isNl
                ? 'Bit-perfect audio metadata sanitizer & DSP audio intelligence.'
                : 'Bit-perfect audio metadata sanitizer & DSP audio intelligence.'}
            </p>
          </div>

          <div className="footer-nav-col">
            <h4>{isNl ? 'Navigatie' : 'Navigation'}</h4>
            <a href="#features">{isNl ? 'Mogelijkheden' : 'Features'}</a>
            <a href="#showcase">{isNl ? 'Voor & Na Demo' : 'Before & After'}</a>
            <a href="#engine">DSP Engine</a>
            <a href="#faq">FAQ</a>
            <button type="button" className="footer-link-btn" onClick={onOpenApp}>
              {isNl ? 'Studio Dashboard' : 'Studio Dashboard'}
            </button>
          </div>

          <div className="footer-nav-col">
            <h4>Jamal Drenthe</h4>
            <a href="https://www.jamaldrenthe.com" target="_blank" rel="noreferrer">
              jamaldrenthe.com
            </a>
            <a href="https://github.com/JamalDrenthe/untag" target="_blank" rel="noreferrer">
              GitHub Repository
            </a>
            <span className="footer-badge">
              <ShieldCheck size={12} />
              {isNl ? '100% Bit-Perfect & Veilig' : '100% Bit-Perfect & Secure'}
            </span>
          </div>
        </div>

        <div className="footer-bottom">
          <p>
            © {new Date().getFullYear()} Jamal Drenthe.{' '}
            {isNl ? 'Alle rechten voorbehouden.' : 'All rights reserved.'}
          </p>
          <p className="footer-privacy-note">
            <span className="privacy-dot" />
            {isNl
              ? 'Binaire verwerking in browsergeheugen • Privé opslag per account.'
              : 'In-memory binary processing • Private per-account vault.'}
          </p>
        </div>
      </footer>
    </div>
  )
}
