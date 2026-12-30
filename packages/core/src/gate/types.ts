/**
 * dsh tools/pre-execute minimal local type(not dependent on @deepseek-ai/dsh-tools).
 * Surface and dsh 0.1.1-rc.2 Alignment:allow / deny / ask.
 */

export type PreToolDecision =
  | { readonly kind: 'allow' }
  | { readonly kind: 'deny'; readonly reason: string }
  | { readonly kind: 'ask'; readonly reason?: string }

/** Access control only requires tool name and parameters;The rest ToolExecution FieldbyhostholdYes. */
export interface ToolCall {
  readonly name: string
  readonly arguments: unknown
}

export type FileAccessDecision =
  | { readonly allow: true; readonly zone: 'Draft area'; readonly relPath: string }
  | { readonly allow: false; readonly reason: string; readonly zone?: string; readonly relPath?: string }
