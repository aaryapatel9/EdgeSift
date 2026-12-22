import { useEffect, useRef, useState } from 'react'
import { GitCompare, RotateCcw, Search, X } from 'lucide-react'
import { api, type Revision, type Run } from './api'

type Props = {
  revisions: Revision[]
  runs: Run[]
  onLoad: (item: Revision | Run) => void
  tab: 'Library' | 'History'
  close: () => void
  busy: boolean
  selected?: number
}

function stamp(date: string) {
  return new Date(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function Comparison({ items }: { items: Revision[] }) {
  const [left, setLeft] = useState(items[1].id)
  const [right, setRight] = useState(items[0].id)
  const [diff, setDiff] = useState<string[]>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let current = true
    setDiff(undefined)
    setError(false)
    api<string[]>('prompts/' + left + '/diff?other=' + right)
      .then((lines) => {
        if (current) setDiff(lines)
      })
      .catch(() => {
        if (current) setError(true)
      })
    return () => {
      current = false
    }
  }, [left, right])
  return (
    <div className="comparison">
      <div className="pair">
        {(['From', 'To'] as const).map((label, i) => (
          <label key={label}>
            {label}
            <select
              value={i ? right : left}
              onChange={(e) => (i ? setRight : setLeft)(Number(e.target.value))}
            >
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  v{item.version}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <pre>
        {error
          ? 'Unable to load changes.'
          : !diff
            ? 'Loading…'
            : !diff.length
              ? 'No changes'
              : diff.map((line, i) => (
                  <span
                    key={i}
                    className={line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : ''}
                  >
                    {line + '\n'}
                  </span>
                ))}
      </pre>
    </div>
  )
}

export default function Library({ revisions, runs, onLoad, tab, close, busy, selected }: Props) {
  const history = tab === 'History'
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    modal.current?.showModal()
  }, [])
  const [query, setQuery] = useState('')
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const filtered = runs.filter((r) =>
    matches([r.id, r.provider, r.model, r.status, r.inputs?.user_prompt].join(' ')),
  )
  const [compare, setCompare] = useState('')
  const names = [...new Set(revisions.map((item) => item.name))]
  return (
    <dialog
      ref={modal}
      onCancel={close}
      aria-label={tab}
      onClick={(e) => {
        if (e.target === modal.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2>{history ? 'Run history' : 'Prompt library'}</h2>
          <button onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder={history ? 'Search recent runs' : 'Search prompts'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {query && !(history ? filtered.length : names.some(matches)) && <p>No matches found.</p>}
        {history ? (
          <>
            <small>Last 50 calls · local</small>
            {runs.length === 0 && <p>Run a prompt to see its metrics here.</p>}
            {filtered.map((item) => (
              <div className="run" key={item.id}>
                <strong>
                  {item.model} · #{item.id}
                </strong>
                <small>
                  {stamp(item.created_at)} ·{' '}
                  {item.status === 'ok' ? item.latency_ms + ' ms' : 'Failed'}
                </small>
                <small>
                  {item.input_tokens ?? '—'} in · {item.output_tokens ?? '—'} out
                </small>
                {item.inputs ? (
                  <button disabled={busy} onClick={() => onLoad(item)}>
                    <RotateCcw size={13} />
                    Load run #{item.id}
                  </button>
                ) : (
                  <small>Metrics only</small>
                )}
              </div>
            ))}
          </>
        ) : (
          <>
            {!names.length && <p>Save a version to start your prompt library.</p>}
            {names.filter(matches).map((name) => {
              const items = revisions.filter((item) => item.name === name)
              return (
                <div className="group" key={name}>
                  <strong>{name}</strong>
                  {items.map((item) => (
                    <button
                      key={item.id}
                      disabled={busy}
                      aria-pressed={selected === item.id}
                      onClick={() => onLoad(item)}
                    >
                      <b>v{item.version}</b>
                      {stamp(item.created_at)}
                    </button>
                  ))}
                  {items.length > 1 && (
                    <button
                      className="compare"
                      aria-expanded={compare === name}
                      onClick={() => setCompare(compare === name ? '' : name)}
                    >
                      <GitCompare size={14} />
                      Compare versions
                    </button>
                  )}
                  {compare === name && items.length > 1 && (
                    <Comparison items={items} key={items[0].id} />
                  )}
                </div>
              )
            })}
          </>
        )}
      </div>
    </dialog>
  )
}
