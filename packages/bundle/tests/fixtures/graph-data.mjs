import * as fs from 'node:fs'
import * as path from 'node:path'

/** Explicit synthetic settlement records for the isolated UI book only. */
export function seedGraphFixture(book) {
  const put = (relative, value) => {
    const file = path.join(book, relative)
    if (fs.existsSync(file)) return
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, value)
  }
  put('world book/Profile/Lin Zhou.md', '---\nName: Lin Zhou\nType: characters\nnature: facts\nStatus: Already a fact\nSource: No.2Chapter\nStarting chapter: 2\nDisclosure Chapter: 2\n---\ninferryWaitwaitold friend.')
  put('world book/Profile/Shen Qing.md', '---\nName: Shen Qing\nType: characters\nnature: facts\nStatus: Already a fact\nSource: No.3Chapter\nStarting chapter: 3\nDisclosure Chapter: 3\n---\nbringComefarSquareofletters.')
  put('world book/Character relationship/ferry covenant.md', '---\nName: ferry covenant\nType: Character relationship\nnature: facts\nStatus: Already a fact\nSource: No.3Chapter\nStarting chapter: 3\nInvalid seal: 6\nDisclosure Chapter: 3\nBoth parties to the relationship: [Lin Zhou, Shen Qing]\nrelationship: allies\n---\nAcceptanceuserecord:two peopleinferryenter intoCovenant,No.6Chapterend.')
  put('ledger/clues.md', '# clues\n\n## The destination of old letters\nType: clues\nStatus: Buried\nSource: No.3Chapter\n### Text\n[[Lin Zhou]] receiveArriveonesealold letter.\n\n## The destination of old letters\nType: clues\nStatus: Received\nSource: No.6Chapter\n### Text\n[[Shen Qing]] DescriptionGot itThe destination of old letters.')
  put('ledger/timeline.md', '# timeline\n\n## Meeting at the ferry\nSource: No.3Chapter\n### Text\n[[Lin Zhou]] Meet at the ferry [[Shen Qing]].\n\n## Old letters revealed\nSource: No.6Chapter\n### Text\n[[Shen Qing]] DescriptionOrigin of letter,[[Lin Zhou]] learn the truth.')
}
