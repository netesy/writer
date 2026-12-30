import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { build } from 'esbuild'
import { execFile } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { promisify } from 'node:util'
import { removeSync } from '../../core/src/repo/remove'
import { loadSourceHost } from '../scripts/dsh-source.mjs'
import { linkFixtureDependencies } from './fixtures/fixture-dependencies.mjs'
import { buildCli } from '../scripts/build-cli.mjs'

const run = promisify(execFile)
const packageRoot = path.resolve(__dirname, '..')
const checks = [
  'Instant revocation during writing ability deactivation and skill dependency interruption',
  'Blank toggles remain isolated from generations of presets with the same name',
  'Writing mode and normal mode coexist and normal files follow the host path',
  'true Loader with baseline version',
  'Lord Agent Tool and global isolation',
  'son Agent Tool rejects and retains host approval policy',
  'Real Q&A rejects delegated call',
  'The author\'s ruling is bound to this call',
  'Loader Uninstall reload equivalent',
  'Packaged skill discovery, resources, coverage priority and unloading and reloading',
  'The master and delegate identity boundaries of the current host',
  'Reinstall after resuming the same session',
  'Q&A dependency unloading and reloading',
  'Approval dependent restart does not overwrite session policy',
  'Real document tool action authorization and auditing',
  'Changing and restoring the current directory does not change the bookstore protection or the same level directory.',
  'File action pre-cancellation and waiting cancellation',
  'Author Adjudication Pre-Cancellation and Late Approval',
  'workspaceRegister,MuchDirectoryenvironment,Aliaswithillegal cwd',
  'Ruling service failed and no photo source',
  'Read-only chapter opening and active checking do not increase status calls or book warehouse writes',
  'Genuine Proposals and Compensation Submissions',
  'Seven types of design files reuse native observation and design Submit',
  'Concurrent modifications before the author saves and places the order invalidate old observations.',
  'Read observations are isolated by session and ordinary nested calls cannot bypass gate control.',
  'If the submission fails after native writing, it can be rerun as it is without repeated upgrades.',
  'Multi-file revisions retain the transaction and are not split into native single files for writing.',
  'Pure disposal retains evidence, rejects old records and allows upstream retention',
  'Memory catalog session start snapshot and book selection catalog',
  'Supplement the original text preview save, resume review and source change invalidation',
  'Reference novel real file service, configuration model and private original text boundary',
  'Minimum export collection list, scope conflicts and determined reruns',
  'Current host English candidate generation editing confirmation and failure recovery',
  'Finalized search for true permissions, keywords and original text positioning',
  'independent embed provider real HTTP Hybrid retrieval and configuration refresh',
  'Embed provider unloading, late arrival and cancellation without polluting the cache',
  'Complete wiring of host scene model, independent cache and optional reordering',
  'The workspace depends on restarting and returning the old root.',
  'Native file tool pair Agent the boundary of',
  'Restart the tool service and then reinstall the machine.',
  'Continue after native conversation resumes',
] as const

interface LoaderReport {
  node: string
  checks: Record<string, { ok: boolean; error?: string }>
  [key: string]: unknown
}

let root: string
let report: LoaderReport

function linkHostDependencies(fixtureRoot: string) {
  const source = process.env['WEBNOVEL_DSH_SOURCE']
  if (source === undefined) {
    linkFixtureDependencies(packageRoot, fixtureRoot)
  } else {
    const host = loadSourceHost(source)
    fs.mkdirSync(path.join(fixtureRoot, 'node_modules', '@deepseek-ai'), { recursive: true })
    for (const name of ['cordis', 'dsh-tools', 'dsh-tool-registry-ptc', 'dsh-llm', 'dsh-session', 'dsh-credentials', 'dsh-skill-filesystem']) {
      fs.symlinkSync(host.get(`@deepseek-ai/${name}`).directory, path.join(fixtureRoot, 'node_modules', '@deepseek-ai', name), 'junction')
    }
  }
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-loader-'))
  const workspace = path.join(root, 'workspace')
  fs.mkdirSync(workspace)
  linkHostDependencies(root)
  const outfile = path.join(root, 'lib', 'webnovel.mjs')
  fs.cpSync(path.join(packageRoot, 'skills'), path.join(root, 'skills'), { recursive: true })
  fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}')
  await buildCli(path.join(root, 'lib/cli.js'))
  await build({
    entryPoints: {
      'lib/webnovel': path.join(packageRoot, 'src', 'index.ts'),
      'lib/preset': path.join(packageRoot, 'src', 'preset.ts'),
      'native-write-core': path.join(packageRoot, 'tests/fixtures/native-write-core.ts'),
      'embedding-provider': path.join(packageRoot, '../embedding-provider/src/index.ts'),
      scenes: path.join(packageRoot, '../embedding-provider/src/scenes.ts'),
      reranking: path.join(packageRoot, '../embedding-provider/src/reranking.ts'),
    },
    outdir: root,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    external: ['@deepseek-ai/cordis', '@deepseek-ai/dsh-tools', '@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-session', '@deepseek-ai/dsh-credentials', '@deepseek-ai/dsh-skill-filesystem', 'node:*'],
    legalComments: 'none',
    banner: { js: "import { createRequire as __createRequire } from 'node:module'\nconst require = __createRequire(import.meta.url)" },
  })
  const result = await run(process.execPath, [
    path.join(packageRoot, 'tests', 'fixtures', 'host-loader.mjs'), root, outfile,
  ], {
    cwd: workspace,
    env: { ...process.env, DSH_HOME: path.join(root, '.dsh'), DSH_AGENTS_HOME: path.join(root, '.agents'), DSH_TELEMETRY_DISABLED: '1' },
    // The shared process runs 41 integration scenarios, including native settings
    // reloads and local HTTP. Keep a total bound without treating it as one test.
    timeout: 120_000,
    windowsHide: true,
    maxBuffer: 2 * 1024 * 1024,
  }).catch((error: unknown) => {
    const partialPath = path.join(root, 'report.json')
    const partial = fs.existsSync(partialPath) ? fs.readFileSync(partialPath, 'utf8') : '(report not created)'
    const reportPath = process.env['WEBNOVEL_LOADER_REPORT']
    if (reportPath !== undefined) fs.writeFileSync(path.resolve(reportPath), partial)
    const failure = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    throw new Error(`Loader process failed: ${failure}\nLast progress report:\n${partial}`, { cause: error })
  })
  report = JSON.parse(fs.readFileSync(path.join(root, 'report.json'), 'utf8')) as LoaderReport
  const reportPath = process.env['WEBNOVEL_LOADER_REPORT']
  if (reportPath !== undefined) fs.writeFileSync(path.resolve(reportPath), JSON.stringify({ ...report, stdout: result.stdout, stderr: result.stderr }, null, 2))
  expect(result.stderr).not.toContain('UNHANDLED')
}, 130_000)

afterAll(() => {
  if (root === undefined) return
  // removeSync uses lstat and unlinks package junctions without following them.
  removeSync(root)
})

describe('true DSH Loader Acceptance(independentprocess)', () => {
  it('Whole warehouse upgrades are approved by real Q&A, failed renewals are not rewritten, and receipts refuse to be rewritten natively.', async () => {
    const upgradeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-maintenance-loader-'))
    try {
      linkHostDependencies(upgradeRoot)
      for (const file of ['embedding-provider.mjs', 'scenes.mjs', 'reranking.mjs']) fs.copyFileSync(path.join(root, file), path.join(upgradeRoot, file))
      fs.cpSync(path.join(packageRoot, 'skills'), path.join(upgradeRoot, 'skills'), { recursive: true })
      const result = await run(process.execPath, [path.join(packageRoot, 'tests/fixtures/host-loader.mjs'), upgradeRoot, path.join(root, 'lib/webnovel.mjs'), 'book-upgrade'], {
        cwd: upgradeRoot, env: { ...process.env, DSH_HOME: path.join(upgradeRoot, '.dsh'), DSH_AGENTS_HOME: path.join(upgradeRoot, '.agents'), DSH_TELEMETRY_DISABLED: '1' },
        timeout: 60_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
      }).catch(error => { throw new Error(fs.readFileSync(path.join(upgradeRoot, 'report.json'), 'utf8'), { cause: error }) })
      const outcome = JSON.parse(fs.readFileSync(path.join(upgradeRoot, 'report.json'), 'utf8'))
      expect(outcome.checks['Full warehouse upgrade real approval, failed renewal and receipt protection'], outcome.checks['Full warehouse upgrade real approval, failed renewal and receipt protection']?.error).toEqual({ ok: true })
      expect(outcome.maintenanceUpgrade).toEqual({ readonlyPreview: true, authorQuestions: 3, rejectedBeforeWrite: true, pendingCommit: true, resumeWithoutRewrite: true, repeatWithoutCommit: true, receiptProtected: true, delegatedToolsDenied: true })
      report.maintenanceUpgrade = outcome.maintenanceUpgrade
      const reportPath = process.env['WEBNOVEL_LOADER_REPORT']
      if (reportPath) fs.writeFileSync(path.resolve(reportPath), JSON.stringify({ ...report, maintenanceUpgradeLoader: { ...outcome, stdout: result.stdout, stderr: result.stderr } }, null, 2))
    } finally { removeSync(upgradeRoot) }
  }, 70_000)
  it('Nativedraftstatistics,PTC,Cancel,quarantinewithrestore', async () => {
    const feedbackRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-draft-length-'))
    try {
      linkHostDependencies(feedbackRoot)
      for (const file of ['native-write-core.mjs', 'embedding-provider.mjs', 'scenes.mjs', 'reranking.mjs']) fs.copyFileSync(path.join(root, file), path.join(feedbackRoot, file))
      fs.mkdirSync(path.join(feedbackRoot, 'lib'))
      fs.copyFileSync(path.join(root, 'lib/preset.mjs'), path.join(feedbackRoot, 'lib/preset.mjs'))
      fs.cpSync(path.join(packageRoot, 'skills'), path.join(feedbackRoot, 'skills'), { recursive: true })
      await run(process.execPath, [path.join(packageRoot, 'tests/fixtures/host-loader.mjs'), feedbackRoot, path.join(root, 'lib/webnovel.mjs'), 'draft-length'], {
        cwd: feedbackRoot, env: { ...process.env, DSH_HOME: path.join(feedbackRoot, '.dsh'), DSH_AGENTS_HOME: path.join(feedbackRoot, '.agents'), DSH_TELEMETRY_DISABLED: '1' },
        timeout: 45000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
      }).catch(error => { throw new Error(fs.readFileSync(path.join(feedbackRoot, 'report.json'), 'utf8'), { cause: error }) })
      const result = JSON.parse(fs.readFileSync(path.join(feedbackRoot, 'report.json'), 'utf8'))
      expect(Object.keys(result.checks)).toHaveLength(5)
      for (const entry of Object.values(result.checks) as Array<{ ok: boolean; error?: string }>) expect(entry, entry.error).toEqual({ ok: true })
      expect(result.draftLength).toMatchObject({ childReceipts: 3, reviewMatches: true, partialExcluded: true, quarantine: true, ptcReceivedOnce: true, lifecycle: true, historyRestored: true })
    } finally { removeSync(feedbackRoot) }
  }, 60000)

  it('#167 AuthorsaveafterRepeatNo operationend roundtimes,newofAuthorentrusted stillYesnormalModify', async () => {
    const loopRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-save-loop-'))
    try {
      linkHostDependencies(loopRoot)
      for (const file of ['native-write-core.mjs', 'embedding-provider.mjs', 'scenes.mjs', 'reranking.mjs']) fs.copyFileSync(path.join(root, file), path.join(loopRoot, file))
      await run(process.execPath, [path.join(packageRoot, 'tests/fixtures/host-loader.mjs'), loopRoot, path.join(root, 'lib/webnovel.mjs'), 'save-loop'], {
        cwd: loopRoot, env: { ...process.env, DSH_HOME: path.join(loopRoot, '.dsh'), DSH_AGENTS_HOME: path.join(loopRoot, '.agents'), DSH_TELEMETRY_DISABLED: '1' },
        timeout: 45000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
      })
      const result = JSON.parse(fs.readFileSync(path.join(loopRoot, 'report.json'), 'utf8'))
      expect(result.checks['Repeated no-operations after saving are terminated and can be modified in the next round.']).toEqual({ ok: true })
      expect(result.saveLoop).toMatchObject({ repeatedTurnRequests: 3, totalRequests: 6, noExtraCommit: true, nextTurnChanged: true })
      expect(result.saveInspection).toMatchObject({ notificationReceived: true, nativeReadCalls: 2, impactReferences: ['outline/Story skeleton.md'], noAutomaticWrites: true })
    } finally { removeSync(loopRoot) }
  }, 60000)

  it('PTC master controlPassexplicitrootexecuteTrustedsingle filedesign writing,observeprotectwithWithdraw authorityborder', async () => {
    const ptcWriteRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-ptc-write-'))
    try {
      linkHostDependencies(ptcWriteRoot)
      for (const file of ['native-write-core.mjs', 'embedding-provider.mjs', 'scenes.mjs', 'reranking.mjs']) fs.copyFileSync(path.join(root, file), path.join(ptcWriteRoot, file))
      fs.mkdirSync(path.join(ptcWriteRoot, 'lib'))
      fs.copyFileSync(path.join(root, 'lib/webnovel.mjs'), path.join(ptcWriteRoot, 'lib/webnovel.mjs'))
      fs.copyFileSync(path.join(root, 'lib/preset.mjs'), path.join(ptcWriteRoot, 'lib/preset.mjs'))
      fs.cpSync(path.join(packageRoot, 'skills'), path.join(ptcWriteRoot, 'skills'), { recursive: true })
      await run(process.execPath, [path.join(packageRoot, 'tests/fixtures/host-loader.mjs'), ptcWriteRoot, path.join(ptcWriteRoot, 'lib/webnovel.mjs'), 'ptc-native-write'], {
        cwd: ptcWriteRoot, env: { ...process.env, DSH_HOME: path.join(ptcWriteRoot, '.dsh'), DSH_AGENTS_HOME: path.join(ptcWriteRoot, '.agents'), DSH_TELEMETRY_DISABLED: '1' },
        timeout: 55_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
      }).catch(error => {
        const partial = path.join(ptcWriteRoot, 'report.json')
        throw new Error(fs.existsSync(partial) ? fs.readFileSync(partial, 'utf8') : 'ptc-native-write fixture failed before report', { cause: error })
      })
      const result = JSON.parse(fs.readFileSync(path.join(ptcWriteRoot, 'report.json'), 'utf8'))
      for (const entry of Object.values(result.checks) as Array<{ ok: boolean; error?: string }>) expect(entry, entry.error).toEqual({ ok: true })
      expect(result.ptcNativeWrites).toMatchObject({
        unreadRejected: true, newWorldbookCreated: true, designTargetsCommitted: 7,
        authorSaveInvalidated: true, concurrentRaceRejected: true, saveLoopConcluded: true, boundariesVerified: true,
      })
    } finally { removeSync(ptcWriteRoot) }
  }, 65_000)

  for (const name of checks) {
    it(name, () => {
      expect(report.checks[name], report.checks[name]?.error).toEqual({ ok: true })
    })
  }
})
