import { useEffect, useState } from 'react'
import { ArrowRight, FlaskConical, WandSparkles } from 'lucide-react'
import { api, render, type Config, type Template, type Values } from './api'
import type { Row, Verdict } from './Datasets'
import './optimizer.css'

type Pair = {
  original: Verdict
  draft: Verdict
  change: 'fixed' | 'regressed' | 'unchanged' | 'error'
}
type Suggestion = { instructions: string; rationale: string }
type Props = {
  config: Config
  template: Template
  values: Values
  rows: Row[]
  results: Verdict[]
  busy: string
  setBusy: (value: string) => void
  issue: string
  refresh: () => Promise<void>
  apply: (text: string) => void
  editCases: () => void
}
function slots(text: string) {
  return Array.from(text.matchAll(/{{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*}}/g), (m) => m[1])
    .sort()
    .join(',')
}

function Scores({ pairs, rows }: { pairs: Pair[]; rows: Row[] }) {
  const scored = pairs.filter((p) => p.change !== 'error')
  const score = (key: 'original' | 'draft') => scored.filter((p) => p[key].status === 'pass').length
  return (
    <div className="scores">
      <div className="score-head" role="status">
        <strong>
          {scored.length ? (
            <>
              Original {score('original')}/{scored.length} <ArrowRight /> Draft {score('draft')}/
              {scored.length} passed
            </>
          ) : (
            'No comparable results'
          )}
        </strong>
        {(['fixed', 'regressed', 'error'] as const).map((k) => (
          <span key={k} data-change={k}>
            {pairs.filter((p) => p.change === k).length} {k === 'error' ? 'errors' : k}
          </span>
        ))}
      </div>
      {scored.length < pairs.length && (
        <p>Pairs with provider errors are excluded from both scores.</p>
      )}
      {pairs.map((pair, i) => (
        <details key={i}>
          <summary>
            {rows[i]?.name}{' '}
            <span data-change={pair.change}>
              {pair.change === 'unchanged'
                ? pair.original.status === 'pass'
                  ? 'both passed'
                  : 'both failed'
                : pair.change}
            </span>
          </summary>
          <pre>{rows[i]?.text}</pre>
          <div className="revision-grid">
            {(['original', 'draft'] as const).map((key) => (
              <div key={key}>
                <strong>
                  {key === 'original' ? 'Original' : 'Draft'} · {pair[key].status}
                </strong>
                <pre>{pair[key].error ?? pair[key].result?.content}</pre>
              </div>
            ))}
          </div>
        </details>
      ))}
    </div>
  )
}

export default function Optimizer({
  config,
  template,
  values,
  rows,
  results,
  busy,
  setBusy,
  issue,
  refresh,
  apply,
  editCases,
}: Props) {
  const original = template.system_prompt
  const [draft, setDraft] = useState(original)
  const [method, setMethod] = useState('local')
  const [goal, setGoal] = useState('clarity')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [pairs, setPairs] = useState<Pair[]>()
  const live = template.provider === 'gemini'
  const system = render(original, values)
  const failed = rows.flatMap((r, i) => (results[i]?.status === 'fail' ? [r.check] : []))
  const mismatch = slots(original) !== slots(draft)
  const valid = !!draft.trim() && draft.trim() !== original.trim() && !mismatch
  useEffect(() => {
    setPairs(undefined)
    setError('')
  }, [rows, template, system])
  useEffect(() => {
    setDraft(original)
    setNote('')
  }, [original])
  async function request(action: 'suggest' | 'compare') {
    const suggesting = action === 'suggest'
    if (
      suggesting &&
      draft !== original &&
      !window.confirm('Replace the current draft with another suggestion?')
    )
      return
    setBusy(suggesting ? 'Drafting…' : 'Comparing…')
    setError('')
    try {
      if (suggesting) {
        const suggestion = await api<Suggestion>('optimize/suggest', {
          system_prompt: original,
          method,
          goal,
          failed_checks: failed,
        })
        setDraft(suggestion.instructions)
        setNote(suggestion.rationale)
        setPairs(undefined)
      } else {
        setPairs(undefined)
        setPairs(
          await api<Pair[]>('optimize/compare', {
            settings: { ...template, variables: values },
            instructions: draft,
            cases: rows,
          }),
        )
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
      if (!suggesting || method === 'gemini') void refresh()
    }
  }
  return (
    <div className="optimizer ds-body">
      <div className="ds-seed">
        <div className="strategy">
          <label>
            Goal
            <select value={goal} disabled={!!busy} onChange={(e) => setGoal(e.target.value)}>
              <option value="clarity">Clearer answers</option>
              <option value="concise">Shorter answers</option>
              <option value="json">Strict JSON</option>
            </select>
          </label>
          <label>
            Draft with
            <select value={method} disabled={!!busy} onChange={(e) => setMethod(e.target.value)}>
              <option value="local">Local rules</option>
              <option value="gemini" disabled={!config.gemini_configured || !config.gemini}>
                Gemini
              </option>
            </select>
          </label>
          <button className="ds-generate" disabled={!!busy} onClick={() => request('suggest')}>
            <WandSparkles />
            {busy === 'Drafting…' ? busy : 'Suggest rewrite'}
          </button>
        </div>
        <p>
          {method === 'gemini'
            ? 'One request sends the system template, goal and counts from ' +
              failed.length +
              ' failed checks to Google using ' +
              config.gemini +
              '. Charges may apply.'
            : 'Offline rules append an instruction for the selected goal. You can also edit the draft directly.'}
        </p>
      </div>
      <div className="revision-grid">
        <label>
          Original instructions
          <textarea readOnly value={original} placeholder="No system instructions" />
        </label>
        <label>
          Draft instructions
          <textarea
            value={draft}
            maxLength={8000}
            disabled={!!busy}
            onChange={(e) => {
              setDraft(e.target.value)
              setPairs(undefined)
              setNote('')
              setError('')
            }}
          />
        </label>
      </div>
      {mismatch && (
        <p role="alert">Keep all system variables with their original occurrence counts.</p>
      )}
      {note && <p className="rationale">{note}</p>}
      <div className="ds-seed experiment">
        <div className="ds-tools">
          <strong>Dataset test · {rows.length} cases</strong>
          <button disabled={!!busy} onClick={editCases}>
            {rows.length ? 'Edit cases' : 'Add cases'}
          </button>
          <button
            disabled={!!busy || !valid || !rows.length || !!issue}
            className="ds-generate"
            onClick={() => request('compare')}
          >
            <FlaskConical />
            {busy === 'Comparing…' ? busy : 'Test both'}
          </button>
        </div>
        <p>
          {!rows.length
            ? 'Add a dataset to test the original and draft against identical inputs.'
            : issue ||
              (live
                ? 'Testing sends both versions with each case to Google for ' +
                  rows.length * 2 +
                  ' evaluations using ' +
                  template.model +
                  '. Charges may apply.'
                : 'Mock echoes each user message and ignores system instructions. Use Gemini in the playground to measure changes.')}
        </p>
        {pairs && <Scores pairs={pairs} rows={rows} />}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="apply-row">
        <small>Applying updates the editor. Save a version to keep it.</small>
        <button className="primary" disabled={!valid || !!busy} onClick={() => apply(draft)}>
          Apply draft
          <ArrowRight />
        </button>
      </div>
    </div>
  )
}
