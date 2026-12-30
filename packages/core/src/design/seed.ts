/**
 * test/Walkthrough using empty shell design writer:ReservePlaceholderConfirmstateandhistoryTemplate,VerifycontentMissingofreport.
 * NosendMingplot,alsoNorepresentReady to write;trueAuthorprocessNot allowedUse.
 */

import { ContractPartSix, LayoutInEightVolumes, StorySkeletonNineParts } from '../derive/design'
import { writeFileAtomic } from '../repo/atomic'
import { pad } from '../repo/paths'
import { writeContract } from './contract'
import { planTimelineBody, writePlanTimeline, writeRecentWindow, writeVolumeOutline } from './volume'
import { ensureModulesDeclared, writeEntry } from './worldbook'
import { bookWriter } from '../repo/atomic'

export interface SeedMinDesignInput {
  readonly Volume?: number
  readonly Field_2?: string
}

function seedMinDesignLocked(bookRoot: string, input: SeedMinDesignInput = {}): void {
  const Volume = input.Volume ?? 1
  const Field_2 = input.Field_2 ?? 'opening mission'

  const parts = Object.fromEntries(ContractPartSix.map((n) => [n, { state: 'Confirmed' as const }]))
  writeContract(bookRoot, parts)

  ensureModulesDeclared(bookRoot)
  writeEntry(bookRoot, 'Profile', 'Protagonist', {
    Type: 'Characters',
    Nature: 'Plan_2',
    Status: 'Confirmed',
    Source_2: 'Dialogue and co-creation',
  })
  writeEntry(bookRoot, 'world rules', 'basic rules', {
    Type: 'Rules',
    Nature: 'Plan_2',
    Status: 'Confirmed',
    Source_2: 'Dialogue and co-creation',
  })

  writeFileAtomic(
    bookRoot,
    'outline/Story skeleton.md',
    ['# Story skeleton', '', ...StorySkeletonNineParts.map((n) => `- ${n} [Confirmed〕`), ''].join('\n'),
  )
  // volumeOKBelong「story stage assignment"Section(Task21 F21-3):The volume allocation statement recognizes only this section;explicitrow levelFormatunchanged.
  writeFileAtomic(
    bookRoot,
    'outline/Volume layout.md',
    [
      '# Volume layout',
      '',
      ...LayoutInEightVolumes.flatMap((n) => (n === 'story stage assignment' ? [`## ${n}`, '', `- volume${pad(Volume)} [Confirmed〕`] : [`## ${n} [Leave blank〕`])),
      '',
    ].join('\n'),
  )

  writeVolumeOutline(bookRoot, Volume, [
    '# outline',
    '',
    '## narrative structure [Confirmed〕',
    '',
    `- ${Field_2}: The opening chapter enters the narrative window of this volume.`,
    '',
    '## arc [Leave blank〕',
    '',
    '## Clues advance [Leave blank〕',
    '',
    '## Cash out at the end of the roll [Leave blank〕',
    '',
  ].join('\n'))
  writePlanTimeline(bookRoot, Volume, planTimelineBody({
    windowEvents: [{ Name_2: Field_2, Successively: 'First' }],
    anchors: [{ Name_2: 'End of volume anchor point' }],
  }))
  writeRecentWindow(bookRoot, Volume, [{ Name_2: Field_2, Status: 'Confirmed' }])
}

export const seedMinDesign = bookWriter(seedMinDesignLocked)
