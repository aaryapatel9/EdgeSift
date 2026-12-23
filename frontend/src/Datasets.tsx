import { useEffect, useRef, useState } from 'react'
import { Download, Play, Plus, TableProperties, Trash2, Upload, X } from 'lucide-react'
import {
  api,
  render,
  type Template,
  type Config,
  type Values,
  type Output,
  type Metrics,
} from './api'
import './datasets.css'

const checks = {
  nonempty: 'Not blank',
  contains: 'Contains',
  excludes: 'Excludes',
  equals: 'Exact match',
  json: 'Valid JSON',
}
type Row = { name: string; text: string; check: keyof typeof checks; expected: string }
type Verdict = {
  status: 'pass' | 'fail' | 'error'
  error: string | null
  result: (Output & Metrics) | null
}
type Props = {
  open: boolean
  config: Config
  template: Template
  values: Values
  close: () => void
  refresh: () => Promise<void>
}
const needsValue = (check: Row['check']) => check !== 'nonempty' && check !== 'json'
const valid = (r: Row) =>
  r.name.trim() && r.text.trim() && (!needsValue(r.check) || r.expected.trim())

function parseRows(source: string): Row[] {
  const data: unknown = JSON.parse(source)
  if (!Array.isArray(data) || !data.length || data.length > 12) throw new Error()
  return data.map(({ name, text, check = 'nonempty', expected = '' }) => {
    if (
      typeof name !== 'string' ||
      name.length > 80 ||
      typeof text !== 'string' ||
      text.length > 32000 ||
      typeof expected !== 'string' ||
      expected.length > 32000 ||
      typeof check !== 'string' ||
      !Object.hasOwn(checks, check)
    )
      throw new Error()
    const row = { name, text, check: check as Row['check'], expected }
    if (!valid(row)) throw new Error()
    return row
  })
}

export default function Datasets({ open, config, template, values, close, refresh }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [results, setResults] = useState<Verdict[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [ai, setAi] = useState(false)
  const [keep, setKeep] = useState(false)
  const [filter, setFilter] = useState(false)
  const live = template.provider === 'gemini'
  const settings = { ...template, variables: values }
  const seed = render(template.user_prompt, values)
  const system = render(template.system_prompt, values)
  const missing = Object.keys(values).filter((k) => !values[k].trim())
  const problem = missing.length
    ? 'Fill in the playground variables — ' + missing.join(', ')
    : !seed.trim()
      ? 'Enter a seed prompt in the playground.'
      : ''
  const modelProblem =
    live && (!config.gemini_configured || !template.model.trim())
      ? 'Configure Gemini and select a model in the playground.'
      : ''
  const passed = results.filter((r) => r.status === 'pass').length
  const errors = results.filter((r) => r.status === 'error').length
  const invalid = rows.findIndex((r) => !valid(r))
  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  useEffect(() => {
    setResults([])
    setFilter(false)
    setKeep(false)
    setError('')
  }, [template, system])
  function replace(next: Row[]) {
    setRows(next)
    setResults([])
    setFilter(false)
    setError('')
    setKeep(false)
  }
  function update(i: number, patch: Partial<Row>) {
    replace(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)))
  }
  function confirmReplace() {
    return !rows.length || window.confirm('Replace the current dataset and its results?')
  }
  async function generate() {
    if (!confirmReplace()) return
    setBusy('Generating…')
    setError('')
    try {
      replace(
        await api<Row[]>('datasets/generate', {
          ...settings,
          provider: ai ? 'gemini' : 'mock',
          model: ai ? config.gemini : 'echo',
        }),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
      if (ai) void refresh()
    }
  }
  async function run() {
    setBusy('Running…')
    setResults([])
    setError('')
    setFilter(false)
    try {
      setResults(
        await api<Verdict[]>('datasets/run', {
          settings: { ...settings, keep_history: keep },
          cases: rows,
        }),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
      setKeep(false)
      void refresh()
    }
  }
  async function loadFile(source: File) {
    setBusy('Importing…')
    try {
      if (source.size > 4000000) throw new Error()
      const parsed = parseRows(await source.text())
      if (confirmReplace()) replace(parsed)
    } catch {
      setError('Import a JSON array with 1–12 valid cases. Each needs a name and text.')
    } finally {
      setBusy('')
    }
  }
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }),
    )
    a.download = 'edgesift-dataset.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <dialog
      className="dataset"
      ref={dialog}
      aria-labelledby="dataset-title"
      onCancel={(e) => {
        if (busy) e.preventDefault()
      }}
      onClose={() => {
        setKeep(false)
        setAi(false)
        close()
      }}
    >
      <div className="ds-bar">
        <h2 id="dataset-title">
          <TableProperties />
          Datasets
        </h2>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void loadFile(f)
          }}
        />
        <button disabled={!!busy} onClick={() => file.current?.click()}>
          <Upload />
          Import
        </button>
        <button
          disabled={!!busy || !rows.length || invalid >= 0}
          title="Download inputs and checks as JSON"
          onClick={download}
        >
          <Download />
          Export
        </button>
        <button
          disabled={!!busy}
          aria-label="Close datasets"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
      </div>
      <div className="ds-body">
        <div className="ds-seed">
          <details open={!rows.length}>
            <summary>
              Playground seed · {template.model} · {template.max_tokens} max tokens
            </summary>
            {system && <pre>{system}</pre>}
            <pre>{seed}</pre>
          </details>
          <div className="ds-tools">
            <select
              aria-label="Generation method"
              disabled={!!busy}
              value={ai ? 'gemini' : 'local'}
              onChange={(e) => setAi(e.target.value === 'gemini')}
            >
              <option value="local">Local variations</option>
              <option value="gemini" disabled={!config.gemini_configured || !config.gemini}>
                Gemini edge cases
              </option>
            </select>
            <button className="ds-generate" disabled={!!busy || !!problem} onClick={generate}>
              Generate cases
            </button>
          </div>
          {ai && (
            <p>
              Generation sends the seed message to Google using {config.gemini}. One request may
              incur charges.
            </p>
          )}
        </div>
        <div className="ds-tools">
          <strong>{rows.length} / 12 cases</strong>
          {results.length > 0 && (
            <button aria-pressed={filter} onClick={() => setFilter(!filter)}>
              Failures & errors only
            </button>
          )}
          <button
            disabled={!!busy || rows.length >= 12}
            onClick={() =>
              replace([
                ...rows,
                { name: 'Case ' + (rows.length + 1), text: '', check: 'nonempty', expected: '' },
              ])
            }
          >
            <Plus />
            Add case
          </button>
        </div>
        <p>
          {rows.length
            ? 'Each case replaces the user message. Text checks are case-sensitive.'
            : 'Generate variations from your prompt or import a JSON dataset. Review each input and choose what its response must satisfy.'}
        </p>
        {rows.map((row, i) => {
          const verdict = results[i]
          if (filter && verdict?.status === 'pass') return null
          return (
            <fieldset key={i} disabled={!!busy} className="ds-case">
              <div className="ds-tools">
                <span>{String(i + 1).padStart(2, '0')}</span>
                <input
                  aria-label={'Case name ' + (i + 1)}
                  maxLength={80}
                  value={row.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
                {verdict && <b data-status={verdict.status}>{verdict.status}</b>}
                <button
                  aria-label={'Remove case ' + (i + 1)}
                  onClick={() => replace(rows.filter((_, j) => i !== j))}
                >
                  <Trash2 />
                </button>
              </div>
              <div className="ds-fields">
                <textarea
                  aria-label={'Input ' + (i + 1)}
                  placeholder="User message"
                  maxLength={32000}
                  rows={3}
                  value={row.text}
                  onChange={(e) => update(i, { text: e.target.value })}
                />
                <div>
                  <select
                    aria-label={'Check ' + (i + 1)}
                    value={row.check}
                    onChange={(e) =>
                      update(i, { check: e.target.value as Row['check'], expected: '' })
                    }
                  >
                    {Object.entries(checks).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {needsValue(row.check) && (
                    <textarea
                      aria-label={'Expected text ' + (i + 1)}
                      rows={2}
                      placeholder="Expected text"
                      value={row.expected}
                      maxLength={32000}
                      onChange={(e) => update(i, { expected: e.target.value })}
                    />
                  )}
                </div>
              </div>
              {verdict?.error && <p role="alert">{verdict.error}</p>}
              {verdict?.result && (
                <details open={verdict.status === 'fail'}>
                  <summary>Response · {verdict.result.latency_ms} ms</summary>
                  <pre>{verdict.result.content}</pre>
                </details>
              )}
            </fieldset>
          )
        })}
        {filter && passed === rows.length && <p>All cases passed.</p>}
      </div>
      <div className="ds-foot">
        {results.length > 0 && (
          <strong role="status">
            {passed} passed · {results.length - passed - errors} failed · {errors} errors
          </strong>
        )}
        {(error || problem || modelProblem || invalid >= 0) && (
          <p role="alert">
            {error ||
              problem ||
              modelProblem ||
              'Complete case ' + (invalid + 1) + ' before running.'}
          </p>
        )}
        {live && !!rows.length && (
          <p>
            Running sends {rows.length} cases with system instructions to Google. Charges may apply.
          </p>
        )}
        <div className="ds-tools">
          <label>
            <input
              type="checkbox"
              disabled={!!busy}
              checked={keep}
              onChange={(e) => setKeep(e.target.checked)}
            />
            Save inputs and responses locally
          </label>
          <button
            className="primary"
            disabled={!!busy || !rows.length || invalid >= 0 || !!problem || !!modelProblem}
            onClick={run}
          >
            <Play fill="currentColor" />
            {busy || 'Run dataset'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
