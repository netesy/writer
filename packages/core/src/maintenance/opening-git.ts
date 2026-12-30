import path from 'node:path'
import { runGit, type GitCommandResult } from '../commit/git'
import { checkGitHealth } from '../commit/health'
import { archiveCommitMatches, type ArchiveReceipt } from '../commit/receipt'
import { checkCommitRelPath } from '../commit/paths'
import type { ReadonlyBookSnapshot } from './snapshot'

const OBJECT_ID = /^[a-f0-9]{40,64}$/
const pathIdentity = (value: string): string => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value)

/** Classify the fixed version probe without echoing arbitrary stderr, paths or configuration. */
function capabilityFailure(result: GitCommandResult): string {
  const option = /(?:unknown|unrecognized) (?:option|switch):?\s*['"]?(--[a-z-]+)/i.exec(result.stderr)?.[1]
  if (option && ['--no-optional-locks', '--no-lazy-fetch', '--no-pager', '--literal-pathspecs'].includes(option)) {
    return `Git Security parameters are not supported ${option}${option === '--no-lazy-fetch' ? '(ontravel Git 2.45 frommentionsupply)' : ''}`
  }
  if (/\bspawn(?:Sync)? git ENOENT\b/.test(result.stderr)) return 'DSH Process not found Git(ENOENT),pleaseCheckits PATH'
  if (/\bspawn(?:Sync)? git (?:EACCES|EPERM)\b/.test(result.stderr)) return 'DSH The process is not executed Git permissions'
  return `Git safeparametersdetectionfailed(Exit code ${result.status})`
}

export interface OpeningGitState {
  readonly head?: string
  readonly status: string
  readonly pending?: string
}

/** Only fixed read commands are used by the opening inspector. */
export function openingGit(root: string, args: readonly string[], input?: string): GitCommandResult {
  // check-ignore accepts literal pathnames itself and rejects pathspec magic.
  return runGit(root, ['--no-optional-locks', '--no-lazy-fetch', '--no-pager', '-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false', ...(args[0] === 'check-ignore' ? [] : ['--literal-pathspecs']), ...args], {
    GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0',
  }, input)
}

export function externalFilterPath(root: string, additionalPaths: readonly string[] = []): string | undefined {
  const configured = openingGit(root, ['config', '--null', '--get-regexp', '^filter\\..*\\.(clean|process)$'])
  if (configured.status === 1) return undefined
  if (configured.status !== 0) throw new Error('Unable to read-only check Git Content filter configuration')
  const drivers = new Set(configured.stdout.split('\0').flatMap(entry => {
    const match = /^filter\.(.+)\.(?:clean|process)\n([\s\S]+)$/.exec(entry)
    return match?.[2]?.trim() ? [match[1]!] : []
  }))
  if (drivers.size === 0) return undefined
  const listed = openingGit(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z'])
  if (listed.status !== 0) throw new Error('Unable to verify Git Filter\'s inspected files')
  const files = [...new Set([...listed.stdout.split('\0').filter(Boolean), ...additionalPaths])]
  for (let index = 0; index < files.length; index += 24) {
    const attributes = openingGit(root, ['check-attr', '-z', 'filter', '--', ...files.slice(index, index + 24)])
    if (attributes.status !== 0) throw new Error('Unable to read-only check Git file properties')
    const fields = attributes.stdout.split('\0')
    for (let offset = 0; offset + 2 < fields.length; offset += 3) {
      if (drivers.has(fields[offset + 2]!)) return fields[offset]
    }
  }
  return undefined
}

export function readOpeningGitState(reader: ReadonlyBookSnapshot): OpeningGitState | undefined {
  const rootEntries = reader.listDirectory('')
  const dotGit = rootEntries?.find(entry => entry.name === '.git')
  if (dotGit === undefined || dotGit.kind === 'other') {
    reader.issues.push({ Code: 'OPENING_GIT_UNAVAILABLE', Path: '.git', Description_2: 'Unable to verify the book warehouse\'s own repository, the repository of the parent directory is not used' })
    return undefined
  }
  if (dotGit.kind === 'file') reader.readFile('.git')
  else reader.listDirectory('.git')
  const capability = openingGit(reader.root, ['--version'])
  if (capability.status !== 0 || !/^git version /m.test(capability.stdout)) {
    reader.issues.push({ Code: 'OPENING_GIT_READONLY_UNAVAILABLE', Path: '.git', Description_2: `current Git NoneFatisupplyThis timerequestofsaferead onlyAbility:${capabilityFailure(capability)}.Not yettrysupplementtakeobject,Use a supported Git version or change the configuration;pleaseCheck DSH actually used Git versionwithAvailableparameters.` })
    return undefined
  }
  const top = openingGit(reader.root, ['rev-parse', '--show-toplevel'])
  if (top.status !== 0 || pathIdentity(top.stdout.trim()) !== pathIdentity(reader.root)) {
    reader.issues.push({ Code: 'OPENING_GIT_ROOT', Path: '.git', Description_2: 'The repository root is inconsistent with the repository root or cannot be read.' })
    return undefined
  }
  const head = openingGit(reader.root, ['rev-parse', '--verify', 'HEAD'])
  if (head.status !== 0 || !OBJECT_ID.test(head.stdout.trim())) {
    reader.issues.push({ Code: 'OPENING_GIT_HEAD', Path: '.git/HEAD', Description_2: 'There is no verifiable bookstore submission, which cannot prove that the archiving has been completed.' })
    return undefined
  }
  try {
    const filtered = externalFilterPath(reader.root)
    if (filtered !== undefined) {
      reader.issues.push({ Code: 'OPENING_EXTERNAL_FILTER', Path: filtered, Description_2: 'The inspected file is configured to run an external program Git contentpassedfilter,This timeNot yetrunthepassedfilter,Unable to verifySubmitStatus' })
      return undefined
    }
  } catch (error) {
    reader.issues.push({ Code: 'OPENING_GIT_READ', Path: '.git', Description_2: error instanceof Error ? error.message : String(error) })
    return undefined
  }
  const status = openingGit(reader.root, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all'])
  if (status.status !== 0) {
    reader.issues.push({ Code: 'OPENING_GIT_READ', Path: '.git', Description_2: 'Unable to read-only check the temporary and uncommitted status of the book warehouse' })
    return undefined
  }
  const health = checkGitHealth(reader.root)
  return { head: head.stdout.trim(), status: status.stdout, ...(!health.ok ? { pending: health.reason } : {}) }
}

export function openingDirtyPaths(state: OpeningGitState): string[] {
  return state.status.split('\0').filter(Boolean).map(row => row.slice(3)).filter(relative => relative === '.gitignore' || checkCommitRelPath(relative).ok)
}

export class OpeningCommitProof {
  private readonly trees: Map<string, ReadonlyMap<string, { blob: string; regular: boolean }>>
  private readonly subjects: Map<string, string>
  private readonly contents: Map<string, string>
  private readonly ranges: Map<string, readonly string[]>
  private readonly changes: Map<string, readonly string[]>
  private readonly lineage: Map<string, readonly string[]>
  private commits: string[] | undefined

  constructor(private readonly root: string, readonly head: string, shared?: OpeningCommitProof) {
    this.trees = shared?.trees ?? new Map()
    this.subjects = shared?.subjects ?? new Map()
    this.contents = shared?.contents ?? new Map()
    this.ranges = shared?.ranges ?? new Map()
    this.changes = shared?.changes ?? new Map()
    this.lineage = shared?.lineage ?? new Map()
  }

  atHead(head: string): OpeningCommitProof {
    return head === this.head ? this : new OpeningCommitProof(this.root, head, this)
  }

  private command(args: readonly string[]): string {
    const result = openingGit(this.root, args)
    if (result.status !== 0) throw new Error('Unable to read-only check archive commit history')
    return result.stdout
  }

  text(blob: string): string {
    if (!this.contents.has(blob)) this.contents.set(blob, this.command(['cat-file', 'blob', blob]))
    return this.contents.get(blob)!
  }

  history(): readonly string[] {
    if (this.commits === undefined) {
      const lines = this.command(['log', '--format=%H%x00%s', this.head]).trim().split('\n').filter(Boolean)
      this.commits = lines.map(line => {
        const separator = line.indexOf('\0')
        const commit = line.slice(0, separator)
        if (!OBJECT_ID.test(commit)) throw new Error('Archive history returned unrecognized commit')
        this.subjects.set(commit, line.slice(separator + 1))
        return commit
      })
    }
    return this.commits
  }

  blob(commit: string, relative: string): string | undefined {
    if (!this.trees.has(commit)) {
      const rows = this.command(['ls-tree', '-r', '-z', commit]).split('\0').filter(Boolean)
      const tree = new Map<string, { blob: string; regular: boolean }>()
      for (const row of rows) {
        const match = /^(\d+) (?:blob|commit) ([a-f0-9]{40,64})\t([\s\S]+)$/.exec(row)
        if (match === null) throw new Error('Unable to identify documentary evidence of archived commit tree')
        tree.set(match[3]!, { blob: match[2]!, regular: match[1] === '100644' || match[1] === '100755' })
      }
      this.trees.set(commit, tree)
    }
    const entry = this.trees.get(commit)!.get(relative)
    if (entry !== undefined && !entry.regular) throw new Error('Archive commit target is not an ordinary file')
    return entry?.blob
  }

  parents(commit: string): readonly string[] {
    if (!this.lineage.has(commit)) {
      const parts = this.command(['rev-list', '--parents', '-n', '1', commit]).trim().split(/\s+/)
      if (parts[0] !== commit || parts.some(part => !OBJECT_ID.test(part))) throw new Error('Archive submission parent tree evidence cannot be verified')
      this.lineage.set(commit, parts.slice(1))
    }
    return this.lineage.get(commit)!
  }

  receiptCommit(receipt: ArchiveReceipt): string | undefined {
    const range = receipt.baseHead === null ? this.head : `${receipt.baseHead}..${this.head}`
    if (!this.ranges.has(range)) {
      if (receipt.baseHead !== null) {
        const ancestor = openingGit(this.root, ['merge-base', '--is-ancestor', receipt.baseHead, this.head])
        if (ancestor.status !== 0) throw new Error('The baseline for the archived receipt is not in the current history and closure cannot be verified')
      }
      this.ranges.set(range, this.command(['rev-list', range]).trim().split('\n').filter(Boolean))
    }
    for (const commit of this.ranges.get(range)!) {
      if (archiveCommitMatches(receipt, commit, this)) return commit
    }
    return undefined
  }

  committed(receipt: ArchiveReceipt): boolean {
    return this.receiptCommit(receipt) !== undefined
  }

  currentOutputs(receipt: ArchiveReceipt, required: readonly string[]): boolean {
    return required.every(relative => {
      const output = receipt.outputs.find(item => item.relPath === relative)
      return output !== undefined && this.blob(this.head, relative) === output.gitBlob
    })
  }

  historicalTexts(relative: string, receiptBlobs: readonly string[] = []): readonly string[] {
    const blobs = new Set<string>(receiptBlobs)
    for (const commit of this.history()) {
      if (!/^(?:ch|retcon):/.test(this.subjects.get(commit) ?? '')) continue
      const blob = this.blob(commit, relative)
      if (blob !== undefined) blobs.add(blob)
    }
    return [...blobs].map(blob => this.text(blob))
  }


}
