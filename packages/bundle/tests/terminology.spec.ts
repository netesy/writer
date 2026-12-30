import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { personaText } from '../src/persona'

const repo = fileURLToPath(new URL('../../..', import.meta.url))
/** Glossary「don't write"oneColumninApplicable toTipswordwithToolsoutputofword(docs/maintenance/writing-style.md). */
const BANNED = ['son Agent', 'Subagent', 'Lord Agent', 'Book storage writer', 'Author agrees']

function files(dir: string, ext: RegExp): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...files(file, ext))
    else if (ext.test(entry.name)) out.push(file)
  }
  return out
}
/** Only string literals on non-comment lines are model-facing text. */
function literals(source: string): string {
  return source.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && !line.includes('BLACKLIST'))
    .flatMap((line) => line.match(/`(?:[^`\\]|\\.)*`|'(?:[^'\\]|\\.)*'/g) ?? []).join('\n')
}

describe('Terminologyunify(PR-7)', () => {
  it('Skills file does not contain glossary prohibited words', () => {
    for (const file of files(path.join(repo, 'packages/bundle/skills'), /\.md$/)) {
      const text = fs.readFileSync(file, 'utf8')
      for (const word of BANNED) expect(text.includes(word), `${path.relative(repo, file)} Contains「${word}"`).toBe(false)
      expect(/(?<![Wait for it])final package/.test(text), `${path.relative(repo, file)} Contains「final package” Janewrite`).toBe(false)
    }
  })

  it('persona and tool output strings do not contain glossary forbidden words', () => {
    expect(BANNED.some((word) => personaText.includes(word))).toBe(false)
    const sources = [
      ...files(path.join(repo, 'packages/bundle/src'), /\.ts$/).filter((file) => !file.includes(`${path.sep}client${path.sep}`)),
      ...files(path.join(repo, 'packages/core/src'), /\.ts$/),
    ]
    for (const file of sources) {
      const text = literals(fs.readFileSync(file, 'utf8'))
      for (const word of BANNED) expect(text.includes(word), `${path.relative(repo, file)} Contains「${word}"`).toBe(false)
    }
  })

  it('client Interface copy does not contain glossary prohibited words', () => {
    for (const file of files(path.join(repo, 'packages/bundle/src/client'), /\.(ts|tsx)$/)) {
      const visible = fs.readFileSync(file, 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')
      for (const word of BANNED) expect(visible.includes(word), `${path.relative(repo, file)} Contains「${word}"`).toBe(false)
    }
  })
})
