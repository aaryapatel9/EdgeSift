export type Config = {gemini_configured: boolean; gemini: string | null; max_tokens: number; snapshot_days: number}
export type Template = {
  provider: 'mock' | 'gemini'
  model: string
  max_tokens: number
  system_prompt: string
  user_prompt: string
}
export type Values = Record<string, string>
export type Revision = {id: number; name: string; version: number; created_at: string; template: Template}
export type Output = {content: string; finish_reason: string | null}
export type Metrics = {
  provider: string; model: string; latency_ms: number
  input_tokens: number | null; output_tokens: number | null
}
export type Run = Metrics & {
  id: number; created_at: string; status: string
  inputs: (Template & {variables: Values}) | null; output: Output | null
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/v1/' + path, body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  } : {})
  const data = await response.json().catch(() => null)
  if (!response.ok || data == null) {
    throw new Error(typeof data?.detail === 'string' ? data.detail :
      response.status === 422 ? 'Check the model, variables and token limit.' : 'Check the local API connection.')
  }
  return data
}

export function variables(template: Template) {
  const text = template.system_prompt + '\n' + template.user_prompt
  return [...new Set(Array.from(text.matchAll(/{{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*}}/g), m => m[1]))]
}

export function render(text: string, values: Values) {
  return text.replace(/{{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*}}/g,
    (all, key) => Object.hasOwn(values,key) && values[key].trim() ? values[key] : all)
}
