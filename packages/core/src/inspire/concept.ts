/**
 * Work concept(PRD §3.1 / D19/D46):seven elementsAssemblewithcompletedegreeCheck.
 * no contract/world book/outline;completedegreeCheckNot allowedFill in on behalf ofLeave blank.
 */

import { parseLabeledStates } from '../derive/design'
import { parseDocument, serializeDocument } from '../repo/frontmatter'

export const SevenElementsOfConcept = [
  'CoreIdeas',
  'SubjectMatterAndTargetReaders',
  'ProtagonistSCoreDesires',
  'MainConflict',
  'CoreHighlights',
  'DifferentiationDirection',
  'MakeItClearWhatYouDonTWant',
] as const

export const RequiredElementsForIdeation = ['CoreIdeas', 'SubjectMatterAndTargetReaders'] as const

export type ConceptElementName = (typeof SevenElementsOfConcept)[number]
export type IdeaConfirmationStatus = 'Candidate' | 'Confirmed'

export interface Concept {
  readonly Status: IdeaConfirmationStatus
  readonly CoreIdeas: string
  readonly SubjectMatterAndTargetReaders: string
  readonly ProtagonistSCoreDesires?: string
  readonly MainConflict?: string
  readonly CoreHighlights?: string
  readonly DifferentiationDirection?: string
  readonly MakeItClearWhatYouDonTWant?: string
  readonly FeatureStatus?: Partial<Record<ConceptElementName, string>>
}

export type Completeness =
  | { readonly ok: true }
  | { readonly ok: false; readonly gaps: readonly string[] }

const RequiredSet = new Set<string>(RequiredElementsForIdeation)

export function isConceptBlank(value: string | undefined | null): boolean {
  if (value === undefined || value === null) return true
  const t = value.trim()
  return t === '' || t === 'LeaveBlank' || t === '[leave blank]'
}

export function elementOf(concept: Concept, name: ConceptElementName): string {
  return concept[name] ?? ''
}

export function elementStateOf(concept: Concept, name: ConceptElementName): string {
  const marked = concept.FeatureStatus?.[name]
  if (marked !== undefined && marked !== '') return marked
  return isConceptBlank(elementOf(concept, name)) ? 'LeaveBlank' : 'Confirmed'
}

export function checkConceptCompleteness(concept: Concept | string | null | undefined): Completeness {
  if (concept === null || concept === undefined) {
    return { ok: false, gaps: ['Conception does not exist'] }
  }
  const parsed = typeof concept === 'string' ? parseConcept(concept) : concept
  if (parsed === null) return { ok: false, gaps: ['Conception does not exist'] }

  const gaps: string[] = []
  for (const name of RequiredElementsForIdeation) {
    const blank = isConceptBlank(elementOf(parsed, name)) || elementStateOf(parsed, name) === 'LeaveBlank'
    if (blank) gaps.push(name)
  }
  if (parsed.Status !== 'Confirmed') gaps.push('Concept not confirmed')
  return gaps.length === 0 ? { ok: true } : { ok: false, gaps }
}

export function parseConcept(text: string): Concept | null {
  if (text.trim() === '') return null
  const r = parseDocument(text)
  if (!r.ok) return null

  const labeled = parseLabeledStates(r.data.body)
  const states: Partial<Record<ConceptElementName, string>> = {}
  for (const e of labeled) {
    if ((SevenElementsOfConcept as readonly string[]).includes(e.name)) {
      states[e.name as ConceptElementName] = e.state
    }
  }
  const bodies = extractElementBodies(r.data.body)
  const Status: IdeaConfirmationStatus = r.data.fields['Status'] === 'Confirmed' ? 'Confirmed' : 'Candidate'

  return {
    Status,
    CoreIdeas: bodies['CoreIdeas'] ?? '',
    SubjectMatterAndTargetReaders: bodies['SubjectMatterAndTargetReaders'] ?? '',
    ProtagonistSCoreDesires: bodies['ProtagonistSCoreDesires'] ?? '',
    MainConflict: bodies['MainConflict'] ?? '',
    CoreHighlights: bodies['CoreHighlights'] ?? '',
    DifferentiationDirection: bodies['DifferentiationDirection'] ?? '',
    MakeItClearWhatYouDonTWant: bodies['MakeItClearWhatYouDonTWant'] ?? '',
    FeatureStatus: states,
  }
}

export function serializeConcept(concept: Concept): string {
  const lines: string[] = ['# Work concept', '']
  for (const name of SevenElementsOfConcept) {
    const body = elementOf(concept, name)
    const state = elementStateOf(concept, name)
    lines.push(`## ${name} [${state}〕`, '')
    if (!isConceptBlank(body) && state !== 'LeaveBlank') {
      lines.push(body.trim(), '')
    }
  }
  return serializeDocument({ Status: concept.Status }, lines.join('\n').trimEnd() + '\n')
}

export function confirmConcept(concept: Concept): Concept {
  return { ...concept, Status: 'Confirmed' }
}

function extractElementBodies(body: string): Partial<Record<ConceptElementName, string>> {
  const out: Partial<Record<ConceptElementName, string[]>> = {}
  let current: ConceptElementName | null = null
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^\s*#{1,6}\s+(.+?)\s*[[(]\s*(.+?)\s*[〕)]\s*$/.exec(line)
    const list = /^\s*-\s+(.+?)\s*[[(]\s*(.+?)\s*[〕)]\s*$/.exec(line)
    const m = heading ?? list
    if (m && (SevenElementsOfConcept as readonly string[]).includes(m[1]!.trim())) {
      current = m[1]!.trim() as ConceptElementName
      out[current] = []
      continue
    }
    if (current) out[current]!.push(line)
  }
  const bodies: Partial<Record<ConceptElementName, string>> = {}
  for (const name of SevenElementsOfConcept) {
    const lines = out[name]
    if (lines) bodies[name] = lines.join('\n').trim()
  }
  return bodies
}

export function requiredElementNames(): readonly string[] {
  return [...RequiredSet]
}
