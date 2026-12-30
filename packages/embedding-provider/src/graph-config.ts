import z from '@deepseek-ai/schemastery'

export interface GraphSettings { enabled?: boolean; provider?: string; model?: string; timeoutMs?: number }
export const GraphConfig: z<GraphSettings> = z.object({
  enabled: z.boolean().default(false).description('Provides an independent graph extraction model; after saving the configuration, it still needs to be manually enabled on the relationship page of each book'),
  provider: z.string().description('Hosting provider routing'),
  model: z.string().description('Map extraction model'),
  timeoutMs: z.number().step(1).min(100).max(180000).default(60000),
})
export function resolveGraphSettings(input: GraphSettings): Required<Omit<GraphSettings, 'enabled'>> | undefined {
  if (!input.enabled) return undefined
  const checked = GraphConfig(input)
  if (!checked.provider?.trim() || !checked.model?.trim()) throw new Error('Please fill in the host provider and model of the graph chat model')
  return { provider: checked.provider.trim(), model: checked.model.trim(), timeoutMs: checked.timeoutMs! }
}
