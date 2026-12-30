import { useEffect, useState } from 'react'
import { isAbsoluteWorkspacePath } from '@deepseek-ai/dsh-util-workspace-path'
import type { StudyShelf } from '../study/types'
import type { ClientHost } from './host'
import type { EditorStore } from './store'

type Frame = { kind: 'ready' } | { kind: 'change'; change: { absolutePath: string } }
interface WatchRemote {
  workspaceFiles: { changes(sessionId: string, target: string | { path: string }, signal: AbortSignal): AsyncIterable<Frame> }
  $stream<T>(options: { name: string; open(signal: AbortSignal): AsyncIterable<T>; ended(accepted: boolean): Error }): AsyncIterable<{ value: T; accept(): void }> & { dispose(): Promise<void> }
}

/** Watch mounted directory views; never notify an Agent or write business files. */
export function useDirectoryWatch(host: ClientHost, sessionId: string, path: string | undefined, store: EditorStore, protocol: StudyShelf['watchProtocol']): string | undefined {
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!path) return
    if (!isAbsoluteWorkspacePath(path) || (protocol !== 'path' && protocol !== 'location')) {
      setError('Automatic catalog refresh is temporarily unavailable, please refresh manually.')
      return
    }
    const remote = host.get('remote') as WatchRemote | undefined
    if (!remote?.workspaceFiles?.changes || !remote.$stream) { setError('The current host does not support directory monitoring, please refresh manually.'); return }
    let live = true
    const stream = remote.$stream<Frame>({ name: 'Study catalog ' + path,
      open: signal => remote.workspaceFiles.changes(sessionId, protocol === 'location' ? { path } : path, signal),
      ended: () => new Error('Directory monitoring has ended, please refresh manually'),
    })
    void (async () => {
      try {
        for await (const item of stream) {
          if (!live) break
          if (item.value.kind === 'ready') { item.accept(); setError(undefined) }
          store.invalidate(sessionId)
        }
      } catch { if (live) setError('Automatic catalog refresh is temporarily unavailable, please refresh manually.') }
    })()
    return () => { live = false; void stream.dispose().catch(() => {}) }
  }, [host, sessionId, path, store, protocol])
  return error
}
