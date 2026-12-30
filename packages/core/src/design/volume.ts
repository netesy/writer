/**
 * Three pieces of current volume planning(Format specification §3.2 / D27 / D56 Plan A):outline / planning timeline / recent window.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseWindow } from '../derive/scan'
import { isWindowEntryReady } from '../derive/states'
import { writeFileAtomic, type FileOp } from '../repo/atomic'
import { pad, paths } from '../repo/paths'
import { bookWriter } from '../repo/atomic'
import { prepareDesignDoc, type DesignWriteResult } from './skeleton'

export interface WindowItem {
  readonly Name_2: string
  readonly Status: string
}

export interface TimelineEvent {
  readonly Name_2: string
  readonly Successively?: string
  readonly Parallel?: string
  readonly Interval?: string
}

export interface TimelineAnchor {
  readonly Name_2: string
}

export const ScaffoldingSection = ['narrative structure', 'arc', 'Clues advance', 'CashOutAtTheEndOfTheRoll'] as const

export function volumeOutlineGaps(body: string): string[] {
  const titles = new Set<string>()
  for (const line of body.split(/\r?\n/)) {
    const match = /^##\s+(.+?)\s*$/.exec(line.trim())
    if (match === null) continue
    titles.add((match[1] ?? '').replace(/\s*[[(](?:Confirmed|Leave blank|Tentative)[〕)]\s*$/, '').trim())
  }
  return ScaffoldingSection.filter((name) => !titles.has(name)).map((name) => `The outline paragraph is incomplete:${name}`)
}

function writeVolumeOutlineLocked(bookRoot: string, Volume: number, body: string): void {
  const op = prepareVolumeOutline(bookRoot, Volume, body)
  writeFileAtomic(bookRoot, op.relPath, op.content)
}

export function prepareVolumeOutline(bookRoot: string, Volume: number, body: string): FileOp & { result: DesignWriteResult } {
  return prepareDesignDoc(bookRoot, paths.Outline(Volume), body, 'Confirmation of outline')
}

export const writeVolumeOutline = bookWriter(writeVolumeOutlineLocked)

/**
 * Volume summary download preparation(Task21, Piece one;Format specification §3.4):
 * True source artifact written by writer;Version agreement inherited prepareDesignDoc(first time v1,Textchange +1/parent versionrefer toOld version,
 * Rerun the reused version as is--Rerun idempotent).Generate module「Volume summary confirmation".
 */
export function prepareVolumeSummary(bookRoot: string, Volume: number, body: string): FileOp & { result: DesignWriteResult } {
  return prepareDesignDoc(bookRoot, paths.VolumeSummary(Volume), body, 'Volume summary confirmation')
}

function writePlanTimelineLocked(bookRoot: string, Volume: number, body: string): void {
  const op = preparePlanTimeline(bookRoot, Volume, body)
  writeFileAtomic(bookRoot, op.relPath, op.content)
}

export function preparePlanTimeline(bookRoot: string, Volume: number, body: string): FileOp & { result: DesignWriteResult } {
  return prepareDesignDoc(bookRoot, paths.PlanningTimeline(Volume), body, 'Plan timeline confirmation')
}

export const writePlanTimeline = bookWriter(writePlanTimelineLocked)

export function prepareRecentWindow(Volume: number, items: readonly WindowItem[]): FileOp {
  const lines = ['# recent window', '', ...items.map((i) => `- ${i.Name_2} [${i.Status}〕`), '']
  return { relPath: paths.RecentWindow(Volume), content: lines.join('\n') }
}

function writeRecentWindowLocked(bookRoot: string, Volume: number, items: readonly WindowItem[]): void {
  const op = prepareRecentWindow(Volume, items)
  writeFileAtomic(bookRoot, op.relPath, op.content)
}

export const writeRecentWindow = bookWriter(writeRecentWindowLocked)

/** Lock progressive lightening shape:Window overlay allows fine writing,Outside the window onlyanchor point. */
export function planTimelineBody(input: {
  readonly windowEvents: readonly TimelineEvent[]
  readonly anchors: readonly TimelineAnchor[]
}): string {
  const win = input.windowEvents.map((e) => {
    const bits = [
      e.Successively ? `successively:${e.Successively}` : null,
      e.Parallel ? `Parallel:${e.Parallel}` : null,
      e.Interval ? `interval:${e.Interval}` : null,
    ].filter((x): x is string => x !== null)
    return bits.length === 0 ? `- ${e.Name_2}` : `- ${e.Name_2}(${bits.join(';')})`
  })
  const anchors = input.anchors.map((a) => `- ${a.Name_2}`)
  return [
    '# planning timeline',
    '',
    '## window overlay',
    '',
    ...(win.length === 0 ? ['- [Leave blank〕'] : win),
    '',
    '## anchor point outside window',
    '',
    ...(anchors.length === 0 ? ['- [Leave blank〕'] : anchors),
    '',
  ].join('\n')
}

export function checkVolumeReady(bookRoot: string, Volume = 1):
  | { readonly ok: true }
  | { readonly ok: false; readonly gaps: readonly string[] } {
  const gaps: string[] = []
  if (!exists(bookRoot, paths.Outline(Volume))) gaps.push('The outline does not exist')
  if (!exists(bookRoot, paths.PlanningTimeline(Volume))) gaps.push('Planning timeline does not exist')
  const WindowAbs = path.join(bookRoot, paths.RecentWindow(Volume))
  let WindowText: string | null = null
  try { WindowText = fs.readFileSync(WindowAbs, 'utf-8') } catch { WindowText = null }
  if (WindowText === null) gaps.push('Recent window does not exist')
  else if (!parseWindow(WindowText).some((e) => isWindowEntryReady(e.state))) {
    gaps.push('There are no entries in the recent window')
  }
  return gaps.length === 0 ? { ok: true } : { ok: false, gaps }
}

function exists(root: string, rel: string): boolean {
  try { return fs.existsSync(path.join(root, rel)) } catch { return false }
}

export function volumeDir(Volume: number): string {
  return `outline/Volume planning/volume${pad(Volume)}`
}
