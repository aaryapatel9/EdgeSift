import { useEffect, useRef, useState } from 'react'
import Optimizer from './Optimizer'
import {
  WandSparkles,
  Shrink,
  Download,
  Play,
  Plus,
  TableProperties,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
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
export type Row = { name: string; text: string; check: keyof typeof checks; expected: string }
export type Verdict = {
  status: 'pass' | 'fail' | 'error'
  error: string | null
  result: (Output & Metrics) | null
}
type Props = {
  optimizing: boolean
  switchMode: () => void
  apply: (instructions: string) => void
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

type Report = {
  reason: 'not_reproduced' | 'budget' | 'finished' | 'error'
  text: string | null
  result: Output | null
  error: string | null
  trials: { size: number; status: Verdict['status'] }[]
}

function Reducer({
  row,
  settings,
  start,
  finish,
  add,
}: {
  row: Row
  settings: Template & { variables: Values }
  start: () => void
  finish: () => void
  add?: (text: string) => void
}) {
  const live = settings.provider === 'gemini'
  const [budget, setBudget] = useState(live ? 4 : 24)
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const [copied, setCopied] = useState(false)
  const size = Array.from(row.text).length
  const reduced = report?.text && report.text !== row.text ? report.text : null
  async function reduce() {
    if (working) return
    start()
    setWorking(true)
    setError('')
    setReport(undefined)
    setCopied(false)
    try {
      setReport(await api<Report>('datasets/reduce', { settings, case: row, budget }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setWorking(false)
      finish()
    }
  }
  return (
    <details className="reducer">
      <summary>
        <Shrink /> Reduce failure
      </summary>
      <p>
        Recheck the original, then remove chunks while the same check fails. Only call metrics are
        saved.
      </p>
      <div className="limits">
        <label>
          Evaluation limit{' '}
          <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
            {(live ? [2, 4, 8] : [4, 8, 16, 24, 32]).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={reduce} disabled={working}>
          {working ? 'Reducing…' : live ? 'Start Gemini reduction' : 'Start reduction'}
        </button>
      </div>
      {live && (
        <p>
          Up to {budget} evaluations send variants and system instructions to Google. Charges may
          apply. Temporary outages may trigger a retry.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {report && (
        <div className="reduction-result" role="status">
          <strong>
            {reduced
              ? size + ' → ' + Array.from(reduced).length + ' characters'
              : report.reason === 'not_reproduced'
                ? 'Original passed on recheck'
                : report.reason === 'error'
                  ? 'Reduction interrupted'
                  : 'No shorter failure found'}
          </strong>
          <p>
            {report.trials.length} evaluations ·{' '}
            {report.reason === 'budget'
              ? 'Limit reached'
              : report.reason === 'error'
                ? 'Provider error'
                : report.reason === 'not_reproduced'
                  ? 'Failure did not repeat'
                  : 'Search finished'}
          </p>
          {report.error && <p role="alert">{report.error}</p>}
          {reduced && (
            <>
              <pre>{reduced}</pre>
              <details>
                <summary>Response to reduced input</summary>
                <pre>{report.result?.content}</pre>
              </details>
              <div className="limits">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(reduced)
                      setCopied(true)
                    } catch {
                      setError('Select the reduced input to copy it.')
                    }
                  }}
                >
                  {copied ? 'Copied' : 'Copy input'}
                </button>
                {add && (
                  <button type="button" onClick={() => add(reduced)}>
                    <Plus />
                    Add as new case
                  </button>
                )}
              </div>
            </>
          )}
          <details>
            <summary>Evaluation log</summary>
            <ol>
              {report.trials.map((t, i) => (
                <li key={i}>
                  {i === 0 ? 'Original · ' : ''}
                  {t.size} characters ·{' '}
                  {t.status === 'fail'
                    ? 'Check failed, kept'
                    : t.status === 'pass'
                      ? 'Check passed'
                      : 'Provider error'}
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}
    </details>
  )
}

export default function Datasets({
  optimizing,
  switchMode,
  apply,
  open,
  config,
  template,
  values,
  close,
  refresh,
}: Props) {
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
    if (open && optimizing) dialog.current?.querySelector('.optimizer')?.scrollTo(0, 0)
  }, [open, optimizing])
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
          {optimizing ? (
            <>
              <WandSparkles />
              Optimize
            </>
          ) : (
            <>
              <TableProperties />
              Datasets
            </>
          )}
        </h2>
        <button disabled={!!busy} onClick={switchMode}>
          {optimizing ? 'Datasets' : 'Optimize'}
        </button>
        {!optimizing && (
          <>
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
          </>
        )}
        <button
          disabled={!!busy}
          aria-label={optimizing ? 'Close optimizer' : 'Close datasets'}
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
      </div>
      <div className="opt-wrap" hidden={!optimizing}>
        <Optimizer
          config={config}
          template={template}
          values={values}
          rows={rows}
          results={results}
          busy={busy}
          setBusy={setBusy}
          issue={
            problem ||
            modelProblem ||
            (invalid >= 0 ? 'Complete case ' + (invalid + 1) + ' before testing.' : '')
          }
          refresh={refresh}
          editCases={switchMode}
          apply={(text) => {
            apply(text)
            dialog.current?.close()
          }}
        />
      </div>
      <div className="ds-body" hidden={optimizing}>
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
              {verdict?.status === 'fail' && (
                <Reducer
                  row={row}
                  settings={settings}
                  start={() => {
                    setBusy('Reducing…')
                    setError('')
                  }}
                  finish={() => {
                    setBusy('')
                    void refresh()
                  }}
                  add={
                    rows.length >= 12
                      ? undefined
                      : (text) =>
                          replace([
                            ...rows,
                            {
                              ...row,
                              text,
                              name: 'Reduced · ' + Array.from(row.name).slice(0, 70).join(''),
                            },
                          ])
                  }
                />
              )}
            </fieldset>
          )
        })}
        {filter && passed === rows.length && <p>All cases passed.</p>}
      </div>
      <div className="ds-foot" hidden={optimizing}>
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
