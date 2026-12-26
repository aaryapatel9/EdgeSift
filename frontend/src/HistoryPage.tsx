import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, RotateCcw, Trash2, RefreshCw, Clock3, Search } from 'lucide-react'
import { api, type Run } from './api'
import './history.css'

const path = 'playground/history'
const size = 25

type Policy = {
  enabled: boolean
  history_days: number
  snapshot_days: number
  analytics_days: number
  calls: number
  snapshots: number
  summaries: number
}

function Retention() {
  const [info, setInfo] = useState<Policy>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<Policy>(path + '/retention')
      .then((r) => {
        if (active) setInfo(r)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  if (!info) return <p role="status">{error || 'Checking stored data…'}</p>
  return (
    <div className="policy">
      <strong>Automatic cleanup is {info.enabled ? 'on' : 'off'}</strong>
      <div>
        {info.snapshot_days
          ? info.snapshot_days + ' days of saved content'
          : 'Saving new snapshots is disabled'}{' '}
        · {info.history_days} days of runs · {info.analytics_days} days of summaries
      </div>
      <div>
        Eligible for removal now · {info.snapshots} snapshots, {info.calls} runs, {info.summaries}{' '}
        daily summaries
      </div>
      <small>
        Change SNAPSHOT_DAYS, HISTORY_DAYS, ANALYTICS_DAYS and AUTO_PRUNE in backend/.env and
        restart the API. Cleanup runs on startup and hourly when enabled. Times use UTC.
      </small>
    </div>
  )
}

export default function HistoryPage({
  version,
  busy,
  onLoad,
}: {
  version: number
  busy: boolean
  onLoad: (item: Run) => void
}) {
  const [pages, setPages] = useState<number[]>([])
  const [query, setQuery] = useState('')
  const [runs, setRuns] = useState<Run[]>([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [policy, setPolicy] = useState(false)
  const before = pages.at(-1)
  useEffect(() => {
    let current = true
    setLoading(true)
    setError('')
    api<Run[]>(path + '?limit=' + (size + 1) + (before ? '&before=' + before : ''))
      .then((data) => {
        if (current) setRuns(data)
      })
      .catch((e) => {
        if (current) {
          setRuns([])
          setError(e.message)
        }
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [version, revision, before])
  function reload() {
    setPages([])
    setQuery('')
    setRevision((v) => v + 1)
  }
  async function remove(item?: Run) {
    const message = item
      ? 'Permanently delete run #' +
        item.id +
        ' and its saved content? This also updates analytics.'
      : 'Permanently clear ALL runs, snapshots and analytics across every page? Saved prompt versions will be kept.'
    if (!window.confirm(message)) return
    setDeleting(true)
    setError('')
    try {
      const url = item
        ? '/' + item.id + '?created_at=' + encodeURIComponent(item.created_at)
        : '?confirm=clear-all'
      const res = await fetch('/api/v1/' + path + url, { method: 'DELETE' })
      if (!res.ok) throw new Error('Could not delete history. Refresh and try again.')
      if (!item) reload()
      else {
        if (runs.length === 1) setPages((p) => p.slice(0, -1))
        setRevision((v) => v + 1)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setDeleting(false)
    }
  }
  const locked = loading || deleting
  const visible = runs
    .slice(0, size)
    .filter((r) =>
      [r.id, r.provider, r.model, r.status, r.inputs?.user_prompt]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
  function move(stack: number[]) {
    setPages(stack)
    setQuery('')
    window.scrollTo(0, 0)
  }
  return (
    <main className="archive page history" aria-label="History">
      <div className="page-head">
        <h2>Run history</h2>
        <button onClick={() => setPolicy(!policy)} aria-expanded={policy}>
          <Clock3 />
          Retention
        </button>
        <button
          disabled={locked}
          onClick={reload}
          aria-label="Refresh history"
          title="Refresh history"
        >
          <RefreshCw />
        </button>
        <button className="danger" disabled={busy || locked} onClick={() => remove()}>
          <Trash2 />
          Clear history
        </button>
      </div>
      {policy && <Retention key={revision + '-' + version} />}
      <div className="history-tools">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search this page"
            placeholder="Search this page"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <small>
          Page {pages.length + 1} · {size} per page
        </small>
        <button disabled={locked || !pages.length} onClick={() => move(pages.slice(0, -1))}>
          <ArrowLeft />
          Newer
        </button>
        <button
          disabled={locked || runs.length <= size}
          onClick={() => move([...pages, runs[size - 1].id])}
        >
          Older
          <ArrowRight />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p role="status">Loading history…</p>
      ) : !visible.length && !error ? (
        <p>
          {query
            ? 'No matches on this page.'
            : before
              ? 'No older runs.'
              : 'Run a prompt to see its metrics here.'}
        </p>
      ) : null}
      {!loading &&
        visible.map((item) => (
          <div className="run" key={item.id}>
            <div>
              <strong>
                {item.model} · #{item.id}
              </strong>
              <small>{new Date(item.created_at).toLocaleString()}</small>
            </div>
            <div>
              <strong className={item.status === 'ok' ? 'success' : 'danger'}>
                {item.status === 'ok' ? item.latency_ms + ' ms' : 'Failed'}
              </strong>
              <small>
                {item.input_tokens ?? '—'} in · {item.output_tokens ?? '—'} out
              </small>
            </div>
            {item.inputs ? (
              <button
                disabled={busy || locked}
                onClick={() => onLoad(item)}
                aria-label={'Load run #' + item.id}
              >
                <RotateCcw />
                Load run
              </button>
            ) : (
              <small>Metrics only</small>
            )}
            <button
              className="danger"
              disabled={locked}
              title="Delete run"
              aria-label={'Delete run #' + item.id}
              onClick={() => remove(item)}
            >
              <Trash2 />
            </button>
          </div>
        ))}
    </main>
  )
}
