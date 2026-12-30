import type { SettingsForms } from '@deepseek-ai/dsh-settings'
import { hasExplicitAutoIndex, normalizeWebnovelPreferences, WEBNOVEL_SETTINGS_NAMESPACE } from './preferences'
import type { IndexAutoPreference } from './indexing/manager'

type Settings = Pick<SettingsForms, 'describe' | 'update'>
/** Host settings owns the one persisted control. */
export function createIndexAutoPreference(settings: () => Settings | undefined, fallback: () => unknown): IndexAutoPreference {
  const descriptor = () => settings()?.describe().find(item => item.ns === WEBNOVEL_SETTINGS_NAMESPACE)
  const selected = (raw: unknown): boolean | undefined => hasExplicitAutoIndex(raw) ? normalizeWebnovelPreferences(raw).autoIndexOnCommit : undefined
  const get = () => {
    const row = descriptor()
    return selected(row?.user) ?? selected(row?.value) ?? selected(fallback())
  }
  const write = async (value: boolean) => {
    const host = settings(), row = descriptor()
    if (!host || !row) throw new Error('DSH settings are not writable; the automatic index setting was not saved')
    await host.update(WEBNOVEL_SETTINGS_NAMESPACE, { autoIndexOnCommit: value }, row.revision)
  }
  return {
    get,
    set: enabled => write(enabled),
  }
}
