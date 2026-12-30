/** Writer's Host-side preferences: the `webnovel` settings namespace shown as three groups on the Plugins page. */
export const WEBNOVEL_SETTINGS_NAMESPACE = 'webnovel' as const

export const VISUAL_MODES = ['workflow', 'graph', 'chapters'] as const
export type VisualMode = (typeof VISUAL_MODES)[number]

export const GRAPH_PERSPECTIVES = ['author', 'reader'] as const
export type GraphPerspective = (typeof GRAPH_PERSPECTIVES)[number]

export interface WebnovelPreferences {
  /** Search · Automatically update finalized index after submission(overall situationoneatsave). */
  readonly autoIndexOnCommit: boolean
  /** Workbench entrance · dialogue area「Visualization"label. */
  readonly showVisualTab: boolean
  /** Workbench entrance · twocolumn mutualChangeputhand. */
  readonly showLayoutSwap: boolean
  /** Workbench entrance · rightsidebarguidepageof「Search index"card. */
  readonly showIndexGuideCard: boolean
  /** Default view · Visualizationopentimeofsonview. */
  readonly defaultVisualMode: VisualMode
  /** Default view · Character relationshipofDefault perspective. */
  readonly defaultGraphPerspective: GraphPerspective
  /** Default view · Character relationshipDefaultDisplay time is not markedofrelationship. */
  readonly defaultGraphShowUnknown: boolean
  /** Default view · Character relationshipDefaultinclude plansinrelationship. */
  readonly defaultGraphShowPlans: boolean
}

export type WebnovelPreferencesInput = Partial<WebnovelPreferences>

export const DEFAULT_WEBNOVEL_PREFERENCES: WebnovelPreferences = {
  autoIndexOnCommit: false,
  showVisualTab: true,
  showLayoutSwap: true,
  showIndexGuideCard: true,
  defaultVisualMode: 'workflow',
  defaultGraphPerspective: 'author',
  defaultGraphShowUnknown: true,
  defaultGraphShowPlans: false,
}

export const WEBNOVEL_PREFERENCE_KEYS = Object.keys(DEFAULT_WEBNOVEL_PREFERENCES) as readonly (keyof WebnovelPreferences)[]
const BOOLEAN_KEYS = ['autoIndexOnCommit', 'showVisualTab', 'showLayoutSwap', 'showIndexGuideCard', 'defaultGraphShowUnknown', 'defaultGraphShowPlans'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isVisualMode(value: unknown): value is VisualMode {
  return typeof value === 'string' && (VISUAL_MODES as readonly string[]).includes(value)
}

export function isGraphPerspective(value: unknown): value is GraphPerspective {
  return typeof value === 'string' && (GRAPH_PERSPECTIVES as readonly string[]).includes(value)
}

/** Whether the user's own settings already decided auto indexing;. */
export function hasExplicitAutoIndex(raw: unknown): boolean {
  return isRecord(raw) && typeof raw.autoIndexOnCommit === 'boolean'
}

/** Read any settings object as complete preferences, falling back per field. */
export function normalizeWebnovelPreferences(raw: unknown): WebnovelPreferences {
  const source = isRecord(raw) ? raw : {}
  const bool = (key: (typeof BOOLEAN_KEYS)[number]) => typeof source[key] === 'boolean' ? source[key] as boolean : DEFAULT_WEBNOVEL_PREFERENCES[key]
  return {
    autoIndexOnCommit: bool('autoIndexOnCommit'),
    showVisualTab: bool('showVisualTab'),
    showLayoutSwap: bool('showLayoutSwap'),
    showIndexGuideCard: bool('showIndexGuideCard'),
    defaultVisualMode: isVisualMode(source.defaultVisualMode) ? source.defaultVisualMode : DEFAULT_WEBNOVEL_PREFERENCES.defaultVisualMode,
    defaultGraphPerspective: isGraphPerspective(source.defaultGraphPerspective) ? source.defaultGraphPerspective : DEFAULT_WEBNOVEL_PREFERENCES.defaultGraphPerspective,
    defaultGraphShowUnknown: bool('defaultGraphShowUnknown'),
    defaultGraphShowPlans: bool('defaultGraphShowPlans'),
  }
}

/** Reject malformed values before the Host accepts them. */
export function validateWebnovelPreferences(raw: unknown): WebnovelPreferencesInput {
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw new Error('Writer Preferences must be objects')
  for (const key of BOOLEAN_KEYS) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') throw new Error(`Preference field ${key} Must be a Boolean value`)
  }
  if (raw.defaultVisualMode !== undefined && !isVisualMode(raw.defaultVisualMode)) throw new Error('Default visualization subview is invalid')
  if (raw.defaultGraphPerspective !== undefined && !isGraphPerspective(raw.defaultGraphPerspective)) throw new Error('The default perspective of character relationships is invalid')
  return raw as WebnovelPreferencesInput
}
