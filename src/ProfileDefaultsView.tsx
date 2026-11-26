import { useEffect, useState } from 'react'
import { Check, RotateCcw, Settings2, ShieldCheck, UserCheck } from 'lucide-react'
import { DEFAULT_PROFILE, PROFILE_FIELDS, type Profile } from './lib/untag'
import { fieldName, groupName, translate, type Language } from './translations'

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
    <section className="dashboard-section">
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
          <button
            type="button"
            className="soft-button"
            onClick={() => setDraft(DEFAULT_PROFILE)}
          >
            <RotateCcw size={15} />
            <span>{isNl ? 'Reset naar standaard' : 'Reset defaults'}</span>
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? <span className="spinner" /> : <Check size={16} />}
            <span>{t('save')}</span>
          </button>
        </div>
      </div>

      {userEmail && (
        <div className="payment-modular-banner" style={{ marginBottom: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <UserCheck size={17} className="text-mint" />
            <div>
              <strong>
                {isNl ? 'Gekoppeld Cloud Profiel:' : 'Connected Cloud Profile:'} {userEmail}
              </strong>
              <p style={{ margin: '2px 0 0', fontSize: '11px', color: 'var(--muted)' }}>
                {isNl
                  ? 'Jouw profielstandaarden worden veilig gesynchroniseerd met Firestore onder jouw account.'
                  : 'Your profile defaults are securely synced with Firestore under your account.'}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="file-card" style={{ padding: '20px' }}>
        <div className="tag-groups">
          {profileGroups.map((group) => (
            <fieldset className="tag-group" key={group}>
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
                      onChange={(e) =>
                        setDraft((curr) => ({ ...curr, [key]: e.target.value }))
                      }
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>

        <div className="card-actions" style={{ marginTop: '18px', justifyContent: 'space-between' }}>
          <span className="success-label">
            <ShieldCheck size={14} />
            {isNl
              ? 'Automatisch toegepast op alle nieuwe uploads in de Studio'
              : 'Automatically applied to all new uploads in the Studio'}
          </span>
          <button
            type="button"
            className="primary-button clean-button"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? <span className="spinner" /> : <Settings2 size={16} />}
            <span>{t('save')}</span>
          </button>
        </div>
      </div>
    </section>
  )
}
