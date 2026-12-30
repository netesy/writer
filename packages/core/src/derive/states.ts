/**
 * status three families(Format specification §7.3--Code surface at globally unique definition).
 * The analysis of each artifact only refers to this glossary.,Do not make up synonyms(D43/D56⑪).
 */

export const PLANNING_STATES = [
  'Confirmed', 'Tentative', 'LeaveBlank',
  // Specialized state
  'In progress', 'Cashed', 'ended', 'Abandoned', 'Already a fact',
  // clue domain specific(§5.2)
  'Buried', 'Shown', 'Received', 'abandoned',
] as const

export const ARTIFACT_STATES = [
  'Candidate', 'Confirmed', 'Need to review', 'Returned', 'replaced', 'Approved pending filing', 'Finalized', 'Expired',
] as const

export const EPHEMERAL_STATES = [
  'Assembling', 'Duan Qibei', 'Duan Youque', 'There is conflict', 'Expired', 'Consumed', 'Waiting for final design', 'Already incorporated/Split',
] as const

export type StateFamily = 'planning family' | 'Artifact family' | 'Round family'

export function familyOf(state: string): StateFamily | null {
  if ((PLANNING_STATES as readonly string[]).includes(state)) return 'planning family'
  if ((ARTIFACT_STATES as readonly string[]).includes(state)) return 'Artifact family'
  if ((EPHEMERAL_STATES as readonly string[]).includes(state)) return 'Round family'
  return null
}

/** Verify:The state must be in the vocabulary and have the correct family(D56⑪:Wrong identification of family members is a violation of regulations). */
export function assertState(state: string, expected: StateFamily): void {
  const fam = familyOf(state)
  if (fam === null) {
    throw new Error(`Status "${state}"Not hereVocabulary list of three ethnic groupswithin(Format specification §7.3,It is forbidden to create synonyms)`)
  }
  if (fam !== expected) {
    throw new Error(`Status "${state}genus${fam},Expectation${expected}(D56⑪ family check)`)
  }
}

/** Recent window entry status(Format specification §7.3 Mojo):Plan family confirmed/Tentative + Round familythreestate. */
export const WINDOW_ENTRY_STATES = ['Confirmed', 'Tentative', 'Consumed', 'Expired', 'Waiting for final design'] as const

export function isWindowEntryReady(state: string): boolean {
  return state === 'Confirmed' // 「accessibleDetailed outline"Judgment(Derive table rows 1)
}
