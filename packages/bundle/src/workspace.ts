/**
 * Installation(PRD §6.1 / plugin-spec §12 / §16「Wiring")--Scope of work registration + Study scaffolding.
 *
 * first run(workspaceRegistry is empty)time:Select directory → Verify → Register for that one workspace →
 * fall `study room/{Conception,inspiration pool,author memory,knowledge base}` Four empty directories(Idempotent).
 *
 * pure logic(Verify/scaffolding)Separate from host access:The verification and scaffolding of this document are pure functions and can be tested.,
 * `pickWorkspaceDirectory` is the discriminant switch(directoryPicker capability).
 */

import * as fs from 'node:fs'
import * as path from 'node:path'

/** Bookstore catalog(PRD §9.1 Glossary:draft concept/inspiration pool/author memory/knowledge base). */
export const STUDY_DIRS = ['Conception', 'inspiration pool', 'author memory', 'knowledge base'] as const

/** Directory verification results(Pre-installation inspection of candidate work scopes,PRD §4.5 / plugin-spec §12). */
export type WorkspaceValidation =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string }

/**
 * Verify whether the candidate directory can be used as a work scope:
 * - savein,is a directory;
 * - No git warehouse(Avoid contact with various bookstores git -C Fight to build nested warehouse);
 * - Not in any registered workspace under / no one else workspace itself(resolveByPath ownerless);
 * - not in any git Inside the warehouse(findProjectRoot Cannot hit the outer warehouse,Otherwise skill path movement).
 */
export function validateWorkspacePath(
  candidate: string,
  resolveByPath: (p: string) => unknown | undefined,
  isInsideAnyWorkspace: (p: string) => boolean,
): WorkspaceValidation {
  let stat: fs.Stats
  try {
    stat = fs.statSync(candidate)
  } catch {
    return { ok: false, reason: 'Directory does not exist or is inaccessible' }
  }
  if (!stat.isDirectory()) return { ok: false, reason: 'Not a directory' }
  const real = fs.realpathSync(candidate)
  if (resolveByPath(real) !== undefined) return { ok: false, reason: 'The directory is already registered workspace' }
  if (isInsideAnyWorkspace(real)) return { ok: false, reason: 'This directory is located in the registered workspace internal' }
  if (isGitRepo(real)) return { ok: false, reason: 'The scope of work itself must not be git warehouse(Meeting with each bookstore git -C fight,makeNestedwarehouse)' }
  if (insideGitRepo(real)) return { ok: false, reason: 'The scope of work must not fall into someone else\'s git Inside the warehouse(Otherwise findProjectRoot Hit the outer bin)' }
  return { ok: true }
}

function isGitRepo(p: string): boolean {
  return fs.existsSync(path.join(p, '.git'))
}

/** Looking up level by level .git(Simulation findProjectRoot of marker Check;It is not required to be a directory--stat Just exist). */
function insideGitRepo(start: string): boolean {
  let cur = path.resolve(start)
  for (;;) {
    const marker = path.join(cur, '.git')
    try {
      fs.statSync(marker)
      return true
    } catch {
      // continue upward
    }
    const parent = path.dirname(cur)
    if (parent === cur) return false
    cur = parent
  }
}

/**
 * Study room scaffolding(Idempotent):`<Scope of work>/study room/{Conception,inspiration pool,author memory,knowledge base}`.
 * Returns a list of actual existing subdirectories(Already exists without duplication).
 */
export function scaffoldStudy(workspaceRoot: string): readonly string[] {
  const studyRoot = path.join(workspaceRoot, 'study room')
  fs.mkdirSync(studyRoot, { recursive: true })
  const created: string[] = []
  for (const dir of STUDY_DIRS) {
    const p = path.join(studyRoot, dir)
    fs.mkdirSync(p, { recursive: true })
    created.push(p)
  }
  return created
}

/** directoryPicker minimal type of discriminant ability(mirror dsh,Anti-lock full type). */
export type DirectoryPickerCapabilityLike =
  | {
      readonly kind: 'native'
      readonly pick: (signal: AbortSignal) => Promise<string | null>
    }
  | {
      readonly kind: 'browse'
      readonly list: (p?: string, signal?: AbortSignal) => Promise<Readonly<{
        readonly path: string
        readonly entries: ReadonlyArray<{ readonly name: string; readonly path: string }>
      }>>
      readonly createDirectory: (p: string, name: string) => Promise<string>
    }

/**
 * use directoryPicker Select work scope directory;When the backend is unknown hide affordance(Return undefined).
 * @returns Selected directory absolute path;When canceled or unavailable null/undefined.
 */
export async function pickWorkspaceDirectory(
  capability: DirectoryPickerCapabilityLike | undefined,
  signal: AbortSignal,
): Promise<string | null | undefined> {
  if (capability === undefined) return undefined
  if (capability.kind === 'native') {
    return capability.pick(signal)
  }
  // browse backend:Requires in-app browser UI drive(First-level directory)Select directory;First version minimized
  // Do not automatically select home(Prevent home directories from being created without author selection study room/),Return undefined Wait UI Browse.
  return undefined
}

// original StorageDomainLike / persistWorkspaceRoot / loadWorkspaceRoot Delete(2026-09-01,Auditor A2).
// Reason:workspaceRegistry「Passstorage collardomainnumberAccording toshapestoragemyselfofrecord"(dsh workspace.zh.md),
// storageDomain with sessionPersistence is its required startup dependency -- The working scope path is already saved,
// We save another copy to rebuild what the host has given us.(Same R10 Self-built skill sendnow,R16 Self-built book registration).
// spec §12 ThatArticle「storageDomain MoreDon'tsaveScope of workpath"ofNot nuclearitemAccordinglyreceivemouth:NoMust exist.
// incidental facts:persistWorkspaceRoot no caller → This field has never been written to → loadWorkspaceRoot Constant return
// undefined,Therefore, these three symbols are dead codes,DeleteFunctioninsex.Scope of workuniformlyfrom workspaceRegistry take.
