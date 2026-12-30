import { describe, expect, it } from 'vitest'
import {
  checkLedgerSectionFields, checkMemorySectionFields, parseFactSections, parseLedgerSections,
  parseMemorySections, parseTimelineSections, SettlementParseError,
} from '../src/settlement/index'

function errorOf(run: () => unknown): SettlementParseError {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(SettlementParseError)
    return error as SettlementParseError
  }
  throw new Error('expected a parse error')
}

describe('Precipitation candidate analysis error: segment name, line number, legal value, correction method', () => {
  it('The ledger classification is unknown: give the bank number and four legal classifications', () => {
    const error = errorOf(() => parseLedgerSections('# Ledger changes\n\n## Foreshadowing\n### paper crane\n- Status:Buried\n'))
    expect(error.line).toBe(3)
    expect(error.message).toBe('Account book changes No. 3 OK:Classification unknown「Foreshadowing";legal value:story line,character arc,Commitment,clues;Correction method:Put this line `## ` afterofClassificationchangeintolegal valueofone,oneOKonlywriteone')
  })

  it('Memory classification unknown: four legal classifications are given', () => {
    const error = errorOf(() => parseMemorySections('# Book layer memory candidate\n## style\n### short sentences\nText\n'))
    expect(error.message).toMatch(/^Candidates for layer memory in this book 2 OK:Classification unknown「style";legal value:style of writing,decision making,dialogue,inspiration;Correction method:/)
  })

  it('Uncategorized text (placeholder text): indicate the line and example fragment', () => {
    const error = errorOf(() => parseLedgerSections('# Ledger changes\n\n(NoneLedger changes)\n'))
    expect(error.message).toMatch(/^Account book changes No\. 3 OK:SaveinUncategorized text"(NoneLedger changes)"/)
    expect(error.message).toContain('Delete placeholder text')
  })

  it('Item is missing category / module:point toEntry titleOK', () => {
    expect(errorOf(() => parseLedgerSections('# Ledger changes\n### paper crane\n')).message).toMatch(/^Account book changes No\. 2 OK:entry「paper crane"missingClassification;legal value:story line,/)
    expect(errorOf(() => parseFactSections('# change of facts\n### city gate\n')).message).toMatch(/^Change of facts 2 OK:entry「city gate"missingmodule;Correction method:/)
    expect(errorOf(() => parseFactSections('# change of facts\n## location/city\n### city gate\ncontent\n')).message).toMatch(/^Change of facts 2 OK:module nameillegal「location\/city"/)
  })

  it('Timeline events are missing event fields: point to the event header row and give an example', () => {
    const error = errorOf(() => parseTimelineSections('# Timeline changes\n\n## Entering the city\n- time point:early morning\n'))
    expect(error.message).toBe('Timeline changes no. 3 OK:event「Entering the city"Missing event field;Correction method:intheeventdownaddoneOK「- event:<a word>"')
  })

  it('Ledger Status Illegal: List by the legal status of the lead and point to the entry title line', () => {
    const [section] = parseLedgerSections('# Ledger changes\n## clues\n\n### paper crane\n- Status:In progress\n- Plan source:New to this chapter\n- embedding point:No.0001Chapter\n- Expected redemption range:No.2-3Chapter\n')
    const error = errorOf(() => checkLedgerSectionFields(section!))
    expect(error.message).toBe('Account book changes No. 4 OK:entry「clues/paper crane"Illegal status「In progress";legal value:Buried,Shown,Received,abandoned;Correction method:put「Status"changeintolegal valueofone')
  })

  it('Ledger missing status field: List by legal status of commitment', () => {
    const [section] = parseLedgerSections('# Ledger changes\n## Commitment\n### Revenge\n- Plan source:New to this chapter\nDescription\n')
    expect(errorOf(() => checkLedgerSectionFields(section!)).message).toMatch(/^Account book changes No\. 3 OK:entry「Commitment\/Revenge"Missing status field;legal value:In progress,Cashed,ended,Abandoned;Correction method:/)
  })

  it('Illegal memory candidate status: the only legal value is "candidate"', () => {
    const [section] = parseMemorySections('# Book layer memory candidate\n## style of writing\n### short sentences\n- Status:Confirmed\nText\n')
    expect(errorOf(() => checkMemorySectionFields(section!)).message).toBe('Candidates for layer memory in this book 3 OK:entry「style of writing/short sentences"candidateIllegal status「Confirmed";legal value:candidate;Correction method:put「Status"changeintocandidate"')
  })

  it('The parsing result object does not have a line number field and does not affect existing comparisons.', () => {
    expect(parseLedgerSections('# Ledger changes\n## clues\n### paper crane\n- Status:Buried\n')).toEqual([{ kind: 'Clues', title: 'PaperCrane', body: '- Status:Buried' }])
  })
})

describe('PR-12 Report an errorFormat:<Section name>[No. N OK]:<question>[;legal value:...];Correction method:<Not empty>', () => {
  const FORMAT = /^(Ledger changes|Book layer memory candidate|Timeline changes|change of facts)(No\. \d+ OK)?:[^;]+(;legal value:[^;]+)?;Correction method:\S.*$/u
  const cases: Array<[string, () => unknown]> = [
    ['Ledger classification unknown', () => parseLedgerSections('# Ledger changes\n\n## Foreshadowing\n### paper crane\n- Status:Buried\n')],
    ['Account book placeholder text', () => parseLedgerSections('# Ledger changes\n\n(NoneLedger changes)\n')],
    ['Ledger lacks classification', () => parseLedgerSections('# Ledger changes\n### paper crane\n')],
    ['Memory category unknown', () => parseMemorySections('# Book layer memory candidate\n## style\n### short sentences\nText\n')],
    ['fact missing module', () => parseFactSections('# change of facts\n### city gate\n')],
    ['Fact module is illegal', () => parseFactSections('# change of facts\n## location/city\n### city gate\ncontent\n')],
    ['timeline placeholder', () => parseTimelineSections('# Timeline changes\n\n(None)\n')],
  ]
  for (const [name, run] of cases) {
    it(name, () => {
      const error = errorOf(run)
      expect(error.message).toMatch(FORMAT)
      expect(error.message).not.toMatch(/Error:|\(B\d/)
    })
  }

  it('Everywhere in the source code parseFail Both give non-null correction methods', async () => {
    const { readFileSync } = await import('node:fs')
    const source = readFileSync(new URL('../src/settlement/index.ts', import.meta.url), 'utf8')
    const calls = source.split('\n').filter((line) => /\bparseFail\(/.test(line) && !/function parseFail/.test(line))
    expect(calls.length).toBeGreaterThan(20)
    for (const line of calls) expect(line, line).toMatch(/parseFail\([^,]+,[^,]+,\s*(`[^`]+`|'[^']+'),\s*(`[^`]+`|'[^']+')/)
  })
})
