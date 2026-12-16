# Untag

**Website:** [untag.jamaldrenthe.com](https://untag.jamaldrenthe.com/)

## Projectstatus

Untag brengt inspectie en bewerking van ondersteunde metadata samen voor audio, beeld, documenten, video en ZIP. Het productieaccount is gekoppeld aan Firebase. De volledige test voor aanmelden, privé uploaden, teruglezen en verwijderen stond nog open. Bewaar de originele bestanden.

Untag inspects and edits metadata in user-owned audio and media. Use it only on files you are authorized to edit.

| Studio | Formats | Scope |
| --- | --- | --- |
| Audio | MP3, WAV | Inspect tags, edit ordinary descriptive metadata, estimate BPM and musical key, export without audio re-encoding. |
| Beeld | JPG/JPEG, PNG, PDF, MP4 | Inspect and edit supported metadata. PDFs with access controls, digital signatures, or unsupported document features and complex MP4s are inspection-only. |
| ZIP | ZIP | Inspect and update supported archive metadata. ZIP archives with password-protected entries are inspection-only, so members are not lost. Nested files that cannot be rewritten are kept unchanged. |

Detected provenance and generation metadata can be inspected but cannot be removed through these editors. Detection is not comprehensive or a certification; retain original files and comply with disclosure, attribution and rights requirements. Output verification reports show observable checks (such as dimensions or track count), not certification that all content and metadata are identical.

## Local Development & Verification

### Prerequisites
- **Node.js** v20+ and `npm`

### 1. Run Frontend & Web Worker Locally
```bash
git clone https://github.com/JamalDrenthe/untag.git
cd untag
npm install
npm run dev
```

### 2. Run Unit & Binary Integrity Tests
```bash
npm test
```

### 3. Emulate Cloudflare Pages Edge Functions Locally
```bash
npm run build
npx wrangler pages dev dist --port 8788
```

### 4. Optional Firebase Configuration (`.env.local`)
Firebase is optional for local tools. To enable cloud-synced profiles and account features, configure Firebase. Private cloud uploads are separate from local processing:
```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_APP_ID=...
```

---

## Author & Contact

Designed and engineered by **Jamal Drenthe** ([Quantum Initium](https://quantuminitium.com)).

- **Website**: [untag.jamaldrenthe.com](https://untag.jamaldrenthe.com)
- **GitHub**: [@JamalDrenthe](https://github.com/JamalDrenthe)
- **Email**: [info@jamaldrenthe.com](mailto:info@jamaldrenthe.com)
