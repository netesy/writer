/**
 * M0 Two deterministic checks:text specification + Setup and timing check.
 */

import { classifyHardConstraint, parseOutline, type Finding } from '@webnovel/core'
import { makeFinding } from './finding'
import { getCheck, registerCheck, type CheckInput, type CheckModule } from './registry'

export const TextSpecificationCheckName = 'TextSpecificationCheck'
export const SettingAndTimingCheckName = 'SetupAndTimingCheck'
export const M0_REQUIRED_CHECKS = [TextSpecificationCheckName, SettingAndTimingCheckName] as const

const BANNED = ['To sum up', 'It is worth noting that'] as const

/** It was found that the item number is the locator within the single wheel module,byProducerunifygenerate. */
export function findingId(ReviewNumber: string, ModuleName: string, n: number): string {
  return `${ReviewNumber}-${ModuleName}-${n}`
}

export function runTextNorm(input: CheckInput): Finding[] {
  const body = input.ManuscriptToBeReviewed.replace(/\r\n/g, '\n')
  const out = []
  let n = 1
  const length = input.LengthCheck
  if (length && (length.Result === 'Too short' || length.Result === 'Longer' || length.Result === 'Configuration error')) {
    const policy = length.Agreement
    const configError = policy.Status === 'Configuration error'
    const detail = 'Range' in policy
      ? `Text length${length.Result}:Actual measurement ${length.ActualMeasuredNumberOfEnglishCharacters} English characters,contracttarget ${policy.Range.TargetNumberOfEnglishCharacters},range ${policy.Range.MinimumNumberOfEnglishCharacters}–${policy.Range.MaximumNumberOfEnglishCharacters},${length.Result === 'Too short' ? 'less than the lower limit' : 'Exceed the upper limit'} ${length.Difference} English characters`
      : `The work contract chapter length configuration error:${configError ? policy.Reason : 'Unable to parse'}`
    out.push(makeFinding({
      ReviewNumber: input.ReviewNumber, ModuleName: TextSpecificationCheckName,
      DiscoveryNumber: findingId(input.ReviewNumber, TextSpecificationCheckName, n++),
      Severity: 'low', IsItRecommendedToBlock: false,
      EvidenceLocation: configError ? policy.Source_2 : 'TextNumber of English characters(Does not contain frontmatter and draft candidate facts)',
      BasedOnMaterialsAndVersions: `${input.MaterialVersion};${policy.Source_2}${policy.SourceHash ? `@${policy.SourceHash}` : ''}`,
      ProblemStatement: detail, ScopeOfInfluence: configError ? 'work contract' : 'Text_2', UncertaintyStatement: '',
      ModificationSuggestions: configError ? 'Check the three values of the chapter length of the work contract and correct them with the original contract update tool.' : 'Combined with the tasks of this chapter, check whether it needs to be streamlined, add cause and effect, or adjust the details; reasonable length can be retained by the author, and no automatic cutting or wording will be done.',
      SuggestedReturnNode: configError ? 'The work sets the tone' : 'Revise the manuscript', SuggestionReviewModule: TextSpecificationCheckName, MaterialIntegrity: configError ? 'incomplete' : 'complete',
    }))
  }
  if (body.trim() === '') {
    out.push(makeFinding({
      ReviewNumber: input.ReviewNumber,
      ModuleName: TextSpecificationCheckName,
      DiscoveryNumber: findingId(input.ReviewNumber, TextSpecificationCheckName, n++),
      Severity: 'high',
      IsItRecommendedToBlock: true,
      EvidenceLocation: 'Full text of manuscript awaiting review',
      BasedOnMaterialsAndVersions: input.MaterialVersion,
      ProblemStatement: 'The text of the manuscript to be reviewed is empty',
      ScopeOfInfluence: 'Text_2',
      UncertaintyStatement: '',
      ModificationSuggestions: 'Supplement the text',
      SuggestedReturnNode: 'writing',
      SuggestionReviewModule: TextSpecificationCheckName,
      MaterialIntegrity: 'complete',
    }))
  }
  for (const phrase of BANNED) {
    if (body.includes(phrase)) {
      out.push(makeFinding({
        ReviewNumber: input.ReviewNumber,
        ModuleName: TextSpecificationCheckName,
        DiscoveryNumber: findingId(input.ReviewNumber, TextSpecificationCheckName, n++),
        Severity: 'in',
        IsItRecommendedToBlock: false,
        EvidenceLocation: phrase,
        BasedOnMaterialsAndVersions: input.MaterialVersion,
        ProblemStatement: `Remaining cliches "${phrase}"`,
        ScopeOfInfluence: 'Text_2',
        UncertaintyStatement: '',
        ModificationSuggestions: `Delete "${phrase}"`,
        SuggestedReturnNode: 'Revise the manuscript',
        SuggestionReviewModule: TextSpecificationCheckName,
        MaterialIntegrity: 'complete',
      }))
    }
  }
  if (/ {2,}/.test(body)) {
    out.push(makeFinding({
      ReviewNumber: input.ReviewNumber,
      ModuleName: TextSpecificationCheckName,
      DiscoveryNumber: findingId(input.ReviewNumber, TextSpecificationCheckName, n++),
      Severity: 'low',
      IsItRecommendedToBlock: false,
      EvidenceLocation: 'consecutive spaces',
      BasedOnMaterialsAndVersions: input.MaterialVersion,
      ProblemStatement: 'The text contains consecutive spaces',
      ScopeOfInfluence: 'Text_2',
      UncertaintyStatement: '',
      ModificationSuggestions: 'merge into single space',
      SuggestedReturnNode: 'Revise the manuscript',
      SuggestionReviewModule: TextSpecificationCheckName,
      MaterialIntegrity: 'complete',
    }))
  }
  return out
}

/**
 * Hard constraint checking(F1 contract,2026-09-05):Classify item by item,NoConstrain the original sentencewhenTextevidence.
 * - appear/Prohibited categories:term The literal determination of is a deterministic conclusion of an explicit rule(Source=Rule name+Constrain the original sentence);
 * - Categories requiring review:Semantically constrained deterministic code cannot be determined,produceout「Requires review"Discoveryhand overSemanticsreview--
 *   Not pretending to pass,alsoNoDisguise asviolate.
 */
export function runCanonCheck(input: CheckInput): Finding[] {
  const rules = parseOutline(input.DetailedOutline).constraints
    .filter((c) => c.mark === 'Hard')
    .map((c) => classifyHardConstraint(c.line))
  const out = []
  let n = 1
  for (const rule of rules) {
    if (rule.kind === 'RequiresReview') {
      out.push(makeFinding({
        ReviewNumber: input.ReviewNumber,
        ModuleName: SettingAndTimingCheckName,
        DiscoveryNumber: findingId(input.ReviewNumber, SettingAndTimingCheckName, n++),
        Severity: 'in',
        IsItRecommendedToBlock: false,
        EvidenceLocation: 'Awaiting semantic review (no definite text position)',
        BasedOnMaterialsAndVersions: input.MaterialVersion,
        ProblemStatement: `Requires review:hard constraints「${rule.Source}"forSemantic classconstraint,Deterministic code cannot be determined`,
        ScopeOfInfluence: 'Text_2',
        UncertaintyStatement: 'Semantic class constraints cannot be determined by deterministic code,Literal inclusion cannot be used as a substitute for semantic judgment',
        ModificationSuggestions: 'Send a semantic review subagent to check this constraint,and give disposal',
        SuggestedReturnNode: 'Review',
        SuggestionReviewModule: SettingAndTimingCheckName,
        MaterialIntegrity: 'complete',
      }))
      continue
    }
    const Hit = input.ManuscriptToBeReviewed.includes(rule.term)
    if (rule.kind === 'appear' && !Hit) {
      out.push(makeFinding({
        ReviewNumber: input.ReviewNumber,
        ModuleName: SettingAndTimingCheckName,
        DiscoveryNumber: findingId(input.ReviewNumber, SettingAndTimingCheckName, n++),
        Severity: 'high',
        IsItRecommendedToBlock: true,
        EvidenceLocation: rule.term,
        BasedOnMaterialsAndVersions: input.MaterialVersion,
        ProblemStatement: `hard constraints(Appearance rules)not satisfied:TextNot yetappear「${rule.term}".Constrain the original sentence:${rule.Source}`,
        ScopeOfInfluence: 'Text_2',
        UncertaintyStatement: '',
        ModificationSuggestions: `Add "${rule.term}"Correspondcontent,or a proposal to amend the constraint`,
        SuggestedReturnNode: 'Revise the manuscript',
        SuggestionReviewModule: SettingAndTimingCheckName,
        MaterialIntegrity: 'complete',
      }))
      continue
    }
    if (rule.kind === 'prohibited' && Hit) {
      const at = input.ManuscriptToBeReviewed.indexOf(rule.term)
      const Fragment = input.ManuscriptToBeReviewed.slice(Math.max(0, at - 20), at + rule.term.length + 20)
      out.push(makeFinding({
        ReviewNumber: input.ReviewNumber,
        ModuleName: SettingAndTimingCheckName,
        DiscoveryNumber: findingId(input.ReviewNumber, SettingAndTimingCheckName, n++),
        Severity: 'high',
        IsItRecommendedToBlock: true,
        EvidenceLocation: Fragment,
        BasedOnMaterialsAndVersions: input.MaterialVersion,
        ProblemStatement: `hard constraints(no rules)violated:prohibitedword "${rule.term}"appearinText.Constrain the original sentence:${rule.Source}`,
        ScopeOfInfluence: 'Text_2',
        UncertaintyStatement: '',
        ModificationSuggestions: `Delete or rewrite "${rule.term}"Relatedcontent,or a proposal to amend the constraint`,
        SuggestedReturnNode: 'Revise the manuscript',
        SuggestionReviewModule: SettingAndTimingCheckName,
        MaterialIntegrity: 'complete',
      }))
    }
    // appear and hit / banned and missed → Explicit rules passed,No discovery items(Passing is also a classification conclusion,silence means passing)
  }
  return out
}

export const TextSpecificationCheck: CheckModule = {
  Name_2: TextSpecificationCheckName,
  WhatToInterrogate: 'Rhetoric, continuous spaces, blank manuscripts, contractual chapter length',
  DependOnMaterial: ['ManuscriptToBeReviewed'],
  ExecutionForm: 'deterministic code',
  ScopeOfApplication: 'Chapter',
  run: runTextNorm,
}

export const SetupAndTimingCheck: CheckModule = {
  Name_2: SettingAndTimingCheckName,
  WhatToInterrogate: 'Does the hard constraint fall on the manuscript to be reviewed?',
  DependOnMaterial: ['ManuscriptToBeReviewed', 'ConfirmDetails'],
  ExecutionForm: 'deterministic code',
  ScopeOfApplication: 'Chapter',
  run: runCanonCheck,
}

/** 8 aSemanticsreview(Isolator Agent form,peopleSet/Made by skill bear,§11.1). */
const ReviewModule: ReadonlyArray<{ readonly Name_2: string; readonly WhatToInterrogate: string; readonly skill: string }> = [
  { Name_2: 'Chapter structure review', WhatToInterrogate: 'Chapter completion and structural integrity', skill: 'Chapter structure review' },
  { Name_2: 'Character and relationship review', WhatToInterrogate: 'The characters are loyal to their design and the relationships are foreshadowed.', skill: 'Character and relationship review' },
  { Name_2: 'Plot and cause and effect review', WhatToInterrogate: 'The chain of events is self-consistent and the suspense turns are believable.', skill: 'Plot and cause and effect review' },
  { Name_2: 'Information disclosure review', WhatToInterrogate: 'Information boundaries, disclosure rhythm, confidentiality and integrity', skill: 'Information disclosure review' },
  { Name_2: 'Clues and foreshadowing review', WhatToInterrogate: 'bury/maintain/Cashing out is consistent with the ledger', skill: 'Clues and foreshadowing review' },
  { Name_2: 'Rhythm and tension review', WhatToInterrogate: 'Rhythm Curves and Tension Management', skill: 'Rhythm and tension review' },
  { Name_2: 'Readers promise to review', WhatToInterrogate: 'Readers\' promises fulfilled', skill: 'Readers promise to review' },
  { Name_2: 'Review of style and expression', WhatToInterrogate: 'The writing style is appropriate and the expression is accurate', skill: 'Review of style and expression' },
]

/** The author personally writes back the discovery item's channel:foreverNoAutomatically run,NoenterDefaultPlan,NocardCompletestate(design §5.3). */
export const AuthorOpinionModuleName = 'AuthorSOpinion'
export const AuthorSOpinion: CheckModule = {
  Name_2: AuthorOpinionModuleName,
  WhatToInterrogate: 'Author-initiated findings or rejection of subagent findings',
  DependOnMaterial: [],
  ExecutionForm: 'Author',
  ScopeOfApplication: 'Chapter',
}

export function registerDefaultChecks(): void {
  if (getCheck(TextSpecificationCheckName) === undefined) registerCheck(TextSpecificationCheck)
  if (getCheck(SettingAndTimingCheckName) === undefined) registerCheck(SetupAndTimingCheck)
  if (getCheck(AuthorOpinionModuleName) === undefined) registerCheck(AuthorSOpinion)
  for (const m of ReviewModule) {
    if (getCheck(m.Name_2) === undefined) {
      registerCheck({
        Name_2: m.Name_2,
        WhatToInterrogate: m.WhatToInterrogate,
        DependOnMaterial: ['ManuscriptToBeReviewed', 'DetailedOutline', 'mission evidence'],
        ExecutionForm: 'Isolator Agent',
        skill: m.skill,
        ScopeOfApplication: 'Chapter',
      })
    }
  }
}
