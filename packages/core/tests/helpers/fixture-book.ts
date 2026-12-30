/**
 * scale fixture Position Builder(supply assembly-scale Wait for test reuse):
 * N Chapter finalized book--Confirm the details of each chapter/final chapter/Chapter summary,per chapter 6 ledger(story line/character arc/Commitment to each 1,clues 3),
 * 3 timeline;Recent chapter entries remain active,Forward entry has been honored/Received,Guaranteed slicingYesboundary.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { paths, seedMinDesign, serializeDocument } from '../../src/index'

function pad4(n: number): string {
  return String(n).padStart(4, '0')
}

function outlineBody(chapter: number): string {
  return [
    '# Chapter details', '', '## positioning segment', '', '### Source fields and merge relationships', `Chapter${chapter}, a single chapter takes over the city gate interrogation of the previous chapter and does not include other windows.`, '',
    '### Chapter function', '', '- [Hard〕openingpointnameProtagonistShow up', '- [Hard〕Gatekeeper veteranofCross-examinationMustComplete', '- [soft〕shopoutUnusual noise at the city gateofAftertaste', '- [freedom〕Yesbringonetwosentence market line drawing', '',
    '### perspective and focus', 'The protagonist has a limited perspective, and the focus is on the differences between the attack and defense of the interrogation and the city gate, without overstepping his authority and writing about the inside of the defenders.', '',
    '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'It starts from the protagonist\'s arrival at the city gate and ends when he discovers something strange; he does not write about what happened after entering the city.', '',
    '### Storyline and Commitment Distribution', 'Promote the main line commitment: find out the source of the abnormal noise; maintain the existing rhythm of the caravan branch line, and do not add new branches.', '',
    '### information boundary', 'Only what the protagonist saw and heard is disclosed; the true source of the abnormal noise is not revealed in this chapter, and the defenders\' deployment is only superficial.', '',
    '### Mood and Rhythm Targets', 'The first section lays out the market gently, the middle section gradually tightens up, and the last section closes with an abnormal sound to leave the hook.', '',
    '### Precondition check results', 'The source and window have been checked, and the pre-settings are not left blank; the gatekeeper veteran character is ready.', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: opening', '- characters: Protagonist', '- time and space: city gate', '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
    '### unit 2', '',
    '- target: Cross-examination', '- characters: Protagonist,gatekeeper veteran', '- time and space: Inside the city gate', '- action/conflict: veterandiskCheck,ProtagonistShouldYes', '- Information disclosure: general documents', '- status change: From blocking to releasing', '',
    '### unit 3', '',
    '- target: wrap up', '- characters: Protagonist', '- time and space: Chengmen Cave', '- action/conflict: Notice abnormal noise', '- Information disclosure: Abnormal noise details', '- status change: alert to action', '',
  ].join('\n')
}

export function writeFixtureOutline(root: string, volume: number, chapter: number): void {
  const file = path.join(root, paths.ConfirmDetails(volume, chapter, `Chapter${chapter}`))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, serializeDocument({ Status: 'Confirmed', Version: 1, SourceCited: ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] }, outlineBody(chapter)))
}

export function makeFixtureBook(root: string, chapters: number, opts?: { readonly NumberOfChaptersPerVolume?: number; readonly WritingAChapter?: readonly number[] }): void {
  const perVolume = opts?.NumberOfChaptersPerVolume ?? 50
  seedMinDesign(root)
  // Protagonist entry realistic(Detailed source citations → World book sliced into public segments)
  fs.mkdirSync(path.join(root, 'WorldBook', 'Profile'), { recursive: true })
  fs.writeFileSync(path.join(root, 'WorldBook', 'Profile', 'Protagonist.md'), serializeDocument({
    Name_2: 'Protagonist', Type: 'Profile', Nature: 'settings', Status: 'Confirmed',
  }, [
    'The protagonist carries with him half a bronze talisman of unknown origin.', 'Personality: Talk less but be precise, look first and then act; when in danger, give priority to getting out rather than fighting head-on.',
    'Skills: Good at throwing punches and daggers in the market, not good at running on the road.', 'The current goal: to enter the city with the official documents and find out the abnormal noise at the city gate.',
  ].join('\n')), 'utf-8')
  // real size contract(ten sectionsin「Tentative and Warning"tocontracttwodepartmentwithoutlinesegmentforpublictotalBottom)
  fs.writeFileSync(path.join(root, paths.Contract()), serializeDocument({ Status: 'Confirmed' }, [
    '# contract', '',
    '## Narrative style and writing style', '',
    'The whole story proceeds from the protagonist\'s limited perspective, with short sentences, pictures first, and no explanation of emotions.', 'The character of the dialogue: the protagonist speaks less but accurately, while the veteran speaks more and convolutedly; the cross-examination scenes are mainly short sentences, without lengthy explanations.', 'The description of the scene is limited to three sentences, leaving the words to the confrontation and transition; the description of the market only uses two channels: sound and smell.', 'Chapter endings always focus on unresolved actions, and no concluding narration is written.', 'The numbers and names remain consistent with the previous text: popular documents, bronze talismans, and garrison numbers cannot be changed out of thin air.', '',
    '## Creative forbidden areas and non-negotiable items', '',
    '- [Hard〕ProtagonistNot alloweddeath', '- [Hard〕Abnormal noiseoftrueSourceinend of volumebeforeNot allowedreveal', '- [Hard〕NoUsenowpronounsink', '- [soft〕Garrison organizationDetailsNoExpand', '- [soft〕Nopasseddegree stackingidentitymystery', '',
  ].join('\n')), 'utf-8')
  const ledger: Record<string, string[]> = {
    StoryLine: ['# story line'],
    CharacterArc: ['# character arc'],
    Commitment: ['# Commitment'],
    Clues: ['# clues'],
  }
  const timeline: string[] = ['# timeline']
  const volumes = new Set<number>()
  for (let i = 1; i <= chapters; i += 1) {
    const Volume = Math.floor((i - 1) / perVolume) + 1
    volumes.add(Volume)
    const ChapterName = `Chapter${i}`
    const recent = i > chapters - 10
    const ensure = (rel: string): void => fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    writeFixtureOutline(root, Volume, i)
    if (opts?.WritingAChapter?.includes(i)) continue
    ensure(paths.FinalChapter(Volume, i, ChapterName))
    ensure(paths.ChapterSummary(Volume, i, ChapterName))
    const finalBody = `No.${i}Zhang ZhengwenBeginning.

${'The plot advances according to the detailed outline.'.repeat(60)}

this chapterwrap upatcity gate,ProtagonistRightwantEntering the city.
`
    fs.writeFileSync(path.join(root, paths.FinalChapter(Volume, i, ChapterName)), serializeDocument({ Status: 'Finalized', Version: 1 }, finalBody), 'utf-8')
    fs.writeFileSync(
      path.join(root, paths.ChapterSummary(Volume, i, ChapterName)),
      `# Chapter summary

No.${i}Chapter summary:Protagonistincity gateCross-examinationinsendAbnormal condition,Clues advance.ChapterendStatus:Protagonistincity gate,RightwantEntering the city,Unresolved abnormal noise.
`,
      'utf-8',
    )
    const activeMark = recent ? 'In progress' : 'Cashed'
    ledger['StoryLine'].push(`
## Main line-${i}
Status:${activeMark}
Plan source:outline#${i}
### Text
No.${i}ChapterMain lineadvance.
`)
    ledger['CharacterArc'].push(`
## arc light-${i}
Status:${activeMark}
Plan source:outline#${i}
### Text
No.${i}Chaptercharacter arcadvance.
`)
    ledger['Commitment'].push(`
## Commitment-${i}
Status:${activeMark}
Plan source:outline#${i}
### Text
No.${i}ChapterCommitmentadvance.
`)
    for (const n of [1, 2, 3]) {
      ledger['Clues'].push(`
## clues-${i}-${n}
Status:${recent ? 'Buried' : 'Received'}
Plan source:outline#${i}
embedding point:No.${i}Chapter
Expected redemption range:No.${i}-${i + 2}Chapter
### Text
No.${i}Chapter clues${n}bury.
`)
    }
    for (const n of [1, 2, 3]) {
      const hit = n === 1 && i % 50 === 0
      timeline.push(`\n## ${hit ? 'Unusual noise at the city gate' : `event-${i}-${n}`}
event:${hit ? 'Strange noise at the city gate' : `No.${i}chapter event${n}`}
Chapter number:No.${pad4(i)}Chapter
### Text
${hit ? 'The protagonist noticed the strange noise at the city gate.' : `No.${i}chapter event${n}records.`}\n`)
    }
  }
  for (const [kind, lines] of Object.entries(ledger)) {
    fs.mkdirSync(path.dirname(path.join(root, paths.Ledger(kind as 'StoryLine'))), { recursive: true })
    fs.writeFileSync(path.join(root, paths.Ledger(kind as 'StoryLine')), `${lines.join('\n')}\n`, 'utf-8')
  }
  fs.writeFileSync(path.join(root, paths.Ledger('Timeline')), `${timeline.join('\n')}\n`, 'utf-8')
  for (const Volume of volumes) {
    fs.writeFileSync(
      path.join(root, paths.VolumeSummary(Volume)),
      `# Volume summary

No.${String(Volume).padStart(2, '0')}Volume so far: The protagonist bases himself on the investigation, the clues of the abnormal noise at the city gate gradually accumulate, the caravan branch and the undercurrent of the defenders run parallel.`,
      'utf-8',
    )
    fs.writeFileSync(
      path.join(root, paths.Outline(Volume)),
      [
        '# outline', '',
        '## narrative structure [Confirmed〕', '',
        `- openVolume 3Chapterstand stillcity gatediskCheckofdailywithundercurrent(Chapter${(Volume - 1) * perVolume + 1}Starting; starting chapter of this volume:${Array.from({ length: Math.min(2, chapters - (Volume - 1) * perVolume) }, (_, i) => `Chapter${(Volume - 1) * perVolume + i + 1}`).join(',')})`, '',
        '## arc [Leave blank〕', '',
        '- In the volume, the caravan branch is used to adjust the rhythm.', '',
        '## Clues advance [Leave blank〕', '',
        '- The last three chapters of the volume wrap up the clues of abnormal noises', '- Keep continuous time between fields within one day', '- Caravan receptionpointofspecificlocation[Tentative〕', '- garrisonChangepostofemptyfilemoment[Tentative〕', '- veteranofoldbelongs to FanNo.[Leave blank〕', '',
        '## Cash out at the end of the roll [Leave blank〕', '',
        `No.${String(Volume).padStart(2, '0')}The volume advances the main plot to the climax at the end of the volume: the abnormal sound at the city gate reveals the inside story of the defenders. The protagonist stands between interrogation and counter-inquiry, fulfilling the promise of investigation made at the beginning of the volume. Leave a cross-roll hook at the end of the roll.`, '',
      ].join('\n'),
      'utf-8',
    )
  }
}
