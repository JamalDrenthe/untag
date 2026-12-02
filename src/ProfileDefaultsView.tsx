import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, RotateCcw, Settings2, ShieldCheck, UserCheck } from 'lucide-react'
import { DEFAULT_PROFILE, PROFILE_FIELDS, type Profile } from './lib/untag'
import { fieldName, groupName, translate, type Language } from './translations'
import { StaggerGroup, StaggerItem, studioSpring } from './components/MotionPrimitives'

interface ProfileDefaultsViewProps {
  profile: Profile
  userEmail?: string
  language: Language
  onSaveProfile: (next: Profile) => Promise<void>
}

export function ProfileDefaultsView({
  profile,
  userEmail,
  language,
  onSaveProfile,
}: ProfileDefaultsViewProps) {
  const [draft, setDraft] = useState<Profile>(profile)
  const [saving, setSaving] = useState(false)
  const isNl = language === 'nl'
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key)

  useEffect(() => {
    setDraft(profile)
  }, [profile])

  const profileGroups = [...new Set(PROFILE_FIELDS.map((f) => f.group))]

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSaveProfile(draft)
    } finally {
      setSaving(false)
    }
  }

  return (
    <motion.section
      className="dashboard-section"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={studioSpring}
    >
      <div className="dashboard-page-header">
        <div>
          <div className="section-eyebrow">
            {isNl ? 'PRODUCER IDENTITEIT & STANDAARDEN' : 'PRODUCER IDENTITY & DEFAULTS'}
          </div>
          <h2>{t('profileTitle')}</h2>
          <p className="dashboard-page-subtitle">
            {isNl
              ? 'Stel jouw vaste artiest-, composer-, publisher-, copyright- en WOAR/WOAS-defaults in. Deze waarden overschrijven automatisch vervuilde Suno/Udio tags bij elke track die je in de Studio laadt.'
              : 'Configure your persistent artist, composer, publisher, copyright, and WOAR/WOAS defaults. These values automatically replace dirty Suno/Udio tags on every track you load into the Studio.'}
          </p>
        </div>

        <div className="batch-actions">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            className="soft-button"
            onClick={() => setDraft(DEFAULT_PROFILE)}
          >
            <RotateCcw size={15} />
            <span>{isNl ? 'Reset standaard' : 'Reset defaults'}</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            className="primary-button"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? <span className="spinner" /> : <Check size={16} />}
            <span>{t('save')}</span>
          </motion.button>
        </div>
      </div>

      {userEmail && (
        <div className="payment-modular-banner" style={{ marginBottom: '18px' }}>
          <div className="payment-modular-inner">
            <UserCheck size={18} className="text-mint shrink-0" />
            <div>
              <strong>
                {isNl ? 'Gekoppeld Cloud Profiel:' : 'Connected Cloud Profile:'} {userEmail}
              </strong>
              <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--muted)' }}>
                {isNl
                  ? 'Jouw profielstandaarden worden veilig gesynchroniseerd met Firestore onder jouw account.'
                  : 'Your profile defaults are securely synced with Firestore under your account.'}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="file-card profile-editor-card">
        <StaggerGroup inView={false} className="tag-groups">
          {profileGroups.map((group) => (
            <StaggerItem key={group}>
              <fieldset className="tag-group h-full">
                <legend>{groupName(language, group)}</legend>
                <div className="field-grid">
                  {PROFILE_FIELDS.filter((f) => f.group === group).map(({ key }) => (
                    <label
                      className={`form-field ${key === 'comment' || key === 'website' || key === 'audio_source_url' ? 'wide-field' : ''}`}
                      key={key}
                    >
                      <span>{fieldName(language, key)}</span>
                      <input
                        type="text"
                        value={String(draft[key as keyof Profile] ?? '')}
                        onChange={(e) => setDraft((curr) => ({ ...curr, [key]: e.target.value }))}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            </StaggerItem>
          ))}
        </StaggerGroup>

        <div className="card-actions profile-footer-actions">
          <span className="success-label">
            <ShieldCheck size={14} />
            {isNl
              ? 'Automatisch toegepast op alle nieuwe uploads in de Studio'
              : 'Automatically applied to all new uploads in the Studio'}
          </span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            className="primary-button clean-button"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? <span className="spinner" /> : <Settings2 size={16} />}
            <span>{t('save')}</span>
          </motion.button>
        </div>
      </div>
    </motion.section>
  )
}
