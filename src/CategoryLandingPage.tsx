import { useState } from 'react'
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  FileCheck2,
  FileImage,
  FileText,
  Film,
  FolderArchive,
  Layers,
  Lock,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react'
import type { User } from 'firebase/auth'
import type { Language } from './translations'
import type { LandingCategory } from './PortalHomePage'
import type { AccountStorageStats } from './lib/untag/account'
import { HamburgerDrawer, HamburgerTrigger } from './components/HamburgerMenu'
import { UniversalStudio, type UniversalSavedAssetPayload } from './components/UniversalStudio'
import {
  CollapsePanel,
  Reveal,
  StaggerGroup,
  StaggerItem,
  TiltSurface,
  snappySpring,
  studioSpring,
} from './components/MotionPrimitives'

interface CategoryLandingPageProps {
  category: 'beeld' | 'zip'
  language: Language
  theme: 'dark' | 'light'
  onSwitchLanguage: (lang: Language) => void
  onSwitchTheme: (theme: 'dark' | 'light') => void
  onGoPortal: () => void
  onSelectCategory: (category: LandingCategory) => void
  onOpenApp: () => void
  onLogin?: () => void
  onRegister?: () => void
  isAuthenticated?: boolean
  user?: User | null
  storageStats?: AccountStorageStats
  onAssetSaved?: (payload: UniversalSavedAssetPayload) => void
  onOpenLibrary?: () => void
}

interface TagRowItem {
  id: string
  label: string
  value: string
  badge?: string
  variant?: 'danger' | 'warning' | 'success' | 'missing'
}

export function CategoryLandingPage({
  category,
  language,
  theme,
  onSwitchLanguage,
  onSwitchTheme,
  onGoPortal,
  onSelectCategory,
  onOpenApp,
  onLogin,
  onRegister,
  isAuthenticated,
  user,
  storageStats,
  onAssetSaved,
  onOpenLibrary,
}: CategoryLandingPageProps) {
  const [activeTab, setActiveTab] = useState<'dirty' | 'clean'>('dirty')
  const [openFaq, setOpenFaq] = useState<number | null>(0)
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
  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const isBeeld = category === 'beeld'

  const content = isBeeld
    ? {
        badgeText: 'JPG · PNG · PDF · MP4',
        titleMain: isNl ? 'Bevrijd beeld en documenten van ' : 'Free visual media and PDFs from ',
        titleHighlight: isNl ? 'verborgen EXIF, GPS en tracking' : 'hidden EXIF, GPS, and tracking',
        subtitle: isNl
          ? 'Verwijder onzichtbare GPS-coördinaten, cameraserienummers, Photoshop-historie, PDF-auteursinformatie en MP4 QuickTime-atoms zonder enig pixel- of kwaliteitsverlies.'
          : 'Strip invisible GPS coordinates, camera serial numbers, XMP edit history, PDF author metadata, and MP4 QuickTime atoms with zero re-encoding.',
        trustItems: isNl
          ? ['JPG & PNG Lossless', 'PDF Info & XMP Strip', 'MP4 / MOV Atom Cleaner', '100% Privacy in Browser']
          : ['JPG & PNG Lossless', 'PDF Info & XMP Strip', 'MP4 / MOV Atom Cleaner', '100% In-Browser Privacy'],
        dirtyTabLabel: isNl ? '1. Origineel bestand (Met metadata)' : '1. Original File (With metadata)',
        cleanTabLabel: isNl ? '2. untag Opgeschoond Beeld' : '2. untag Cleaned Asset',
        dirtyFilename: 'Studio_Shoot_Campaign_Final.jpg / .pdf / .mp4',
        cleanFilename: 'Campaign_Final_Clean.jpg / .pdf / .mp4',
        dirtyStatus: isNl ? '4 Privacy- en trackingvelden gevonden' : '4 Privacy & tracking markers found',
        cleanStatus: isNl ? '100% Schoon · Lossless' : '100% Clean · Lossless',
        dirtyRows: [
          {
            id: 'EXIF:GPS',
            label: isNl ? 'GPS Locatie' : 'GPS Location',
            value: '52° 22\' 26.4" N, 4° 54\' 15.1" E (Studio)',
            badge: isNl ? 'Locatie-lek' : 'Location leak',
            variant: 'danger',
          },
          {
            id: 'EXIF:DEV',
            label: isNl ? 'Camera & Serienr' : 'Camera & Serial',
            value: 'Sony ILCE-7SM3 · Serial #0491827 · Lens FE 24-70mm',
            badge: isNl ? 'Apparaat ID' : 'Device ID',
            variant: 'danger',
          },
          {
            id: 'PDF:XMP',
            label: isNl ? 'PDF / XMP Historie' : 'PDF / XMP History',
            value: 'Creator: Adobe Acrobat · User: j.producer · UUID: 8a91f3...',
            badge: isNl ? 'Interne data' : 'Internal data',
            variant: 'warning',
          },
          {
            id: 'MP4:MOOV',
            label: isNl ? 'MP4 Tracking Atom' : 'MP4 Tracking Atom',
            value: 'udta / meta / ©swr: Lavf60.3.100 · Make/Model tag',
            badge: 'QuickTime Tag',
            variant: 'danger',
          },
        ] as TagRowItem[],
        cleanRows: [
          {
            id: 'EXIF:GPS',
            label: isNl ? 'GPS Locatie' : 'GPS Location',
            value: isNl ? 'Volledig verwijderd (0 bytes)' : 'Completely stripped (0 bytes)',
            badge: isNl ? 'Gewist' : 'Removed',
            variant: 'success',
          },
          {
            id: 'EXIF:DEV',
            label: isNl ? 'Camera & Serienr' : 'Camera & Serial',
            value: isNl ? 'Apparaat- en lensgegevens gestript' : 'Device and lens identifiers stripped',
            badge: isNl ? 'Gewist' : 'Removed',
            variant: 'success',
          },
          {
            id: 'COLOR',
            label: isNl ? 'Kleurprofiel (ICC)' : 'Color Profile (ICC)',
            value: 'sRGB IEC61966-2.1 (Display-ready intact)',
            badge: isNl ? 'Behouden' : 'Preserved',
            variant: 'success',
          },
          {
            id: 'STREAM',
            label: isNl ? 'Pixels & Videoframes' : 'Pixels & Video Frames',
            value: isNl ? '1:1 Bit-identiek (Geen hercompressie)' : '1:1 Bit-identical (Zero re-compression)',
            badge: 'Lossless',
            variant: 'success',
          },
        ] as TagRowItem[],
        dirtyFooter: isNl
          ? 'Gepubliceerde foto’s, PDF-facturen en MP4-reels lekken vaak exacte adressen, gebruikersnamen en bewerkingssoftware.'
          : 'Published images, PDF decks, and MP4 reels frequently leak exact locations, local usernames, and software IDs.',
        cleanFooter: isNl
          ? 'Alle EXIF, GPS, XMP, PDF-producenten en MP4 tracking-atoms zijn verwijderd zonder de beeldkwaliteit opnieuw te comprimeren.'
          : 'All EXIF, GPS, XMP, PDF producer fields, and MP4 tracking atoms are stripped without re-compressing image or video frames.',
        bento: [
          {
            wide: true,
            icon: FileImage,
            title: isNl ? 'Lossless JPG & PNG Metadata Stripper' : 'Lossless JPG & PNG Metadata Stripper',
            desc: isNl
              ? 'Verwijder APP1-EXIF, GPS-coördinaten, IPTC-bijschriften, verborgen thumbnails en XMP-bewerkingsgeschiedenis direct op segmentniveau. De JPEG-entropie en PNG-IDAT pixels blijven 100% ongewijzigd.'
              : 'Strip APP1-EXIF, GPS coordinates, IPTC captions, embedded thumbnails, and XMP edit history at the container segment level. JPEG entropy and PNG IDAT pixels remain untouched.',
            tags: 'JPG APP1 · PNG tEXt/zTXt · ICC Behoud',
          },
          {
            wide: false,
            icon: FileText,
            title: isNl ? 'PDF Document & XMP Cleaner' : 'PDF Document & XMP Cleaner',
            desc: isNl
              ? 'Wis verborgen auteur-, bedrijfs-, software- en revisievelden uit PDF-contracten, pitchdecks en persmappen voordat je ze verstuurt.'
              : 'Scrub hidden author, company, software producer, and revision streams from PDF contracts, pitch decks, and press kits before sharing.',
            tags: '/Info Dictionary · XMP Metadata · PDF 1.4–2.0',
          },
          {
            wide: false,
            icon: Film,
            title: isNl ? 'MP4 Video Atom Sanitizer' : 'MP4 Video Atom Sanitizer',
            desc: isNl
              ? 'Reinig ISO-BMFF / MP4 containers door udta-, meta- en encoder-atoms te verwijderen terwijl video- en audiotracks bit-perfect blijven.'
              : 'Clean ISO-BMFF / MP4 containers by removing udta, meta, and encoder atoms while leaving video and audio tracks bit-perfect.',
            tags: 'moov / udta · QuickTime Keys · Zero Transcoding',
          },
          {
            wide: true,
            icon: Lock,
            title: isNl ? 'Veilig Delen voor Creators, Studio’s & Teams' : 'Safe Publishing for Creators, Studios & Teams',
            desc: isNl
              ? 'Voorkom dat klanten, platforms of sociale netwerken je thuislocatie, cameraserienummer of werkstationnaam uitlezen uit geüploade media.'
              : 'Prevent clients, platforms, or social networks from extracting your home GPS location, camera serial number, or workstation username.',
            tags: 'Browser-lokaal · Direct Downloaden · Batchklaar',
          },
        ],
        steps: [
          {
            num: '01',
            title: isNl ? 'Selecteer JPG, PNG, PDF of MP4' : 'Select JPG, PNG, PDF, or MP4',
            desc: isNl
              ? 'Sleep je foto’s, documenten of video’s in de Studio. De bestandsstructuur wordt direct lokaal geïnspecteerd.'
              : 'Drop your images, documents, or videos into the Studio. Container structure is inspected locally in milliseconds.',
          },
          {
            num: '02',
            title: isNl ? 'Inspecteer verborgen sporen' : 'Inspect hidden trails',
            desc: isNl
              ? 'Zie direct of er GPS-locaties, apparaat-ID’s, XMP-blokken of software-tags in het bestand verborgen zitten.'
              : 'See immediately whether GPS coordinates, device IDs, XMP blocks, or software tags are hidden inside the file.',
          },
          {
            num: '03',
            title: isNl ? 'Strip zonder kwaliteitsverlies' : 'Strip with zero quality loss',
            desc: isNl
              ? 'Download je schone bestand direct terug, 100% visueel identiek en volledig vrij van privacylekken.'
              : 'Download your sanitized file immediately — 100% visually identical yet completely free of privacy leaks.',
          },
        ],
        faqs: [
          {
            q: isNl
              ? 'Worden mijn foto’s of MP4-video’s opnieuw gecomprimeerd?'
              : 'Are my photos or MP4 videos re-compressed?',
            a: isNl
              ? 'Nee. Net als bij audio verwijdert untag uitsluitend de metadata-segmenten (zoals EXIF/APP1, PNG text chunks, PDF Info/XMP en MP4 udta-atoms). Pixels en videoframes worden niet opnieuw gecodeerd.'
              : 'No. Just like with audio, untag removes only metadata segments (EXIF/APP1, PNG text chunks, PDF Info/XMP, and MP4 udta atoms). Pixels and video frames are never re-encoded.',
          },
          {
            q: isNl
              ? 'Welke metadata zit er standaard in JPG, PNG, PDF en MP4?'
              : 'What metadata is commonly embedded in JPG, PNG, PDF, and MP4?',
            a: isNl
              ? 'Foto’s bevatten vaak exacte GPS-coördinaten, tijdstippen en telefoon/cameramodellen. PNG’s kunnen bewerkingssoftware en prompts opslaan. PDF’s bevatten auteurs- en OS-namen en MP4’s bevatten apparaatlocaties en encoder-tags.'
              : 'Photos often carry exact GPS coordinates, timestamps, and camera models. PNGs can store prompt text and software history. PDFs include author and OS names, while MP4 files store device locations and encoder strings.',
          },
          {
            q: isNl
              ? 'Blijven kleurprofielen zoals sRGB intact?'
              : 'Are color profiles like sRGB preserved?',
            a: isNl
              ? 'Ja, essentiële weergave-informatie zoals afmetingen en ICC-kleurprofielen kunnen behouden blijven zodat je beeld overal exact hetzelfde oogt.'
              : 'Yes, essential rendering data such as dimensions and ICC color profiles remain intact so colors render accurately everywhere.',
          },
        ],
      }
    : {
        badgeText: 'ZIP ARCHIVE SANITIZER',
        titleMain: isNl ? 'Lever brandschone ZIP-archieven zonder ' : 'Ship spotless ZIP archives without ',
        titleHighlight: isNl ? 'systeemrommel en verborgen lekken' : 'system junk and hidden leaks',
        subtitle: isNl
          ? 'Verwijder automatisch __MACOSX, .DS_Store, Thumbs.db, archiefcommentaren, gebruikers-ID’s en ingesloten metadata uit al je ZIP-bundels voordat je ze verstuurt.'
          : 'Automatically strip __MACOSX, .DS_Store, Thumbs.db, archive comments, OS user IDs, and nested metadata from every ZIP bundle before delivery.',
        trustItems: isNl
          ? ['Geen __MACOSX / .DS_Store', 'Archiefcommentaar gewist', 'Tijdstempels genormaliseerd', 'Deterministische ZIP export']
          : ['No __MACOSX / .DS_Store', 'Archive comments stripped', 'Normalized timestamps', 'Deterministic ZIP export'],
        dirtyTabLabel: isNl ? '1. Standaard OS ZIP (Met rommel & lekken)' : '1. Standard OS ZIP (Junk & leaks)',
        cleanTabLabel: isNl ? '2. untag Opgeschoond ZIP Archief' : '2. untag Cleaned ZIP Archive',
        dirtyFilename: 'Release_Package_v2_macOS.zip',
        cleanFilename: 'Release_Package_Clean.zip',
        dirtyStatus: isNl ? '4 Verborgen archiefsporen gevonden' : '4 Hidden archive trails detected',
        cleanStatus: isNl ? '100% Schoon ZIP Archief' : '100% Clean ZIP Archive',
        dirtyRows: [
          {
            id: '__MACOSX',
            label: 'Resource Forks',
            value: '__MACOSX/._Master_Mix.wav · __MACOSX/._Cover.png (18 entries)',
            badge: isNl ? 'macOS Rommel' : 'macOS Junk',
            variant: 'danger',
          },
          {
            id: '.DS_Store',
            label: 'Finder / Explorer',
            value: '.DS_Store · Thumbs.db · desktop.ini (Mapstructuur & historie)',
            badge: isNl ? 'Systeemlek' : 'System leak',
            variant: 'danger',
          },
          {
            id: 'ZIP:CMNT',
            label: isNl ? 'Archiefcommentaar' : 'Archive Comment',
            value: 'Build exported by /Users/jamal/Desktop/SecretProject_v4',
            badge: isNl ? 'Pad-lek' : 'Path leak',
            variant: 'warning',
          },
          {
            id: 'EXTRA:UX',
            label: 'Unix UID / GID & Mtime',
            value: 'uid=501 (staff) · Local timezone 2026-10-03 03:42:11 +0200',
            badge: 'OS Fingerprint',
            variant: 'danger',
          },
        ] as TagRowItem[],
        cleanRows: [
          {
            id: 'TREE',
            label: isNl ? 'Mappenstructuur' : 'Archive Tree',
            value: isNl ? 'Alleen je echte bestanden, 0 verborgen OS-mappen' : 'Only your real files — 0 hidden OS folders',
            badge: isNl ? 'Gezuiverd' : 'Purged',
            variant: 'success',
          },
          {
            id: 'ZIP:CMNT',
            label: isNl ? 'Archiefcommentaar' : 'Archive Comment',
            value: isNl ? 'Leeg (0 bytes)' : 'Empty (0 bytes)',
            badge: isNl ? 'Gewist' : 'Cleared',
            variant: 'success',
          },
          {
            id: 'EXTRA:UX',
            label: 'Extra Fields & UID',
            value: isNl ? 'Gestandaardiseerde ZIP headers zonder gebruikers-ID' : 'Standardized ZIP headers without user IDs',
            badge: isNl ? 'Anoniem' : 'Anonymous',
            variant: 'success',
          },
          {
            id: 'CONTENTS',
            label: isNl ? 'Bestanden in ZIP' : 'Contained Files',
            value: isNl ? 'Alle tracks, beelden & PDF’s schoon en direct bruikbaar' : 'All tracks, visuals & PDFs clean and ready to deliver',
            badge: 'Verified',
            variant: 'success',
          },
        ] as TagRowItem[],
        dirtyFooter: isNl
          ? 'Standaard ingepakte ZIP-bestanden op macOS en Windows zitten vol verborgen resource forks, systeemmappen en lokale tijdstempels.'
          : 'Default ZIP files created on macOS or Windows contain hidden resource forks, Finder caches, and local user metadata.',
        cleanFooter: isNl
          ? 'Je ontvangt een strak, compatibel ZIP-archief zonder __MACOSX, zonder .DS_Store en zonder OS-vingerafdrukken.'
          : 'You receive a clean, universally compatible ZIP archive free of __MACOSX, .DS_Store, and OS fingerprints.',
        bento: [
          {
            wide: true,
            icon: Trash2,
            title: isNl ? 'Automatische __MACOSX & .DS_Store Verwijdering' : 'Automatic __MACOSX & .DS_Store Removal',
            desc: isNl
              ? 'Verwijder alle hinderlijke macOS-resourceforks (._*), Finder-caches (.DS_Store) en Windows Thumbs.db uit een ZIP zodat klanten en labels alleen de echte bestanden zien.'
              : 'Eliminate annoying macOS resource forks (._*), Finder caches (.DS_Store), and Windows Thumbs.db so clients and labels only see real deliverables.',
            tags: '__MACOSX · .DS_Store · Thumbs.db · desktop.ini',
          },
          {
            wide: false,
            icon: FileCheck2,
            title: isNl ? 'Schone ZIP Headers & Commentaar' : 'Clean ZIP Headers & Comments',
            desc: isNl
              ? 'Wis verborgen ZIP-archiefcommentaren, Unix UID/GID extra velden en lokale tijdzones uit de centrale directory.'
              : 'Wipe hidden ZIP archive comments, Unix UID/GID extra fields, and local timezone fingerprints from the central directory.',
            tags: 'Central Directory · Zero Comment · UID Strip',
          },
          {
            wide: false,
            icon: Layers,
            title: isNl ? 'Ingesloten Media Opschonen' : 'Nested Media Sanitization',
            desc: isNl
              ? 'Combineer archiefschoonmaak met het opschonen van audiobestanden, afbeeldingen en PDF’s die in de bundel zitten.'
              : 'Combine archive hygiene with cleaning audio tracks, images, and PDFs packed inside your bundle.',
            tags: 'Audio + Beeld · Recursieve Inspectie',
          },
          {
            wide: true,
            icon: FolderArchive,
            title: isNl ? 'Universele Compatibiliteit voor Labels & Klanten' : 'Universal Compatibility for Labels & Clients',
            desc: isNl
              ? 'Pak je projectmappen veilig in met gestandaardiseerde compressie die direct uitpakt op Windows, macOS, Linux en mobiel zonder extra rommel.'
              : 'Repackage project folders with standardized compression that extracts cleanly on Windows, macOS, Linux, and mobile.',
            tags: 'Deflate / Store · Cross-platform · 1-Klik Export',
          },
        ],
        steps: [
          {
            num: '01',
            title: isNl ? 'Laad je ZIP-bestand' : 'Load your ZIP archive',
            desc: isNl
              ? 'Upload of sleep een ZIP-archief. untag leest de volledige inhoudstabel en alle extra velden direct uit.'
              : 'Drop or select a ZIP archive. untag parses the central directory and all extra metadata fields immediately.',
          },
          {
            num: '02',
            title: isNl ? 'Detecteer systeemrommel & tags' : 'Spot system junk & tags',
            desc: isNl
              ? 'Bekijk in één oogopslag hoeveel __MACOSX-mappen, .DS_Store-bestanden en verborgen tags zijn aangetroffen.'
              : 'See at a glance how many __MACOSX folders, .DS_Store entries, and hidden metadata markers were found.',
          },
          {
            num: '03',
            title: isNl ? 'Exporteer schoon ZIP-archief' : 'Export clean ZIP archive',
            desc: isNl
              ? 'Genereer een vers, brandschoon ZIP-bestand dat klaar is voor distributie, persmappen of klantoplevering.'
              : 'Generate a fresh, spotless ZIP archive ready for distribution, press kits, or client delivery.',
          },
        ],
        faqs: [
          {
            q: isNl
              ? 'Wat zijn __MACOSX en ._* bestanden in een ZIP?'
              : 'What are __MACOSX and ._* files inside a ZIP?',
            a: isNl
              ? 'Wanneer macOS een map comprimeert, voegt Finder verborgen resource-fork bestanden toe die onder Windows en op webservers als vreemde extra bestanden verschijnen. untag filtert deze volledig weg.'
              : 'When macOS compresses a folder, Finder adds hidden AppleDouble resource-fork files that appear as clutter on Windows and servers. untag strips them completely.',
          },
          {
            q: isNl
              ? 'Kan ik ook grote release-bundels in één keer opschonen?'
              : 'Can I clean full release bundles in one go?',
            a: isNl
              ? 'Ja. Je kunt zowel losse bestanden als volledige ZIP-bundels laten inspecteren en als schone ZIP exporteren.'
              : 'Yes. You can inspect individual files or entire ZIP bundles and export a single standardized clean ZIP.',
          },
          {
            q: isNl
              ? 'Worden de bestandsnamen of mappenstructuur van mijn eigen bestanden gewijzigd?'
              : 'Does untag alter my own folder hierarchy or filenames?',
            a: isNl
              ? 'Alleen verborgen systeemmappen en overbodige OS-bestanden worden weggehaald; jouw eigen mappenstructuur en bestandsnamen blijven behouden.'
              : 'Only hidden system directories and OS junk files are removed; your own folder structure and filenames stay intact.',
          },
        ],
      }

  return (
    <div className="landing-container">
      {/* ── Sticky Minimalist Header ── */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a
            href="#/"
            className="brand whitespace-nowrap shrink-0"
            aria-label="untag home"
            onClick={(e) => {
              e.preventDefault()
              onGoPortal()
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

        <motion.div
          className="scroll-progress-bar"
          style={{ scaleX: smoothProgress }}
          aria-hidden="true"
        />
      </header>

      <HamburgerDrawer
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        context="landing"
        activeLandingCategory={category}
        language={language}
        theme={theme}
        onSwitchLanguage={onSwitchLanguage}
        onSwitchTheme={onSwitchTheme}
        isAuthenticated={isAuthenticated}
        onOpenDashboard={onOpenApp}
        onGoLogin={goLogin}
        onGoRegister={goRegister}
        onGoLanding={onGoPortal}
        onSelectLandingCategory={onSelectCategory}
      />

      {/* ── Hero Section ── */}
      <section id="hero" className="landing-hero">
        <StaggerGroup inView={false} className="hero-stagger-stack">
          <StaggerItem>
            <button type="button" className="category-back-link" onClick={onGoPortal}>
              <ArrowLeft size={14} />
              <span>{isNl ? 'Terug naar keuzemenu' : 'Back to category menu'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{content.badgeText}</span>
            </button>
          </StaggerItem>

          <StaggerItem>
            <h1 className="landing-title">
              {content.titleMain}
              <span className="text-highlight">{content.titleHighlight}</span>.
            </h1>
          </StaggerItem>

          <StaggerItem>
            <p className="landing-subtitle">{content.subtitle}</p>
          </StaggerItem>

          <StaggerItem className="w-full">
            <div className="landing-hero-actions">
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.97 }}
                transition={snappySpring}
                className="landing-primary-btn"
                onClick={() => scrollToSection('studio')}
              >
                <Zap size={17} />
                <span>
                  {isBeeld ? 'Open Beeld Studio' : 'Open Zip Studio'}
                </span>
                <ChevronDown size={17} />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={snappySpring}
                className="landing-secondary-btn"
                onClick={() => scrollToSection('showcase')}
              >
                <span>{isNl ? 'Voor & Na demo' : 'Before & After'}</span>
                <ChevronDown size={16} />
              </motion.button>
            </div>
          </StaggerItem>

          <StaggerItem className="w-full">
            <div className="landing-trust-bar">
              {content.trustItems.map((item) => (
                <div key={item} className="trust-item">
                  <Check size={15} className="text-mint" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </StaggerItem>
        </StaggerGroup>
      </section>

      {/* ── Live Interactive Studio Workspace (Beeld / Zip) ── */}
      <section className="landing-section universal-page-studio-wrap">
        <UniversalStudio
          key={category}
          category={category}
          language={language}
          user={user}
          storageStats={storageStats}
          onAssetSaved={onAssetSaved}
          onRequestAuth={goLogin}
          onOpenLibrary={onOpenLibrary}
        />
      </section>

      {/* ── Interactive Before & After Showcase ── */}
      <section id="showcase" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">{isNl ? 'INTERACTIEVE DEMO' : 'INTERACTIVE DEMO'}</span>
          <h2>
            {isNl
              ? 'Wat wordt er precies uit je bestand verwijderd?'
              : 'What gets stripped under the hood?'}
          </h2>
          <p>
            {isNl
              ? 'Schakel tussen het originele bestand en het opgeschoonde resultaat om het verschil te inspecteren.'
              : 'Toggle between the original file and the cleaned output to inspect every change.'}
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
                    layoutId={`showcaseTabPill-${category}`}
                    className="showcase-tab-pill is-dirty"
                    transition={snappySpring}
                  />
                )}
                <span className="showcase-tab-content">
                  <span className="tab-indicator is-dirty" />
                  <span>{content.dirtyTabLabel}</span>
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
                    layoutId={`showcaseTabPill-${category}`}
                    className="showcase-tab-pill is-clean"
                    transition={snappySpring}
                  />
                )}
                <span className="showcase-tab-content">
                  <span className="tab-indicator is-clean" />
                  <span>{content.cleanTabLabel}</span>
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
                        {isBeeld ? <FileImage size={18} /> : <FolderArchive size={18} />}
                        <span>{content.dirtyFilename}</span>
                      </div>
                      <span className="pane-tag status-danger">{content.dirtyStatus}</span>
                    </div>

                    <div className="tag-table">
                      {content.dirtyRows.map((row) => (
                        <div
                          key={row.id}
                          className={`tag-row ${row.variant === 'danger' || row.variant === 'warning' ? 'row-danger' : ''}`}
                        >
                          <div className="tag-id"><code>{row.id}</code></div>
                          <div className="tag-label">{row.label}</div>
                          <div className="tag-value">
                            <span>{row.value}</span>
                            {row.badge && (
                              <span
                                className={`tag-badge ${row.variant === 'warning' ? 'badge-warning' : 'badge-danger'}`}
                              >
                                {row.badge}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pane-footer">
                      <p className="footer-warning">{content.dirtyFooter}</p>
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
                        {isBeeld ? (
                          <FileImage size={18} className="text-mint" />
                        ) : (
                          <FolderArchive size={18} className="text-mint" />
                        )}
                        <span>{content.cleanFilename}</span>
                      </div>
                      <span className="pane-tag status-success">
                        <Check size={13} />
                        {content.cleanStatus}
                      </span>
                    </div>

                    <div className="tag-table">
                      {content.cleanRows.map((row) => (
                        <div key={row.id} className="tag-row row-success">
                          <div className="tag-id"><code>{row.id}</code></div>
                          <div className="tag-label">{row.label}</div>
                          <div className="tag-value">
                            <span>{row.value}</span>
                            {row.badge && <span className="tag-badge badge-mint">{row.badge}</span>}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pane-footer">
                      <p className="footer-success">✓ {content.cleanFooter}</p>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        className="primary-button"
                        onClick={() => scrollToSection('studio')}
                      >
                        <Zap size={15} />
                        <span>
                          {isNl ? 'Probeer met je eigen bestand' : 'Try with your own file'}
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

      {/* ── Capabilities Bento Grid ── */}
      <section id="features" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">{isNl ? 'MOGELIJKHEDEN' : 'CAPABILITIES'}</span>
          <h2>
            {isBeeld
              ? isNl
                ? 'Volledige controle over JPG, PNG, PDF en MP4'
                : 'Complete control over JPG, PNG, PDF, and MP4'
              : isNl
                ? 'Waarom makers kiezen voor schone ZIP-bundels'
                : 'Why creators ship clean ZIP bundles'}
          </h2>
          <p>
            {isNl
              ? 'Snel, voorspelbaar en ontworpen voor maximale privacy op elk apparaat.'
              : 'Fast, predictable, and designed for maximum privacy on every device.'}
          </p>
        </Reveal>

        <StaggerGroup className="bento-grid">
          {content.bento.map((card) => {
            const Icon = card.icon
            return (
              <StaggerItem key={card.title} className={card.wide ? 'bento-span-wide' : undefined}>
                <TiltSurface className="bento-card h-full">
                  <div>
                    <div className="card-icon-wrap">
                      <Icon size={24} className="text-mint" />
                    </div>
                    <h3>{card.title}</h3>
                    <p>{card.desc}</p>
                  </div>
                  <div className="portal-choice-meta">{card.tags}</div>
                </TiltSurface>
              </StaggerItem>
            )
          })}
        </StaggerGroup>
      </section>

      {/* ── 3-Step Workflow ── */}
      <section id="how-it-works" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">{isNl ? 'WERKWIJZE' : 'WORKFLOW'}</span>
          <h2>{isNl ? 'In 3 overzichtelijke stappen' : 'In 3 effortless steps'}</h2>
        </Reveal>

        <StaggerGroup className="steps-grid">
          {content.steps.map((step) => (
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

      {/* ── FAQ ── */}
      <section id="faq" className="landing-section">
        <Reveal className="section-head text-center">
          <span className="section-kicker">FAQ</span>
          <h2>{isNl ? 'Veelgestelde vragen' : 'Frequently Asked Questions'}</h2>
        </Reveal>

        <StaggerGroup className="faq-list">
          {content.faqs.map((item, idx) => {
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

      {/* ── CTA Banner ── */}
      <section className="landing-cta-banner">
        <Reveal>
          <TiltSurface maxTilt={2.5} className="cta-banner-content">
            <div className="banner-badge">
              <ShieldCheck size={14} />
              <span>{isNl ? 'Direct klaar voor gebruik' : 'Ready in seconds'}</span>
            </div>
            <h2>
              {isNl
                ? 'Klaar om al je bestanden brandschoon op te leveren?'
                : 'Ready to deliver spotless files?'}
            </h2>
            <p>
              {isNl
                ? 'Maak een account aan of wissel terug naar het keuzemenu om Music, Beeld en Zip te verkennen.'
                : 'Create your account or return to the category selector to explore Music, Beeld, and Zip.'}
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
                    ? 'Open Studio Dashboard'
                    : isNl
                      ? 'Gratis Registreren'
                      : 'Register Free'}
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
            <a
              href="#/"
              className="brand"
              onClick={(e) => {
                e.preventDefault()
                onGoPortal()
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
            <button type="button" className="footer-link-btn" onClick={onGoPortal}>
              {isNl ? 'Home (Keuzemenu)' : 'Home (Category Menu)'}
            </button>
            <button type="button" className="footer-link-btn" onClick={() => onSelectCategory('music')}>
              Music (MP3 / WAV)
            </button>
            <button type="button" className="footer-link-btn" onClick={() => onSelectCategory('beeld')}>
              Beeld (JPG, PNG, PDF, MP4)
            </button>
            <button type="button" className="footer-link-btn" onClick={() => onSelectCategory('zip')}>
              Zip (ZIP)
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
