import { useEffect, useRef, useState } from 'react'
import { GitCompareArrows, Play, X } from 'lucide-react'
import {
  api,
  render,
  type Config,
  type Template,
  type Values,
  type Output,
  type Metrics,
} from './api'
import './compare.css'

type Target = Pick<Template, 'provider' | 'model'>
type Outcome = (Output & Metrics) | { error: string }
type Props = {
  config: Config
  template: Template
  values: Values
  close: () => void
  refresh: () => Promise<void>
}

function summary(results: Outcome[]) {
  const [a, b] = results
  if ('error' in a || 'error' in b)
    return 'error' in a && 'error' in b ? 'Both calls failed' : 'One call failed'
  const delta = a.latency_ms - b.latency_ms
  const timing =
    delta === 0
      ? 'Equal latency'
      : (delta < 0 ? 'A' : 'B') + ' finished ' + Number(Math.abs(delta).toFixed(2)) + ' ms sooner'
  return (a.content === b.content ? 'Identical outputs' : 'Different outputs') + ' · ' + timing
}

export default function Compare({ template, values, config, close, refresh }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const [targets, setTargets] = useState<Target[]>([
    { provider: template.provider, model: template.model },
    { provider: 'mock', model: 'echo' },
  ])
  const [results, setResults] = useState<Outcome[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [keep, setKeep] = useState(false)
  const live = targets.filter((t) => t.provider === 'gemini').length
  const missing = Object.keys(values).filter((k) => !values[k].trim())
  const issue = !template.user_prompt.trim()
    ? 'Enter a user prompt in the playground.'
    : missing.length
      ? 'Fill in these variables in the playground first — ' + missing.join(', ')
      : !Number.isInteger(template.max_tokens) ||
          template.max_tokens < 1 ||
          template.max_tokens > config.max_tokens
        ? 'Set a valid token limit in the playground.'
        : live && !config.gemini_configured
          ? 'Configure Gemini in backend/.env and restart the API.'
          : ''
  function change(index: number, next: Target) {
    setTargets(targets.map((t, i) => (i === index ? next : t)))
    setResults(undefined)
    setError('')
  }
  async function run() {
    if (busy || issue) return
    setError('')
    setBusy(true)
    setResults(undefined)
    try {
      setResults(
        await api<Outcome[]>('playground/compare', {
          baseline: { ...template, ...targets[0], variables: values, keep_history: keep },
          challenger: targets[1],
        }),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setKeep(false)
      setBusy(false)
      void refresh()
    }
  }
  return (
    <dialog
      className="duel"
      ref={dialog}
      aria-labelledby="compare-title"
      onCancel={(e) => {
        if (busy) e.preventDefault()
      }}
      onClose={close}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id="compare-title">
            <GitCompareArrows />
            Compare models
          </h2>
          <button
            aria-label="Close comparison"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <details open={!results}>
          <summary>Shared prompt · {template.max_tokens || '—'} max tokens</summary>
          {template.system_prompt && <pre>{render(template.system_prompt, values)}</pre>}
          <pre>{render(template.user_prompt, values)}</pre>
        </details>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run()
          }}
        >
          <div className="target-grid">
            {targets.map(({ provider, model }, i) => {
              const side = i ? 'B' : 'A'
              const result = results?.[i]
              return (
                <div key={side} className="target">
                  <div className="target-settings">
                    <b>{side}</b>
                    <select
                      aria-label={'Provider ' + side}
                      disabled={busy}
                      value={provider}
                      onChange={(e) => {
                        const next = e.target.value as Target['provider']
                        change(i, {
                          provider: next,
                          model: next === 'mock' ? 'echo' : (config.gemini ?? ''),
                        })
                      }}
                    >
                      <option value="mock">Mock · local</option>
                      <option value="gemini">Google Gemini</option>
                    </select>
                  </div>
                  <input
                    aria-label={'Model ' + side}
                    value={model}
                    required
                    pattern={/^[A-Za-z0-9][A-Za-z0-9._\-]{0,99}$/.source}
                    maxLength={100}
                    placeholder="Model ID"
                    disabled={busy || provider === 'mock'}
                    onChange={(e) => change(i, { provider, model: e.target.value })}
                  />
                  {result &&
                    ('error' in result ? (
                      <p role="alert">{result.error}</p>
                    ) : (
                      <>
                        <pre>{result.content}</pre>
                        <div className="reading">
                          <strong>{result.latency_ms} ms</strong>
                          <span>{result.input_tokens ?? '—'} in</span>
                          <span>{result.output_tokens ?? '—'} out</span>
                          <span>{result.finish_reason}</span>
                        </div>
                      </>
                    ))}
                </div>
              )
            })}
          </div>
          <p role="status">
            {busy
              ? 'Waiting for both responses…'
              : results
                ? summary(results)
                : live === 0
                  ? 'Offline check · Both mocks echo the user prompt.'
                  : 'Both models receive the same rendered prompt.'}
          </p>
          {(issue || error) && <p role="alert">{issue || error}</p>}
          {live > 0 && (
            <p>
              {live} Gemini {live === 1 ? 'call' : 'calls'} will send both prompts to Google.
              Charges may apply.
            </p>
          )}
          <div className="compare-foot">
            <label>
              <input
                type="checkbox"
                checked={keep}
                disabled={busy}
                onChange={(e) => setKeep(e.target.checked)}
              />
              Save both inputs and responses locally
            </label>
            <button className="primary" disabled={busy || !!issue}>
              <Play fill="currentColor" />
              {busy ? 'Comparing…' : results ? 'Run again' : 'Run comparison'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  )
}
