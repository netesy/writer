import React, { useId } from 'react'
import { Checkbox, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ClientHost } from './host'
import { preferencesFor, usePreferences } from './preferences'
import type { WebnovelPreferences } from '../preferences'

export const WRITER_BUNDLES = ['@maximus/dsh-writer-full', '@maximus/dsh-writer'] as const

export function WriterBundleConfig({ host }: { host: ClientHost }) {
  const state = usePreferences(host), store = preferencesFor(host), id = useId()
  const disabled = !state.writable || state.busy
  const checkbox = (key: keyof Pick<WebnovelPreferences, 'showVisualTab' | 'showLayoutSwap' | 'showIndexGuideCard' | 'defaultGraphShowUnknown' | 'defaultGraphShowPlans' | 'autoIndexOnCommit'>, label: string) =>
    <Checkbox checked={state.value[key]} disabled={disabled} label={label} onChange={value => { void store.set(key, value) }} />
  return <div className="webnovel nw-preferences">
    <h2 className="nw-preferences-title">Writer Preferences</h2>
    {!state.writable ? <p className="nw-preferences-note" role="status">Current environment configuration is read-only, unable to modify preferences.</p> : null}
    <section className="nw-preference-group" data-webnovel-pref-group="visibility" tabIndex={-1} aria-label="Entry & Visibility">
      <h3 className="nw-preference-title">Entry & Visibility</h3>
      {checkbox('showVisualTab', 'Visual · Conversation Area Tag')}
      {checkbox('showLayoutSwap', 'Workspace · Layout Swap Button')}
      {checkbox('showIndexGuideCard', 'Retrieval Index · Guide Card')}
      <p className="nw-preferences-note">After hiding the guide card, you can still open the retrieval index from the study room. Hiding the swap button will restore the default columns.</p>
    </section>
    <section className="nw-preference-group" data-webnovel-pref-group="views" tabIndex={-1} aria-label="View Defaults">
      <h3 className="nw-preference-title">View Defaults</h3>
      <SegmentedControl id={id + '-mode'} label="Visualization · Default Sub-view" value={state.value.defaultVisualMode} disabled={disabled}
        options={[{ value: 'workflow', label: 'Progress · Current Activity' }, { value: 'graph', label: 'Relationship · Character Focus' }, { value: 'chapters', label: 'Progress · Chapter List' }]}
        onChange={value => { void store.set('defaultVisualMode', value) }} />
      <SegmentedControl id={id + '-perspective'} label="Relationships · Default Perspective" value={state.value.defaultGraphPerspective} disabled={disabled}
        options={[{ value: 'author', label: 'Author Perspective' }, { value: 'reader', label: 'Disclosed Only' }]}
        onChange={value => { void store.set('defaultGraphPerspective', value) }} />
      {checkbox('defaultGraphShowUnknown', 'Relationship · Show Time-Unlabeled')}
      {checkbox('defaultGraphShowPlans', 'Relationship · Include Plans')}
      <p className="nw-preferences-note">Temporary switching within the view will not change these defaults.</p>
    </section>
    <section className="nw-preference-group" data-webnovel-pref-group="retrieval" tabIndex={-1} aria-label="Retrieval">
      <h3 className="nw-preference-title">Retrieval</h3>
      {checkbox('autoIndexOnCommit', 'Retrieval · Auto-Update After Commit')}
      <p className="nw-preferences-note">Applies to all works under this configuration, including Git commits from terminals and other editors. Background updates do not affect the main text submission.</p>
    </section>
    {state.notice ? <p className="nw-preferences-note" role="status">{state.notice}</p> : null}
  </div>
}

export function installBundleConfig(host: ClientHost): void {
  host.slots.inject('plugins.bundle.config', () => {
    const offs = WRITER_BUNDLES.map(key => host.slots.register({ name: 'plugins.bundle.config', key }, () => <WriterBundleConfig host={host} />))
    return () => { for (const off of offs.reverse()) off() }
  })
}
