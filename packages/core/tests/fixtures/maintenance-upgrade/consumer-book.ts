/** Synthetic ready-design book containing frozen historical serializer outputs and labeled edge variants. */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { scaffoldBookFiles } from '../../../src/book/scaffold'
import { parseDocument, serializeDocument } from '../../../src/repo/frontmatter'
import { paths } from '../../../src/repo/paths'
import { writeReadyDesign } from '../ready-design'

const fixtures = fileURLToPath(new URL('.', import.meta.url))
const historical = (name: string): string => fs.readFileSync(path.join(fixtures, `historical-${name}.md`), 'utf8')
export const consumerBookId = 'upgrade-consumer-fixture'
export const consumerKey = { Volume: 1, Chapter: 4, ChapterName: 'Departure at low tide' } as const
export const laterConsumerKey = { Volume: 1, Chapter: 9, ChapterName: 'meet again' } as const

export const putConsumerFile = (root: string, relative: string, text: string): void => {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text)
}
export const readConsumerFile = (root: string, relative: string): string => fs.readFileSync(path.join(root, relative), 'utf8')
export const consumerGit = (root: string, ...args: string[]): string => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
}).trim()

function outline(name: string): string {
  return [
    '# Chapter details', '', '## positioning segment', '',
    '### Source fields and merge relationships', `${name}, single chapter undertakes`, '',
    '### Chapter function', 'Tracing old ferry cases from old ferry tickets', '',
    '### perspective and focus', 'Lin Zhou\'s perspective', '',
    '### Space-time anchoring', 'ferry, early morning', '',
    '### start and end boundaries', 'From arrival at the ferry to departure by boat', '',
    '### Storyline and Commitment Distribution', 'Trace the origin of the copper bell', '',
    '### information boundary', 'Only disclose what Lin Zhou already knows', '',
    '### Mood and Rhythm Targets', 'Restrain narration and leave questions', '',
    '### Precondition check results', 'Source and window checked', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: find the ferryman', '- characters: Lin Zhou', '- time and space: ferry',
    '- action/conflict: Ask about old ferry tickets', '- Information disclosure: The copper bell leaves a clue', '- status change: From waiting to departure', '',
  ].join('\n')
}

export function createConsumerBook(workspace: string): string {
  const root = path.join(workspace, 'test book')
  fs.mkdirSync(root)
  scaffoldBookFiles(root, { Status: 'Confirmed', CoreIdeas: 'Old ferry tickets at the ferry lead to old disappearances.', SubjectMatterAndTargetReaders: 'Fantasy stories for adult readers.' }, { bookId: consumerBookId })
  const concept = readConsumerFile(root, paths.IdeaSnapshot())
  writeReadyDesign(root)
  putConsumerFile(root, paths.IdeaSnapshot(), concept)
  const contract = parseDocument(readConsumerFile(root, paths.Contract()))
  if (!contract.ok) throw new Error(contract.detail)
  const { BookstoreFormatVersion: _format, ...contractFields } = contract.data.fields
  putConsumerFile(root, paths.Contract(), '\uFEFF' + serializeDocument({ ...contractFields, Version: 7, ParentVersion: 6 }, contract.data.body).replace(/\n/g, '\r\n'))
  for (const [module, name] of [['Profile', 'Protagonist'], ['world rules', 'basic rules']] as const) {
    const relative = `world book/${module}/${name}.md`, original = parseDocument(readConsumerFile(root, relative))
    if (!original.ok) throw new Error(original.detail)
    putConsumerFile(root, relative, serializeDocument({ Name_2: name, Type: module, Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation', Version: 1 }, original.data.body))
  }
  putConsumerFile(root, 'world book/Profile/Lin Zhou.md', historical('worldbook'))
  for (const key of [consumerKey, laterConsumerKey]) putConsumerFile(root, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName), serializeDocument({
    Identity: key, Status: 'Confirmed', Version: 2, ParentVersion: 1,
    SourceCited: ['work contract/contract.md@7', 'world book/Profile/Lin Zhou.md@4'],
  }, outline(key.ChapterName)))
  putConsumerFile(root, paths.RecentWindow(1), '# recent window\n- Departure at low tide [Confirmed〕\n- meet again [Confirmed〕\n')
  putConsumerFile(root, paths.PlanningTimeline(1), '# planning timeline\n## window overlay\n- Meeting at the ferry\n## anchor point outside window\n- meet again\n')

  // Boundary variants of original serializer output: explicit references, old entries
  // outside the recent-item budget, a future event, and a future clue update.
  const baseTimeline = historical('timeline')
  const first = baseTimeline.replace('Event: Lin Zhou met the ferryman at the ferry', 'event:[[Lin Zhou]] Meet the ferryman at the ferry')
  const filler = Array.from({ length: 24 }, (_, index) => baseTimeline.slice(baseTimeline.indexOf('## '))
    .replace('## Meeting at the ferry', `## Archives${index}`)
    .replace('Event: Lin Zhou met the ferryman at the ferry', `Event: side event${index}`)
    .replace('Time: Early next morning', 'Time: At nightfall')
    .replace('The two met and set off after the third tide.', `record from another place${index}.`)).join('\n')
  const future = baseTimeline.slice(baseTimeline.indexOf('## ')).replace('## Meeting at the ferry', '## meet again')
    .replaceAll('0003', '0009').replace('Event: Lin Zhou met the ferryman at the ferry', 'event:[[Lin Zhou]] Received second letter at Future Ferry')
    .replace('The two met and set off after the third tide.', 'This paragraph is only visible after Chapter 9.')
  putConsumerFile(root, paths.Ledger('Timeline'), first + '\n' + filler + '\n' + future)
  const clue = historical('clue')
  putConsumerFile(root, paths.Ledger('Clues'), clue + '\n' + clue.slice(clue.indexOf('## ')).replace('Status: Buried', 'Status: Received').replaceAll('0003', '0009').replace('There is half a mark left on the stone.', 'Chapter 9 recognized the mark.'))
  putConsumerFile(root, 'book memory/decision making.md', historical('memory'))
  putConsumerFile(root, 'book memory/style of writing.md', historical('memory').replace('# decision making', '# style of writing').replace('Category: Decision', 'Category: style of writing')
    .replace('## Preserve the ferry perspective', '## ferry narrative').replace('Preserve the ferryman\'s observations and do not state his origins in advance.', 'The sound of the tide is preserved in a restrained narrative without explaining the origin of the ferryman in advance.'))
  putConsumerFile(root, 'book memory/%41.md', serializeDocument({ Name_2: '%41', Class: 'dialogue', Source_2: 'Author conversation', Status: 'Confirmed' }, 'The percent sign is part of the file name.'))
  putConsumerFile(root, paths.BookMemoryIndex(), historical('index') + '\nAuthor\'s note:oldofClassification entrancecontinueYesCheck.\n- [decision making](decision making.md) - Classification entrance\n- [style of writing](style of writing.md) - Classification entrance\n')
  consumerGit(root, 'init', '--quiet'); consumerGit(root, 'config', 'user.name', 'Fixture')
  consumerGit(root, 'config', 'user.email', 'fixture@example.invalid'); consumerGit(root, 'config', 'commit.gpgsign', 'false')
  consumerGit(root, 'config', 'core.hooksPath', '.git/hooks'); consumerGit(root, 'config', 'core.autocrlf', 'false')
  consumerGit(root, 'add', '.'); consumerGit(root, 'commit', '--quiet', '-m', 'vol: synthetic consumer baseline')
  return root
}

export function consumerSnapshot(root: string): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (directory: string): void => {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      const relative = path.posix.join(directory, entry.name)
      if (entry.isDirectory()) { result[relative + '/'] = 'directory'; walk(relative) }
      else result[relative] = createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex')
    }
  }
  walk(''); return result
}
