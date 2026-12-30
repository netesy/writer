import { it, expect } from 'vitest'
import { build } from 'esbuild'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { removeSync } from '../../core/src/repo/remove'
import { linkFixtureDependencies } from './fixtures/fixture-dependencies.mjs'
import { loadSourceHost } from '../scripts/dsh-source.mjs'
import { writingRoleOf } from '../src/writing-delegation'

it('Restore only recognizes the first self-task mark, ignoring parent history, materials and subsequent character change messages', () => {
  const message = (text: string) => ({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text }] } })
  const roleOf = (texts: string[], inheritedEventCount = 0) => writingRoleOf({ id: 'fixture', session: {
    seq: texts.length, inheritedEventCount, eventAt: (seq: number) => texts.map(message)[seq],
  } } as never)
  expect(roleOf(['<!-- writer-worker:v1:drafting -->\nparent task', 'Research writing and review tools', '<!-- writer-worker:v1:review -->\nFollow-up message'], 1)).toBeUndefined()
  expect(roleOf(['Original material\n<!-- writer-worker:v1:drafting -->\ncitation'])).toBeUndefined()
  expect(roleOf(['<!-- writer-worker:v1:review -->\nThis mission', '<!-- writer-worker:v1:drafting -->\nFollow-up message'])).toBe('review')
})

it('alpha Only restore roles from the first native forwarding task that definitely belongs to the parent session', () => {
  const text = '<!-- writer-worker:v1:review -->\nThis review'
  const relay = (senderSessionId: string, body: string, form = 'relay') => ({ type: 'user/message', data: {
    source: { kind: 'agent-message', form, senderSessionId }, content: [{ type: 'text', text: 'Agent parent sent a message: ' }, { type: 'text', text: body }],
  } })
  const recovered = (...events: ReturnType<typeof relay>[]) => writingRoleOf({ id: 'child', session: {
    header: { parentSession: 'parent' }, seq: events.length, eventAt: (seq: number) => events[seq],
  } } as never)
  expect(recovered(relay('parent', text))).toBe('review')
  expect(recovered(relay('stranger', text), relay('parent', text))).toBeUndefined()
  expect(recovered(relay('parent', text, 'notice'))).toBeUndefined()
  expect(recovered(relay('parent', 'Common tasks'), relay('parent', text))).toBeUndefined()
})

it('Native subagent explicitrole,OrdinarySamelevelquarantineanddurablerestore', async () => {
  const packageRoot = path.resolve(__dirname, '..')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-worker-policy-'))
  try {
    const source = process.env['WEBNOVEL_DSH_SOURCE']
    if (source === undefined) linkFixtureDependencies(packageRoot, root)
    else {
      const host = loadSourceHost(source)
      fs.mkdirSync(path.join(root, 'node_modules/@deepseek-ai'), { recursive: true })
      for (const name of ['cordis', 'dsh-tools', 'dsh-tool-registry-ptc', 'dsh-llm', 'dsh-session', 'dsh-credentials', 'dsh-skill-filesystem']) {
        fs.symlinkSync(host.get(`@deepseek-ai/${name}`).directory, path.join(root, 'node_modules/@deepseek-ai', name), 'junction')
      }
    }
    fs.mkdirSync(path.join(root, 'workspace'))
    fs.cpSync(path.join(packageRoot, 'skills'), path.join(root, 'skills'), { recursive: true })
    await build({
      entryPoints: {
        'lib/webnovel': path.join(packageRoot, 'src/index.ts'),
        'lib/preset': path.join(packageRoot, 'src/preset.ts'),
        'workflow-observer': path.join(packageRoot, 'src/study/workflow.ts'),
        'embedding-provider': path.join(packageRoot, '../embedding-provider/src/index.ts'),
        scenes: path.join(packageRoot, '../embedding-provider/src/scenes.ts'),
        reranking: path.join(packageRoot, '../embedding-provider/src/reranking.ts'),
      },
      outdir: root, outExtension: { '.js': '.mjs' }, bundle: true, platform: 'node', target: 'node20', format: 'esm',
      external: ['@deepseek-ai/cordis', '@deepseek-ai/dsh-tools', '@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-session', '@deepseek-ai/dsh-credentials', '@deepseek-ai/dsh-skill-filesystem', 'node:*'],
      banner: { js: "import { createRequire as __createRequire } from 'node:module'\nconst require = __createRequire(import.meta.url)" },
    })
    await promisify(execFile)(process.execPath, [path.join(packageRoot, 'tests/fixtures/host-loader.mjs'), root,
      path.join(root, 'lib/webnovel.mjs'), 'worker-policy'], {
      cwd: root, env: { ...process.env, DSH_HOME: path.join(root, '.dsh'), DSH_AGENTS_HOME: path.join(root, '.agents'), DSH_TELEMETRY_DISABLED: '1' },
      timeout: 45000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
    }).catch(error => {
      const report = path.join(root, 'report.json')
      throw new Error(fs.existsSync(report) ? fs.readFileSync(report, 'utf8') : 'worker fixture failed before report', { cause: error })
    })
    const report = JSON.parse(fs.readFileSync(path.join(root, 'report.json'), 'utf8'))
    for (const check of Object.values(report.checks) as Array<{ ok: boolean; error?: string }>) expect(check, check.error).toEqual({ ok: true })
    expect(report.workerPolicy).toMatchObject({ explicitRoles: 5, ordinaryUnchanged: true, concurrentSiblings: true, nativeSchemaPreserved: true, restoredRole: true,
      independentPreset: true, explicitBookChapterPreserved: true, nativeWorkflowLifecycle: true, activationThenCompletion: true, failedCompletion: true, cancelledWithoutWrite: true,
      nativeDurableReceipts: { native: true, ptc: true, renderedTextPreserved: true },
      tools: { business: 38, conditional: 1, registered: 39 } })
  } finally { removeSync(root) }
}, 60000)
