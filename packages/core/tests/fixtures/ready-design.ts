/** A real, short design for happy-path tests; seedMinDesign remains an empty-shell fixture. */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { ContractPartSix, StorySkeletonNineParts } from '../../src/derive/design'
import { parseDocument, serializeDocument } from '../../src/repo/frontmatter'
import { paths } from '../../src/repo/paths'

export function writeReadyDesign(root: string): void {
  const put = (file: string, text: string) => {
    const target = path.join(root, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, text)
  }
  const existing = fs.existsSync(path.join(root, paths.Contract())) ? parseDocument(fs.readFileSync(path.join(root, paths.Contract()), 'utf8')) : null
  const contract = ['Strange readers.', 'Use the copper bell to track down old cases.', 'Tenderness amidst tension.', 'The protagonist does not trade innocence for the truth.', 'Third person, restrained narration.', 'Not incorporating modern technology.']
  const skeleton = ['Track down the disappearance of my father.', 'The protagonist confronts the sect that is hiding an old case.', 'Look for clues first, and then enter the sect.', 'Peers move from suspicion to trust.', 'The old case is the main plot, and the growth of companions is the branch plot.', 'The bell records a sound from an old case.', 'The owner of the voice is revealed at the end of the volume.', 'The first volume unravels the origin of the copper bell.', 'The protagonist finally chooses to reveal the truth.']
  put(paths.IdeaSnapshot(), '# Conception\ncopper bellleadoutoldcase.\n')
  put(paths.Contract(), serializeDocument(existing?.ok ? existing.data.fields : {}, ContractPartSix.map((name, i) => `## ${name} [Confirmed〕
${contract[i]}\n`).join('\n')))
  put(paths.StorySkeleton(), StorySkeletonNineParts.map((name, i) => `## ${name} [Confirmed〕
${skeleton[i]}\n`).join('\n'))
  put('world book/module declaration.md', '# module declaration\n- Profile\n- world rules\n')
  put('world book/Profile/Protagonist.md', serializeDocument({ Status: 'Confirmed' }, 'A teenager searches for his missing father.'))
  put('world book/world rules/basic rules.md', serializeDocument({ Status: 'Confirmed' }, 'The copper bell only rings on rainy nights.'))
  put(paths.VolumeLayout(), '# Volume layout\n## story stage assignment\n- volume01:tracecopper bellofOrigin [Confirmed〕\n## Cohesion between volumes [Leave blank〕\n')
  put(paths.Outline(1), '# outline\n## narrative structure [Confirmed〕\nProtagonistfirstHear the bell,Investigate furtherSource.\n## arc [Leave blank〕\n## Clues advance [Leave blank〕\n## Cash out at the end of the roll [Leave blank〕\n')
  put(paths.PlanningTimeline(1), '# planning timeline\n## window overlay\n- Hearing copper bells on a rainy night\n## anchor point outside window\n- [Leave blank〕\n')
  if (!fs.existsSync(path.join(root, paths.RecentWindow(1)))) put(paths.RecentWindow(1), '- first meeting [Confirmed〕\n')
}
