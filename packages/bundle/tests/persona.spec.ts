import { describe, expect, it } from 'vitest'
import { personaText, registerPersona, attachPersonaToAgent, PERSONA_BLACKLIST } from '../src/persona'

describe('persona lightadaptcontent(onlydo dsh Nativeidentityofsmallsaysceneadapt)', () => {
  it('Override identity/Main skill direction/status calibration/Division of creative labor/True Source Discipline', () => {
    expect(personaText).toContain('Webnovel Writer writing workbench')
    expect(personaText).toContain('Workbench master control')
    expect(personaText).toContain('skill Tools,parametersfor {"name":"novel-director"}')
    expect(personaText).toContain('Authorclearstartnew chaptertime,use novel_begin_chapter')
    expect(personaText).toContain('No more adjustments this time novel_get_story_status')
    expect(personaText).toContain('restore,Revise the manuscriptorOrdinaryQuery,use novel_get_story_status')
    expect(personaText).toContain('LordDynamic investigationBookstore format,use novel_check_book')
    expect(personaText).toContain('subagent') // Division of creative labor
    expect(personaText).toContain('Proposal draft') // planning proposals
    expect(personaText).toContain('DraftArea')
    expect(personaText).toContain('Finalization area read only')
  })

  it('lightweight:NoBuilt-incompleteToolsguidelineswithnode SOP(Alreadymove inLordSkillswithnodeSkills)', () => {
    expect(personaText).not.toContain('Six iron laws')
    expect(personaText).not.toContain('Material package')
    expect(personaText.length).toBeLessThan(1200)
  })

  it('Does not contain §9.3 black name words', () => {
    for (const w of PERSONA_BLACKLIST) {
      expect(personaText).not.toContain(w)
    }
  })
})

describe('persona Register(lightadapt:No complete,Reserve dsh Nativeguidelinessegment)', () => {
  it('Use official slots deployment:persona-prefix,order:0,None complete', () => {
    let registered: unknown = null
    const sys = {
      section: (s: unknown) => { registered = s },
    }
    const ok = registerPersona(sys)
    expect(ok).toBe(true)
    expect(registered).toMatchObject({
      name: 'deployment:persona-prefix',
      order: 0,
    })
    expect((registered as { complete?: boolean }).complete).toBeUndefined()
  })

  it('attachPersonaToAgent:by agent.ctx.inject of scoped Register(Notoverall situation)', () => {
    let registered: unknown = null
    const fakeCtx = {
      systemPrompt: { section: (s: unknown) => { registered = s } },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) => { cb(fakeCtx); return undefined },
    }
    const undo = attachPersonaToAgent(fakeCtx as never)
    expect(typeof undo, 'hand backNoteletter of salenumber(audit B2)').toBe('function')
    expect(registered as { name?: string; complete?: boolean } | null).toMatchObject({ name: 'deployment:persona-prefix' })
    expect((registered as { complete?: boolean } | null)?.complete).toBeUndefined()
  })

  it('attachPersonaToAgent missing inject noodles fail-open', () => {
    expect(attachPersonaToAgent({ systemPrompt: {} as never } as never)).toBeUndefined()
    expect(attachPersonaToAgent(undefined)).toBeUndefined()
  })

  it('Custom text can be injected', () => {
    let got: string | null = null
    const sys = { section: (s: { text?: string }) => { got = (s.text as string | undefined) ?? null } }
    registerPersona(sys, 'Custom identity text')
    expect(got).toBe('Custom identity text')
  })

  it('None systemPrompt surface fail-open Don\'t throw', () => {
    expect(registerPersona(undefined)).toBe(false)
  })
})

describe('persona sentencelong(STE)', () => {
  it('Each numbered entry does not exceed 2 sentence,every sentenceno more than 50 word', () => {
    const items = personaText.split('\n').filter((line) => /^\d+\. /.test(line))
    expect(items.length).toBe(5)
    for (const item of items) {
      const sentences = item.replace(/^\d+\. /, '').split(/[. ! ?]/).map((s) => s.trim()).filter(Boolean)
      expect(sentences.length).toBeLessThanOrEqual(2)
      for (const sentence of sentences) expect([...sentence].length).toBeLessThanOrEqual(50)
    }
    for (const line of personaText.split('\n')) {
      for (const sentence of line.split(/[. ! ?]/)) expect([...sentence.trim()].length).toBeLessThanOrEqual(50)
    }
  })
})

