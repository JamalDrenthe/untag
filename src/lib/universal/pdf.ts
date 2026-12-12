import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString } from 'pdf-lib'
import { FORMAT_CAPABILITIES, sha256Hex } from './detect'
import {
  classifyTag,
  normalizeDateString,
  sanitizeTextValue,
  shouldRemoveFieldForPreset,
} from './presets'
import type { EditOperation, MetadataField, PresetId, UniversalInspection } from './types'

const UTF8_DEC = new TextDecoder('utf-8')
const UTF8_ENC = new TextEncoder()

function pdfText(value: unknown): string {
  if (value instanceof PDFString) return sanitizeTextValue(value.decodeText())
  if (value instanceof PDFHexString) return sanitizeTextValue(value.decodeText())
  if (typeof value === 'string') return sanitizeTextValue(value)
  return ''
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function encodeXmlEntities(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function parseXmpXmlFields(xml: string): Array<{ key: string; value: string }> {
  const results: Array<{ key: string; value: string }> = []
  const seen = new Set<string>()
  const elemRegex = /<([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)>([^<]{1,2000})<\/\1>/g
  let m: RegExpExecArray | null
  while ((m = elemRegex.exec(xml)) !== null) {
    const key = m[1]
    const val = decodeXmlEntities(m[2].trim())
    if (val && !seen.has(key)) {
      seen.add(key)
      results.push({ key, value: val })
    }
  }
  const attrRegex = /\b([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)="([^"]{1,1000})"/g
  while ((m = attrRegex.exec(xml)) !== null) {
    const key = m[1]
    if (key.startsWith('xmlns:')) continue
    const val = decodeXmlEntities(m[2].trim())
    if (val && !seen.has(key)) {
      seen.add(key)
      results.push({ key, value: val })
    }
  }
  return results
}

function detectPdfVersion(bytes: Uint8Array): string | undefined {
  const head = UTF8_DEC.decode(bytes.subarray(0, Math.min(bytes.length, 32)))
  const m = /%PDF-(\d+\.\d+)/.exec(head)
  return m ? m[1] : undefined
}

function countIncrementalEofs(bytes: Uint8Array): number {
  const sample = UTF8_DEC.decode(bytes)
  const matches = sample.match(/%%EOF/g)
  return matches ? matches.length : 1
}

export async function inspectPdf(bytes: Uint8Array): Promise<UniversalInspection> {
  const sha256 = await sha256Hex(bytes)
  const pdfVersion = detectPdfVersion(bytes)
  const fields: MetadataField[] = []
  const warnings: string[] = []
  const seenUids = new Set<string>()

  const pushField = (field: MetadataField) => {
    let uid = field.uid
    let suffix = 1
    while (seenUids.has(uid)) {
      uid = `${field.uid}#${++suffix}`
    }
    seenUids.add(uid)
    fields.push({ ...field, uid })
  }

  let doc: PDFDocument
  let encrypted = false
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: false })
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (/encrypt/i.test(msg)) {
      encrypted = true
      doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true })
      warnings.push(
        'PDF is encrypted. Untag refuses to bypass encryption protections; decrypt the document before modifying metadata.',
      )
    } else {
      throw new Error(`INVALID_PDF: ${msg || 'Unable to parse PDF structure.'}`)
    }
  }

  const pageCount = doc.getPageCount()
  const eofCount = countIncrementalEofs(bytes)
  let digitallySigned = false

  pushField({
    uid: 'STRUCT:PDF:Pages',
    container: 'PDF:Structure',
    key: 'PageCount',
    label: 'Aantal pagina’s',
    value: `${pageCount} pagina${pageCount === 1 ? '' : '’s'}${pdfVersion ? ` · PDF ${pdfVersion}` : ''}`,
    category: 'technical',
    capability: 'structural',
    risk: 'none',
    valueType: 'number',
  })

  if (eofCount > 1) {
    pushField({
      uid: 'PDF:Structure:Revisions',
      container: 'PDF:Structure',
      key: 'IncrementalRevisions',
      label: 'Incrementele revisies (%%EOF)',
      value: `${eofCount} revisielagen aanwezig (oude metadata kan verborgen zijn in historie)`,
      category: 'document_pdf',
      capability: 'removable',
      risk: 'medium',
      valueType: 'number',
    })
  }

  // Standard & Custom /Info Dictionary entries
  const infoRef = doc.context.trailerInfo.Info
  const infoDict = infoRef ? doc.context.lookupMaybe(infoRef, PDFDict) : undefined

  const standardPairs: Array<{ key: string; label: string; value: string | undefined }> = [
    { key: 'Title', label: 'Titel / Title', value: doc.getTitle() },
    { key: 'Author', label: 'Auteur / Author', value: doc.getAuthor() },
    { key: 'Subject', label: 'Onderwerp / Subject', value: doc.getSubject() },
    { key: 'Keywords', label: 'Keywords', value: doc.getKeywords() },
    { key: 'Creator', label: 'Creator (Applicatie)', value: doc.getCreator() },
    { key: 'Producer', label: 'Producer (PDF Engine)', value: doc.getProducer() },
  ]

  const creationDate = doc.getCreationDate()
  if (creationDate && !Number.isNaN(creationDate.getTime())) {
    standardPairs.push({
      key: 'CreationDate',
      label: 'Aanmaakdatum / CreationDate',
      value: creationDate.toISOString(),
    })
  }
  const modDate = doc.getModificationDate()
  if (modDate && !Number.isNaN(modDate.getTime())) {
    standardPairs.push({
      key: 'ModDate',
      label: 'Wijzigingsdatum / ModDate',
      value: modDate.toISOString(),
    })
  }

  for (const pair of standardPairs) {
    const val = sanitizeTextValue(pair.value || '')
    if (!val) continue
    const { category, risk } = classifyTag(pair.key, 'PDF:Info', val)
    pushField({
      uid: `PDF:Info:${pair.key}`,
      container: 'PDF:Info',
      key: pair.key,
      label: pair.label,
      value: val,
      category,
      capability: encrypted ? 'read-only' : 'editable',
      risk,
      valueType: pair.key.includes('Date') ? 'date' : 'text',
    })
  }

  // Any extra custom keys in /Info
  if (infoDict) {
    for (const [nameObj, valObj] of infoDict.entries()) {
      const rawKey = nameObj.asString().replace(/^\//, '')
      if (seenUids.has(`PDF:Info:${rawKey}`)) continue
      const decoded = pdfText(doc.context.lookup(valObj))
      if (!decoded) continue
      const { category, risk } = classifyTag(rawKey, 'PDF:Info', decoded)
      pushField({
        uid: `PDF:Info:${rawKey}`,
        container: 'PDF:Info',
        key: rawKey,
        label: rawKey,
        value: decoded,
        category,
        capability: encrypted ? 'read-only' : 'editable',
        risk,
        valueType: 'text',
      })
    }
  }

  // XMP Metadata stream in Catalog
  const metaRef = doc.catalog.get(PDFName.of('Metadata'))
  const metaObj = metaRef ? doc.context.lookup(metaRef) : undefined
  const metaStream = metaObj instanceof PDFRawStream ? metaObj : undefined
  if (metaStream) {
    try {
      const rawBytes = decodePDFRawStream(metaStream).decode()
      const xmlText = UTF8_DEC.decode(rawBytes)
      const xmpFields = parseXmpXmlFields(xmlText)
      if (xmpFields.length > 0) {
        for (const item of xmpFields) {
          const { category, risk } = classifyTag(item.key, 'PDF:XMP', item.value)
          pushField({
            uid: `PDF:XMP:${item.key}`,
            container: 'PDF:XMP',
            key: item.key,
            label: item.key,
            value: item.value,
            category,
            capability: encrypted ? 'read-only' : 'editable',
            risk,
            valueType: 'text',
          })
        }
      } else {
        pushField({
          uid: 'PDF:XMP:Stream',
          container: 'PDF:XMP',
          key: 'XMPPacket',
          label: 'XMP Metadata Stream',
          value: `Embedded XMP packet (${rawBytes.length} bytes)`,
          category: 'document_pdf',
          capability: encrypted ? 'read-only' : 'removable',
          risk: 'medium',
          valueType: 'text',
        })
      }
    } catch {
      pushField({
        uid: 'PDF:XMP:Stream',
        container: 'PDF:XMP',
        key: 'XMPPacket',
        label: 'XMP Metadata Stream',
        value: 'Embedded XMP metadata stream present',
        category: 'document_pdf',
        capability: encrypted ? 'read-only' : 'removable',
        risk: 'medium',
        valueType: 'binary',
      })
    }
  }

  // Detect Digital Signatures (/AcroForm /Fields with /FT /Sig or /Perms)
  const acroFormRef = doc.catalog.get(PDFName.of('AcroForm'))
  const acroForm = acroFormRef ? doc.context.lookupMaybe(acroFormRef, PDFDict) : undefined
  if (acroForm) {
    const fieldsArr = acroForm.lookupMaybe(PDFName.of('Fields'), PDFArray)
    if (fieldsArr) {
      for (let i = 0; i < fieldsArr.size(); i++) {
        const fDict = doc.context.lookupMaybe(fieldsArr.get(i), PDFDict)
        if (!fDict) continue
        const ft = fDict.get(PDFName.of('FT'))
        if (ft instanceof PDFName && ft.asString() === '/Sig') {
          digitallySigned = true
          break
        }
      }
    }
  }
  if (doc.catalog.get(PDFName.of('Perms'))) {
    digitallySigned = true
  }

  if (digitallySigned) {
    warnings.push(
      'Digital signature (/Sig) detected. Modifying or reconstructing the PDF will invalidate existing cryptographic signatures.',
    )
    pushField({
      uid: 'PDF:Security:Signature',
      container: 'PDF:Security',
      key: 'DigitalSignature',
      label: 'Digitale Handtekening',
      value: 'Cryptographic PDF signature present',
      category: 'document_pdf',
      capability: 'structural',
      risk: 'none',
      valueType: 'boolean',
    })
  }

  // Detect Annotations & EmbeddedFiles
  let annotCount = 0
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
    if (annots) annotCount += annots.size()
  }
  if (annotCount > 0) {
    pushField({
      uid: 'PDF:Structure:Annotations',
      container: 'PDF:Structure',
      key: 'Annotations',
      label: 'Annotaties & Opmerkingen',
      value: `${annotCount} annotatie(s) gedetecteerd`,
      category: 'document_pdf',
      capability: encrypted ? 'read-only' : 'removable',
      risk: 'medium',
      valueType: 'number',
    })
  }

  const namesDict = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict)
  const embeddedFiles = namesDict?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict)
  if (embeddedFiles) {
    pushField({
      uid: 'PDF:Structure:EmbeddedFiles',
      container: 'PDF:Structure',
      key: 'EmbeddedFiles',
      label: 'Ingesloten Bestanden',
      value: 'EmbeddedFiles dictionary present in catalog',
      category: 'document_pdf',
      capability: encrypted ? 'read-only' : 'removable',
      risk: 'high',
      valueType: 'boolean',
    })
  }

  return {
    format: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: bytes.length,
    sha256,
    fields,
    summary: {
      pageCount,
      encrypted,
      digitallySigned,
      pdfVersion,
    },
    warnings,
    capabilities: FORMAT_CAPABILITIES.pdf,
  }
}

export async function processPdf(
  bytes: Uint8Array,
  before: UniversalInspection,
  op: EditOperation,
): Promise<Uint8Array> {
  if (before.summary.encrypted) {
    throw new Error(
      'ENCRYPTED_PDF: This PDF is password-protected or encrypted. Decrypt it before removing or editing metadata.',
    )
  }

  if (before.summary.digitallySigned) {
    throw new Error('SIGNED_PDF: Inspection only. Rewriting would invalidate this document’s digital signature.')
  }

  const srcDoc = await PDFDocument.load(bytes, { updateMetadata: false })
  const sensitiveCatalogEntries = ['AcroForm', 'Outlines', 'Names', 'StructTreeRoot', 'Collection', 'OpenAction', 'AA', 'OCProperties', 'Perms']
  if (sensitiveCatalogEntries.some((name) => srcDoc.catalog.has(PDFName.of(name)))) {
    throw new Error('COMPLEX_PDF: Inspection only. The PDF has document features this editor cannot reliably preserve.')
  }
  const preset: PresetId = op.preset || 'custom_edit'
  const removalSet = new Set(op.removals)
  const sanitizeAnnotationsAndFiles = op.pdfOptions?.sanitizeAnnotationsAndFiles ?? false

  // Reconstruct a brand-new non-incremental PDFDocument so all old incremental revisions & dangling metadata objects are permanently gone
  const outDoc = await PDFDocument.create({ updateMetadata: false })
  const pageIndices = srcDoc.getPageIndices()
  const copiedPages = await outDoc.copyPages(srcDoc, pageIndices)
  for (const page of copiedPages) {
    if (sanitizeAnnotationsAndFiles) {
      page.node.delete(PDFName.of('Annots'))
    }
    outDoc.addPage(page)
  }

  // Clear default pdf-lib Info values first
  if (outDoc.context.trailerInfo.Info) {
    delete outDoc.context.trailerInfo.Info
  }

  const keptInfo = new Map<string, string>()
  const keptXmp: Array<{ key: string; value: string }> = []

  for (const field of before.fields) {
    if (field.capability === 'structural' || field.container === 'PDF:Security') continue
    if (field.container === 'PDF:Structure') {
      // Revisions are automatically gone in outDoc; annotations handled via pdfOptions
      continue
    }
    if (removalSet.has(field.uid)) continue

    const updatedVal = op.updates[field.uid]
    const wasExplicitlyEdited = updatedVal !== undefined && updatedVal !== field.value

    if (!wasExplicitlyEdited && shouldRemoveFieldForPreset(field, preset)) {
      continue
    }

    let nextValue = updatedVal !== undefined ? sanitizeTextValue(updatedVal) : field.value
    if (!nextValue && updatedVal !== undefined) continue

    if ((op.normalizeTimestamps || preset === 'timestamp_normalize') && field.category === 'timestamps') {
      nextValue = normalizeDateString('pdf')
    }

    if (op.anonymize && (field.category === 'author' || field.category === 'software')) {
      if (field.key.toLowerCase().includes('author')) {
        nextValue = 'Anonymous'
      } else {
        continue
      }
    }

    if (field.container === 'PDF:Info') {
      keptInfo.set(field.key, nextValue)
    } else if (field.container === 'PDF:XMP' && field.key !== 'XMPPacket') {
      keptXmp.push({ key: field.key, value: nextValue })
    }
  }

  for (const addition of op.additions) {
    const cleanKey = sanitizeTextValue(addition.key)
    const cleanVal = sanitizeTextValue(addition.value)
    if (!cleanKey || !cleanVal) continue
    if (addition.container === 'PDF:XMP') {
      keptXmp.push({ key: cleanKey, value: cleanVal })
    } else {
      keptInfo.set(cleanKey, cleanVal)
    }
  }

  // Write Info Dictionary cleanly if there are entries to keep
  if (keptInfo.size > 0) {
    const newInfoDict = outDoc.context.obj({})
    for (const [k, v] of keptInfo.entries()) {
      if ((k === 'CreationDate' || k === 'ModDate')) {
        const d = new Date(v)
        if (!Number.isNaN(d.getTime())) {
          const pad = (n: number) => String(n).padStart(2, '0')
          const pdfDateStr = `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
          newInfoDict.set(PDFName.of(k), PDFString.of(pdfDateStr))
          continue
        }
      }
      newInfoDict.set(PDFName.of(k), PDFString.of(v))
    }
    const infoRef = outDoc.context.register(newInfoDict)
    outDoc.context.trailerInfo.Info = infoRef
  }

  // Synchronize or remove Catalog /Metadata XMP stream
  outDoc.catalog.delete(PDFName.of('Metadata'))
  if (keptXmp.length > 0) {
    const xmpTags = keptXmp
      .map((item) => {
        const tag = item.key.includes(':') ? item.key : `dc:${item.key.replace(/[^a-zA-Z0-9_-]/g, '')}`
        return `<${tag}>${encodeXmlEntities(item.value)}</${tag}>`
      })
      .join('')
    const xmpXml =
      `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>` +
      `<x:xmpmeta xmlns:x="adobe:ns:meta/">` +
      `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
      `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/">` +
      xmpTags +
      `</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`

    const stream = outDoc.context.flateStream(UTF8_ENC.encode(xmpXml), {
      Type: PDFName.of('Metadata'),
      Subtype: PDFName.of('XML'),
    })
    outDoc.catalog.set(PDFName.of('Metadata'), outDoc.context.register(stream))
  }

  if (sanitizeAnnotationsAndFiles) {
    outDoc.catalog.delete(PDFName.of('Names'))
  }

  // Clean document trailer /ID if full/privacy clean
  if (preset === 'full_clean' || preset === 'privacy_clean') {
    delete outDoc.context.trailerInfo.ID
  }

  const saved = await outDoc.save({
    useObjectStreams: false,
    updateFieldAppearances: false,
  })
  return new Uint8Array(saved)
}
