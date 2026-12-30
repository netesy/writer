import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzeMarkdown, checkFailures, loadGlossary, report } from '../style-check.mjs'
import { root } from '../version.mjs'

const glossary = {
  banned: [
    { term: 'main dialogue', preferred: 'main session' },
    { term: 'host', preferred: 'DSH' },
    { term: 'Troubleshooting', preferred: 'Troubleshooting' },
  ],
  allowances: ['host version'],
}

test('sentence splitter drops fragments shorter than 6 characters', () => {
  const result = analyzeMarkdown('Please open the study first. good. Then check whether the file name is correct!', glossary)
  assert.deepEqual(result.sentences.map(item => item.text), ['Please open the study first', 'Then check whether the file name is correct'])
})

test('top-level ordered items are steps and other prose is explanation', () => {
  const text = [
    'Read these instructions first. This paragraph tells you the range.',
    '',
    '1. Open the plugin page.successtime,listshowwriting workbench.',
    '   1. Nested actions are not individually upgraded to step sentences.',
    '2. Paste the installation logo.',
    '',
    '| Name | function |',
    '| --- | --- |',
    '| book warehouse | Save the table of contents of a book |',
  ].join('\n')
  const result = analyzeMarkdown(text, glossary)
  const steps = result.sentences.filter(item => item.kind === 'step').map(item => item.text)
  const notes = result.sentences.filter(item => item.kind === 'explain').map(item => item.text)
  assert.deepEqual(steps, ['Open the plugin page', 'On success, the list displays the writing workbench', 'Paste the installation logo'])
  assert.ok(notes.some(item => item.includes('Read this description first')))
  assert.ok(notes.some(item => item.includes('Nested actions are not individually upgraded to step sentences')))
  assert.ok(notes.some(item => item.includes('Save the table of contents of a book')))
  assert.equal(result.stepWithinLimit, steps.length)
  assert.ok(result.explainRatio >= 0.8)
})

test('banned terms ignore code, prompts, quoted interface text and allowed phrases', () => {
  const text = [
    'Return to the main conversation to continue.',
    '',
    '```',
    'main dialogue',
    '```',
    '',
    'run `main dialogue` command.',
    '',
    '> pleaseinmain dialogueinsidecontinuewrite.',
    '',
    '> [!NOTE]',
    '> Don\'treturn tomain dialogue.',
    '',
    'The interface says "Main Dialogue".',
    '',
    'Check the host version first, and then start the host.',
    '',
    'see [Troubleshooting](troubleshooting.md).',
  ].join('\n')
  const result = analyzeMarkdown(text, glossary)
  const hits = result.termHits.map(item => `${item.line}:${item.term}`).sort()
  assert.deepEqual(hits, ['1:main dialogue', '12:main dialogue', '16:host', '18:Troubleshooting'].sort())
})

test('report counts passive voice, double negatives and long paragraphs', () => {
  const text = [
    'The file is written to disk.',
    'You can\'t afford not to back up.',
    'This is not unimportant.',
    'This does not require confirmation.',
    '',
    'The first sentence describes the scope. The second sentence describes the object. The third sentence explains the restrictions. The fourth sentence explains the result. The fifth sentence explains the exception. The sixth sentence explains the next step. The seventh sentence explains the risks.',
  ].join('\n')
  const result = analyzeMarkdown(text, glossary)
  assert.equal(result.passive, 1)
  assert.equal(result.doubleNegatives, 3)
  assert.equal(result.longParagraphs, 1)
})

test('glossary table is the only source of banned synonyms', () => {
  const glossaryFile = loadGlossary(root)
  assert.ok(glossaryFile.banned.some(item => item.term === 'main dialogue' && item.preferred === 'main session'))
  assert.ok(glossaryFile.allowances.includes('host version'))
})

test('user guides have no banned terms', () => {
  assert.deepEqual(checkFailures(report(root)), [])
})

// ---- chaseFileCheck:baseline,requestintensity,Format,Placeholder,Header,Toolsoutput ----
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  compareToBaseline, loadBaseline, loadExceptions, nextBaseline, reportDocs, reportSkills, reportToolOutputs, stringLiterals,
} from '../style-check.mjs'

function fixtureRoot(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'style-scope-'))
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  put('docs/maintenance/writing-style.md', fs.readFileSync(path.join(root, 'docs/maintenance/writing-style.md'), 'utf8'))
  fs.mkdirSync(path.join(dir, 'docs/user'), { recursive: true })
  for (const [rel, text] of Object.entries(files)) put(rel, text)
  return dir
}
const SKILL = 'packages/bundle/skills/a/SKILL.md'
const skillFile = (text) => reportSkills(fixtureRoot({ [SKILL]: text })).files.find(file => file.file === SKILL)
const baselineOf = (file) => ({ [file.file]: { ratio: file.ratio, strong: file.strong, format: file.formatHits } })
const longSentence = 'This is an explanatory sentence that is intentionally very, very long.'.repeat(7)

test('stringLiterals skips comments and records the preceding code', () => {
  const found = stringLiterals("// 'string in comment'\nconst a = { reason: `No. ${n} OK:failed` }\nthrow new Error('broken')\n")
  assert.deepEqual(found.map(item => [item.text, item.line]), [['No. X OK:failed', 2], ['broken', 3]])
  assert.match(found[0].before, /reason: $/)
})

test('code spans and quotes count as one placeholder character, not zero', () => {
  const file = skillFile('# A\n\ncall `novel_settle_chapter_with_a_very_long_name` Check before「To be finalizedseven piecesFull text".\n')
  assert.equal(file.sentences[0].text, 'call X Check beforeX')
})

test('table header rows are skipped; body rows are counted', () => {
  const file = skillFile('# A\n\n| artifact | path | Properties |\n|---|---|---|\n| final chapter | Final catalog | true source,Only increase but not change |\n')
  assert.deepEqual(file.sentences.map(item => item.text), ['final chapter   Final catalog   true source,Only increase but not change'])
})

test('a file must not regress against its baseline; new files need a baseline entry', () => {
  const good = skillFile('# A\n\n1. openstudy room.\n2. Checkfile name.\n')
  assert.deepEqual(compareToBaseline({ files: [good] }, baselineOf(good)).failures, [])
  assert.match(compareToBaseline({ files: [good] }, {}).failures[0], /no baseline/)
  const worse = skillFile(`# A

1. openstudy room.
2. ${longSentence}.\n`)
  assert.match(compareToBaseline({ files: [worse] }, baselineOf(good)).failures[0], /Sentence length standard rate \d+\.\d%,lowatbaseline 100\.0%/)
})

test('sentences over 80 characters only warn', () => {
  const file = skillFile(`# A\n\n${longSentence}.\n`)
  const { failures, warnings } = compareToBaseline({ files: [file] }, baselineOf(file))
  assert.deepEqual(failures, [])
  assert.match(warnings[0], /sentence 126 word,exceed 80 word/)
})

test('requirement strength: dropping strictly prohibited/Must fails unless an exception with a reason exists', () => {
  const before = skillFile('# A\n\nstrictly prohibitedhandmadeEditledger.Mustfirstreport.\n')
  const after = skillFile('# A\n\nDon\'thandmadeEditledger.firstreport.\n')
  assert.equal(before.strong, 2)
  assert.equal(after.strong, 0)
  const base = baselineOf(before)
  assert.match(compareToBaseline({ files: [after] }, base).failures[0], /demanding intensity words.*from 2 reduced to 0 at/)
  const exceptions = [{ file: SKILL, check: 'strength', from: 2, allow: 2, reason: 'The author confirms the relaxation' }]
  assert.deepEqual(compareToBaseline({ files: [after] }, base, exceptions).failures, [])
  assert.equal(nextBaseline({ files: [after] }, base).ok, false)
  assert.equal(nextBaseline({ files: [after] }, base, exceptions).ok, true)
})

test('exceptions without a reason are rejected', () => {
  const dir = fixtureRoot({ 'scripts/release/style-exceptions.json': JSON.stringify([{ file: SKILL, check: 'strength', allow: 1, reason: ' ' }]) })
  assert.throws(() => loadExceptions(dir), /Invalid entry/)
})

test('an exception has a fixed floor after baseline updates', () => {
  const file = skillFile('Modification of the ledger is strictly prohibited. Must be reported first.')
  const base = baselineOf(file)
  const exceptions = [{ file: SKILL, check: 'strength', from: 2, allow: 1, reason: 'one authorized removal' }]
  const once = { ...file, strong: 1 }
  const next = nextBaseline({ files: [once] }, base, exceptions)
  assert.equal(next.ok, true)
  assert.ok(compareToBaseline({ files: [{ ...file, strong: 0 }] }, next.baseline, exceptions).failures.some(item => item.includes('demanding intensity words')))
})

test('baseline and exception schemas reject incomplete, duplicate and non-finite values', () => {
  const dir = fixtureRoot({ 'scripts/release/style-baseline.json': JSON.stringify({ x: {} }) })
  assert.throws(() => loadBaseline(dir), /Baseline field is illegal/)
  for (const entries of [
    [{ file: SKILL, check: 'strength', from: 2, allow: -1, reason: 'x' }],
    [{ file: SKILL, check: 'strength', from: 2, allow: 1, reason: {} }],
    [{ file: SKILL, check: 'strength', from: 2, allow: 1, reason: 'x' }, { file: SKILL, check: 'strength', from: 2, allow: 1, reason: 'x' }],
  ]) {
    fs.writeFileSync(path.join(dir, 'scripts/release/style-exceptions.json'), JSON.stringify(entries))
    assert.throws(() => loadExceptions(dir))
  }
  fs.writeFileSync(path.join(dir, 'scripts/release/style-exceptions.json'), '[{"file":"x","check":"ratio","from":1,"allow":1e999,"reason":"x"}]')
  assert.throws(() => loadExceptions(dir))
})

test('short terms, English error prefixes and constants cannot evade output scanning', () => {
  const dir = fixtureRoot({ 'packages/core/src/short.ts': [
    "const re = /['\\\"]/g;",
    "const reason = 'host';",
    "export function f() { return { reason }; }",
    "export function g() { return 'Error: bad'; }",
  ].join('\n') })
  const result = reportToolOutputs(dir)
  assert.ok(result.files[0].termHits.some(hit => hit.term === 'host'))
  assert.ok(result.files[0].forbidden.length)
  const onlyShort = fixtureRoot({ 'packages/core/src/short.ts': "export function f(){ return 'host' }" })
  assert.equal(reportToolOutputs(onlyShort).files[0].termHits[0].term, 'host')
})

test('half-width punctuation between CJK is a separate formatting check', () => {
  const clean = skillFile('# A\n\nOpen the study first,Check the documents again.\n')
  const dirty = skillFile('# A\n\nOpen the study first,Check the documents again:Ranaftersave.\n')
  assert.equal(dirty.formatHits, 2)
  const failures = compareToBaseline({ files: [dirty] }, baselineOf(clean)).failures
  assert.equal(failures.length, 1)
  assert.match(failures[0], /FormatCheck:CJK Half-width punctuation between 0 increase to 2 at/)
})

test('paragraph length is report-only', () => {
  const file = skillFile('# A\n\nNo.onesentenceDescriptionrange.No.twosentenceDescriptionobject.No.threesentenceDescriptionLimit.No.FoursentenceDescriptionresult.No.fivesentenceDescriptionexception.No.SixsentenceDescriptionNext step.No.sevensentenceDescriptionrisk.\n')
  const { failures, warnings } = compareToBaseline({ files: [file] }, baselineOf(file))
  assert.deepEqual(failures, [])
  assert.ok(warnings.some(item => /exceed 6 sentence paragraph 1 a(onlyreport)/.test(item)))
})

test('banned terms report the real line number; the blacklist definition is skipped', () => {
  const dir = fixtureRoot({
    [SKILL]: '---\nname: a\n---\n# A\n\nSend your son first Agent draft.\n',
    'packages/bundle/src/persona.ts': "export const personaText = `youYesLordcompile.Read firstStatus.`\nexport const PERSONA_BLACKLIST = ['son Agent', 'Lord Agent'] as const\n",
  })
  const result = reportSkills(dir)
  assert.deepEqual(result.files.find(file => file.file === SKILL).termHits.map(hit => `${hit.line}:${hit.term}`), ['6:son Agent'])
  assert.equal(result.files.find(file => file.file.endsWith('#prompt')).termHits.length, 0)
})

test('near-synonym groups: mixing two members in one file warns', () => {
  const file = skillFile('# A\n\nreportbeforeWaitAuthor approval.AuthorrecognizeYesafterAgainFile.\n')
  const { warnings } = compareToBaseline({ files: [file] }, baselineOf(file))
  assert.ok(warnings.some(item => /synonyms mixeduse(Author approval):Author approval,AuthorrecognizeYes/.test(item)), warnings.join('\n'))
})

test('--tools scans every English string in returned objects, concatenations and errors', () => {
  const dir = fixtureRoot({
    'packages/core/src/x.ts': [
      "export function f(ok: boolean) {",
      "  if (ok) return { ok: true, Summary: 'Three files have been written and submitted' }",
      "  if (!ok) return { message: 'Please check author approval first' + ',RanafterAgaintimescallBenTools' }",
      "  if (name === 'This is comparison, not output content') return null",
      "  return { ok: false, hint: ok ? 'The book storage lock has been occupied' : 'writefailed:Error: x' }",
      "}",
      "export function g() { throw new Error('lockFiledamaged(B1)') }",
    ].join('\n'),
  })
  const file = reportToolOutputs(dir).files.find(item => item.file === 'packages/core/src/x.ts')
  const texts = file.sentences.map(item => item.text)
  assert.ok(texts.includes('Three files have been written and submitted'))
  assert.ok(texts.includes('Please check author approval first'))
  assert.ok(texts.includes('The book storage lock has been occupied'))
  assert.ok(!texts.includes('This is comparison, not output content'))
  const failures = compareToBaseline({ files: [file] }, baselineOf(file)).failures
  assert.ok(failures.some(item => /x\.ts:5 Tool output does not appear \/Error:\//.test(item)), failures.join('\n'))
  assert.ok(failures.some(item => /x\.ts:7 Tool output does not appear/.test(item)), failures.join('\n'))
})

test('the repository passes --all --check against the committed baseline', () => {
  const result = { files: [reportDocs(root), reportSkills(root), reportToolOutputs(root)].flatMap(scope => scope.files) }
  assert.deepEqual(compareToBaseline(result, loadBaseline(root), loadExceptions(root)).failures, [])
})
