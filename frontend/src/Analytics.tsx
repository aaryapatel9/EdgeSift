import { useEffect, useState, useRef } from 'react'
import { ChartColumn, RefreshCw } from 'lucide-react'
import { api } from './api'
import './analytics.css'

type Stats = {
  calls: number
  errors: number
  input_tokens: number
  output_tokens: number
  thinking: number
  cached: number
  legacy: number
  measured: number
  unpriced: number
  cost_usd: number | null
  median_ms: number | null
  p95_ms: number | null
}
type Day = Stats & { date: string }
type Report = {
  recent_failures: { id: number; model: string; latency_ms: number; created_at: string }[]
  summary: Stats
  daily: Day[]
  models: (Stats & { model: string; provider: string })[]
  rates: Record<string, { input: string; output: string; cached: string | null }>
}
const count = (v: number) => v.toLocaleString('en-US')
const tokens = (s: Stats) =>
  s.measured || s.input_tokens || s.output_tokens || s.thinking
    ? s.input_tokens + s.output_tokens + s.thinking
    : null
const usd = (v: number | null) =>
  v === null
    ? '—'
    : v > 0 && v < 0.000001
      ? '< $0.000001'
      : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 })
const ms = (v: number | null) =>
  v === null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ms'
const success = (s: Stats) => (s.calls ? ((1 - s.errors / s.calls) * 100).toFixed(1) + '%' : '—')
const dateLabel = (date: string) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  })
const series = {
  Calls: (s: Stats) => s.calls,
  Tokens: tokens,
  Cost: (s: Stats) => s.cost_usd,
  'P95 latency': (s: Stats) => s.p95_ms,
}
type Metric = keyof typeof series
function Daily({ days }: { days: Day[] }) {
  const [metric, setMetric] = useState<Metric>('Calls')
  const [selected, setSelected] = useState<number>()
  const chart = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState([0, days.length - 1])
  useEffect(() => {
    const container = chart.current
    if (!container) return
    const update = () => {
      const width = container.scrollWidth / days.length
      if (!width) return
      const clamp = (i: number) => Math.max(0, Math.min(days.length - 1, i))
      setRange([
        clamp(Math.round(container.scrollLeft / width)),
        clamp(Math.round((container.scrollLeft + container.clientWidth) / width) - 1),
      ])
    }
    container.scrollLeft = container.scrollWidth
    const observer = new ResizeObserver(update)
    observer.observe(container)
    container.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      container.removeEventListener('scroll', update)
    }
  }, [days])
  const values = days.map(series[metric])
  const peak = Math.max(0, ...values.map((v) => v ?? 0))
  const index = selected ?? days.map((d) => d.calls > 0).lastIndexOf(true)
  const active = index < 0 ? days.length - 1 : index
  function label(i: number) {
    const v = values[i]
    return (
      dateLabel(days[i].date) +
      ' · ' +
      (v == null
        ? 'No data'
        : metric === 'Cost'
          ? usd(v)
          : metric === 'P95 latency'
            ? ms(v)
            : count(v) + ' ' + (v === 1 ? metric.slice(0, -1) : metric).toLowerCase())
    )
  }
  return (
    <div className="daily">
      <div className="stats-line">
        <strong>Daily activity</strong>
        <select
          aria-label="Daily metric"
          value={metric}
          onChange={(e) => setMetric(e.target.value as Metric)}
        >
          {Object.keys(series).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div ref={chart} className={days.length > 30 ? 'bars long-range' : 'bars'}>
        {days.map((day, i) => (
          <button
            key={day.date}
            title={label(i)}
            aria-label={label(i)}
            aria-pressed={i === active}
            onMouseEnter={() => setSelected(i)}
            onFocus={() => setSelected(i)}
            onClick={() => setSelected(i)}
          >
            <i
              style={{
                height:
                  peak && values[i] ? Math.max(1, ((values[i] ?? 0) * 100) / peak) + '%' : '0',
              }}
            />
          </button>
        ))}
      </div>
      <div className="axis">
        <span>{days[range[0]].date}</span>
        <strong aria-live="polite">{label(active)}</strong>
        <span>{days[range[1]].date}</span>
      </div>
    </div>
  )
}
function Overview({ data }: { data: Report }) {
  const s = data.summary
  const total = tokens(s)
  return (
    <>
      <div className="overview">
        <div>
          Calls<strong>{count(s.calls)}</strong>
          <small>
            {success(s)} successful · {s.errors} errors
          </small>
        </div>
        <div>
          Reported tokens<strong>{total === null ? '—' : count(total)}</strong>
          <small>
            {total === null
              ? 'No token counts'
              : count(s.input_tokens) +
                ' in · ' +
                count(s.output_tokens) +
                ' out' +
                (s.thinking || s.measured > s.legacy
                  ? ' · ' + count(s.thinking) + ' thinking'
                  : '')}
          </small>
        </div>
        <div>
          Estimated cost<strong>{usd(s.cost_usd)}</strong>
          <small>
            {s.unpriced ? s.unpriced + ' successful calls unpriced' : 'Standard text rates · USD'}
          </small>
        </div>
        <div>
          Median latency<strong>{ms(s.median_ms)}</strong>
          <small>P95 · {ms(s.p95_ms)}</small>
        </div>
      </div>
      <Daily days={data.daily} />
      <h3>By model</h3>
      <div className="stats-scroll">
        <table className="metrics-table">
          <thead>
            <tr>
              {[
                'Model',
                'Calls',
                'Success',
                'Input',
                'Output',
                'Thinking',
                'Median',
                'P95',
                'Est. USD',
              ].map((col) => (
                <th key={col}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.models.map((m) => (
              <tr key={m.provider + '/' + m.model}>
                <th scope="row">
                  {m.model}
                  <small>
                    {m.provider} · {m.errors} errors
                  </small>
                </th>
                <td data-label="Calls">{m.calls}</td>
                <td data-label="Success">{success(m)}</td>
                <td data-label="Input">
                  {m.measured || m.input_tokens ? count(m.input_tokens) : '—'}
                </td>
                <td data-label="Output">
                  {m.measured || m.output_tokens ? count(m.output_tokens) : '—'}
                </td>
                <td data-label="Thinking">
                  {m.thinking || m.measured > m.legacy ? count(m.thinking) : '—'}
                </td>
                <td data-label="Median">{ms(m.median_ms)}</td>
                <td data-label="P95">{ms(m.p95_ms)}</td>
                <td data-label="Est. USD">
                  {usd(m.cost_usd)}
                  {m.unpriced > 0 && <small>{m.unpriced} unpriced</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Estimated at configured rates. Free tiers, discounts and failed requests are excluded. Mock
        is free. Missing prices are omitted.
      </p>
      {s.legacy > 0 && (
        <p>
          {s.legacy} older calls lack thinking and cache details. Estimates use recorded input and
          output only.
        </p>
      )}
      <details>
        <summary>How totals are calculated</summary>
        <p>
          Counts include all workflows. Each provider operation counts once, including any internal
          retry. Latency uses successful calls only. P95 is the 95th percentile. Summarized days use
          latencies rounded to three significant digits. Totals include available counts, with both
          input and output reported for {s.measured} of {s.calls} calls.
        </p>
        <p>
          Thinking is priced as output. Input includes cached tokens when reported (
          {count(s.cached)} recorded). Current rates apply to the entire selected window.
        </p>
        {Object.entries(data.rates).map(([model, r]) => (
          <p key={model}>
            {model} · USD {r.input} input · USD {r.output} output{' '}
            {r.cached !== null && ' · USD ' + r.cached + ' cached'} per million tokens.
          </p>
        ))}
      </details>
    </>
  )
}
export default function Analytics() {
  const [days, setDays] = useState(7)
  const [provider, setProvider] = useState('all')
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState<Report>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    setData(undefined)
    setError('')
    api<Report>('analytics?days=' + days + '&provider=' + provider)
      .then((r) => {
        if (current) setData(r)
      })
      .catch((e) => {
        if (current) setError(e.message)
      })
    return () => {
      current = false
    }
  }, [days, provider, refresh])
  return (
    <main className="analytics page" aria-labelledby="analytics-title">
      <div className="stats-line stats-head">
        <h2 id="analytics-title">
          <ChartColumn />
          Analytics
        </h2>
        <button
          aria-label="Refresh analytics"
          title="Refresh"
          onClick={() => setRefresh((n) => n + 1)}
        >
          <RefreshCw />
        </button>
      </div>
      <div className="stats-body">
        <div className="stats-line filters">
          <select
            aria-label="Provider filter"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          >
            <option value="all">All providers</option>
            <option value="gemini">Gemini</option>
            <option value="mock">Mock</option>
          </select>
          <select
            aria-label="Date range"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[7, 14, 30, 90, 365].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
          <small>UTC · Includes today</small>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading activity…</p>
        ) : !data.summary.calls ? (
          <p role="status">No calls in this period. Try a different filter or run a prompt.</p>
        ) : (
          <Overview key={days + provider} data={data} />
        )}
      </div>
    </main>
  )
}
export type { Day, Report }
export { count, tokens, ms, usd, success, dateLabel }
