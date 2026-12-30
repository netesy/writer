/**
 * Chapter outline analysis(Format specification §3.3):positioning segment,narrative unit,Constraint Hierarchy,Source cited.
 */

import { parseDocument } from '../repo/frontmatter'
import { parseSourceRef, type SourceRef } from '../repo/sourceRef'
import { LocateSectionSection, UnitField, type LocateSegmentName, type UnitFieldName } from './template'

export type ConstraintMark = 'Hard' | 'soft' | 'freedom'

export interface ConstraintHit {
  readonly mark: ConstraintMark
  readonly line: string
}

export interface OutlineUnit {
  readonly Title: string
  readonly fields: Readonly<Partial<Record<UnitFieldName, string>>>
}

export interface ParsedOutline {
  readonly Status: string | null
  readonly SourceCited: readonly string[]
  readonly Positioning: Readonly<Partial<Record<LocateSegmentName, string>>>
  readonly units: readonly OutlineUnit[]
  readonly constraints: readonly ConstraintHit[]
}

const normName = (value: string): string => value.toLowerCase().replace(/[\s_-]+/g, '')
const CellFieldSet = new Set<string>(UnitField)
const CellFieldByNorm = new Map(UnitField.map(name => [normName(name), name]))

/** from frontmatter draw out Source cited list(Either a string or an array of strings is acceptable). */
export function extractSourceRefLines(fields: Readonly<Record<string, unknown>>): readonly string[] {
  const raw = fields['SourceCited']
  if (raw === undefined || raw === null) return []
  if (typeof raw === 'string') {
    return raw.split('\n').map((s) => s.trim()).filter((s) => s !== '')
  }
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === 'string').map((s) => s.trim()).filter((s) => s !== '')
  }
  return []
}

export function parseConstraintMarks(text: string): readonly ConstraintHit[] {
  const hits: ConstraintHit[] = []
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim()
    if (line === '') continue
    const mark = /[\[〔(](hard|soft|freedom)[\]〕)]/i.exec(line)?.[1]?.toLowerCase()
    if (mark === 'hard') hits.push({ mark: 'Hard', line })
    else if (mark === 'soft') hits.push({ mark: 'soft', line })
    else if (mark === 'freedom') hits.push({ mark: 'freedom', line })
  }
  return hits
}

/** Checkable core text for hard constraint lines:goDrop ratingmarkwithlistprefix. */
export function hardConstraintCore(line: string): string {
  return line.replace(/[\[〔(](?:hard|soft|freedom)[\]〕)]/gi, '').replace(/^\s*[\-*]\s+/, '').trim()
}

/**
 * hard constraint judgment contract(F1,2026-09-05):natural language constraintsNot allowedWholedostringcontainsjudge.
 * There are only two types of minimal explicit rules for deterministic determination(term cutArrivefirstsentenceread,Extra longDowngrade):
 * - appear:「must appear/must appear X"→ X Must appear in the text;
 * - prohibited:「Not allowed to appear/Not to be mentioned/prohibited X"→ X Not allowed to appear in the text;
 * The rest(Such as「The protagonist is not allowed to kill anyone in this chapter"WaitSemantic class)uniformly「Requires review"--Deterministic code cannot be determined,
 * Not pretending to be a pass or a failure,hand overSemanticsreview.Source=Rule name,callSquareQuoteConstrain the original sentence.
 */
export type HardConstraintRule =
  | { readonly kind: 'appear'; readonly term: string; readonly Source: string }
  | { readonly kind: 'prohibited'; readonly term: string; readonly Source: string }
  | { readonly kind: 'RequiresReview'; readonly Source: string }

// Only text-presence rules are deterministic. Semantic predicates such as
// "Do not describe protagonists killing people" must stay in the semantic review lane.
const OccurrenceOfRegularWords = /(?:Must|Must|should|need)(?:appear|mention)/
const ForbiddenRuleWords = /(?:Not allowed|prohibited)(?:appear|mention)/
const TERM_MAX = 24

function extractTerm(core: string, match: RegExpExecArray): string | null {
  const rest = core.slice(match.index + match[0].length).trim()
  if (/(?:Must|Must|should|need|Not allowed|prohibited)(?:appear|mention|describe)/.test(rest)) return null
  const term = rest.split(/[,. ;,! ?]/)[0]?.trim() ?? ''
  if (term === '' || term.length > TERM_MAX) return null
  const normalized = term.replace(/[「」]/g, '').trim()
  if (normalized === '') return null
  // A second rule in the same line means the first rule was only partially
  // parsed. Keep the whole line semantic so it cannot silently pass half of a
  // compound constraint.
  return normalized
}

export function classifyHardConstraint(line: string): HardConstraintRule {
  const core = hardConstraintCore(line)
  const ruleMarkers = core.match(/(?:Must|Must|should|need|Not allowed|prohibited)(?:appear|mention|describe)/g) ?? []
  if (ruleMarkers.length > 1) return { kind: 'RequiresReview', Source: core }
  // Rule words are not limited to the beginning of the line(trueConstraints oftenYes「this chapter""Author"Waitprefix);ButMust bring「appear/mention/writeArrive"class
  // text presence verb--「No killing"ThisclasspureSemanticsForbiddenorderNothe verb,Need to review,NodowordnoodlesJudgment.
  const Mout = OccurrenceOfRegularWords.exec(core)
  if (Mout !== null) {
    const term = extractTerm(core, Mout)
    if (term !== null) return { kind: 'appear', term, Source: `Appearance rules(${Mout[0]}):${core}` }
  }
  const MForbidden = ForbiddenRuleWords.exec(core)
  if (MForbidden !== null) {
    const term = extractTerm(core, MForbidden)
    if (term !== null) return { kind: 'prohibited', term, Source: `no rules(${MForbidden[0]}):${core}` }
  }
  return { kind: 'RequiresReview', Source: core }
}

function headingLevel(line: string): { level: number; title: string } | null {
  const m = /^(#{1,6})\s+(.+?)\s*$/.exec(line)
  if (!m) return null
  return { level: m[1]!.length, title: m[2]!.trim() }
}

function parseUnits(section: string): OutlineUnit[] {
  const units: OutlineUnit[] = []
  const lines = section.replace(/\r\n/g, '\n').split('\n')
  let current: { Title: string; fields: Partial<Record<UnitFieldName, string>> } | null = null
  const flush = (): void => {
    if (current) units.push({ Title: current.Title, fields: current.fields })
    current = null
  }
  for (const raw of lines) {
    const h = headingLevel(raw)
    if (h && h.level <= 3) {
      flush()
      current = { Title: h.title, fields: {} }
      continue
    }
    if (current === null) continue
    const item = /^\s*[\-*]\s+([^::]+)[::]\s*(.*)$/.exec(raw)
    if (!item) continue
    const name = item[1]!.trim()
    const canonical = CellFieldSet.has(name) ? name : CellFieldByNorm.get(normName(name))
    if (canonical === undefined) continue
    current.fields[canonical as UnitFieldName] = item[2]!.trim()
  }
  flush()
  return units
}

function sliceAfter(body: string, heading: string): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  const idx = lines.findIndex((l) => {
    const h = headingLevel(l)
    return h !== null && normName(h.title) === normName(heading)
  })
  if (idx < 0) return ''
  const startLevel = headingLevel(lines[idx]!)!.level
  const out: string[] = []
  for (let i = idx + 1; i < lines.length; i++) {
    const h = headingLevel(lines[i]!)
    if (h && h.level <= startLevel) break
    out.push(lines[i]!)
  }
  return out.join('\n').trim()
}

/** Analyze the full text of the chapter outline:frontmatter + positioning segment + Detailed outline section. */
export function parseOutline(text: string): ParsedOutline {
  const doc = parseDocument(text)
  const fields = doc.ok ? doc.data.fields : {}
  const body = doc.ok ? doc.data.body : text
  const Status = typeof fields['Status'] === 'string' ? fields['Status'] : null
  const SourceCited = extractSourceRefLines(fields)

  const Positioning: Partial<Record<LocateSegmentName, string>> = {}
  for (const name of LocateSectionSection) {
    const slice = sliceAfter(body, name)
    if (slice !== '') Positioning[name] = slice
  }

  const DetailedOutline = sliceAfter(body, 'Detailed outline section')
  const units = DetailedOutline === '' ? [] : parseUnits(DetailedOutline)

  return {
    Status,
    SourceCited,
    Positioning,
    units,
    constraints: parseConstraintMarks(body),
  }
}

export function parseSourceRefs(lines: readonly string[]): ReadonlyArray<SourceRef | null> {
  return lines.map((line) => parseSourceRef(/^(?:Source|Source_2)[::]/.test(line.trim()) ? line : `Source:${line}`))
}
