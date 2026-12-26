import { useState, useEffect, type CSSProperties } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  Activity,
  Layers3,
  Timer,
  Coins,
  RefreshCw,
  GitCompareArrows,
  TableProperties,
  SquareTerminal,
  CalendarDays,
  CircleAlert,
  FileText,
  ChartNoAxesCombined,
} from 'lucide-react'
import { api, type Revision } from './api'
import { starters, type Tool } from './Navigation'
import { type Report, type Day, count, tokens, ms, usd, success, dateLabel } from './Analytics'
import './dashboard.css'

type Props = {
  open: (tool: Tool) => void
  load: (item?: Revision, i?: number) => void
  versions: Revision[]
  disabled: boolean
  version: number
}
const metrics = [
  {
    title: 'Requests',
    icon: Activity,
    color: 'var(--accent)',
    read: (d: Day) => d.calls,
    format: count,
  },
  { title: 'Tokens', icon: Layers3, color: 'var(--purple)', read: tokens, format: count },
  {
    title: 'Median latency',
    icon: Timer,
    color: 'var(--sky)',
    read: (d: Day) => d.median_ms,
    format: ms,
  },
  {
    title: 'Estimated cost',
    icon: Coins,
    color: 'var(--orange)',
    read: (d: Day) => d.cost_usd,
    format: usd,
  },
]
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
const tone = (color: string) => ({ '--hue': color }) as CSSProperties

function Trend({ daily, index }: { daily: Day[]; index: number }) {
  const [cursor, setCursor] = useState<number>()
  const metric = metrics[index]
  const values = daily.map(metric.read)
  const peak = Math.max(...values.map((v) => v ?? 0))
  const unit = 10 ** Math.floor(Math.log10((peak || 1) / 4))
  const step = Math.max(index < 2 ? 1 : 0, Math.ceil(peak / (4 * unit)) * unit) || 1
  const max = 4 * step
  const active = cursor ?? values.findIndex((v) => v === peak)
  const xs = values.map((_, i) => (i * 100) / (daily.length - 1))
  const ys = values.map((v) => 100 - (100 * (v ?? 0)) / max)
  // End the fill at each gap instead of drawing across missing measurements.
  const ticks = Array.from({ length: 7 }, (_, i) => Math.round((i * (daily.length - 1)) / 6))
  let line = '',
    area = '',
    start = 0
  values.forEach((value, i) => {
    if (value === null) return
    if (i === 0 || values[i - 1] === null) start = i
    const mid = (xs[i] + xs[i - 1]) / 2
    const segment =
      i === start ? `M${xs[i]} ${ys[i]}` : `C${mid} ${ys[i - 1]} ${mid} ${ys[i]} ${xs[i]} ${ys[i]}`
    line += segment
    area += segment
    if (values[i + 1] == null) area += `L${xs[i]} 100 H${xs[start]}Z`
  })
  function label(i: number) {
    const v = values[i]
    return dateLabel(daily[i].date) + ' · ' + (v === null ? 'No data' : metric.format(v))
  }
  return (
    <section className="db-box trend" style={tone(metric.color)}>
      <div className="db-line">
        <h2>{metric.title} by day</h2>
        <span className="reading-day">{active >= 0 ? label(active) : 'No data'}</span>
      </div>
      <div className="plot" onMouseLeave={() => setCursor(undefined)}>
        {[4, 3, 2, 1, 0].map((n) => (
          <div key={n} className="grid-rule" style={{ top: (4 - n) * 25 + '%' }}>
            <span>
              {index === 3 ? '$' : ''}
              {step < 1 ? Number((step * n).toPrecision(3)) : compact.format(n * step)}
            </span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="trend-fill" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".34" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <path d={area} fill="url(#trend-fill)" />
          <path
            d={line}
            fill="none"
            stroke="currentColor"
            vectorEffect="non-scaling-stroke"
            strokeWidth="2.5"
          />
        </svg>
        {daily.map((d, i) => (
          <button
            key={d.date}
            aria-label={label(i)}
            aria-pressed={active === i}
            onFocus={() => setCursor(i)}
            onMouseEnter={() => setCursor(i)}
            onClick={() => setCursor(i)}
            style={{ left: xs[i] + '%', width: 100 / (daily.length - 1) + '%' }}
          >
            {values[i] !== null && <i style={{ top: ys[i] + '%' }} />}
            {ticks.includes(i) && (
              <span className={ticks.indexOf(i) % 2 ? 'minor-tick' : ''}>{dateLabel(d.date)}</span>
            )}
          </button>
        ))}
      </div>
    </section>
  )
}

function Reliability({ summary: s }: { summary: Report['summary'] }) {
  const portion = (s.calls - s.errors) / s.calls
  return (
    <section className="db-box reliability">
      <h2>Request success</h2>
      <div className="gauge">
        <svg viewBox="0 0 220 132" aria-hidden="true">
          {Array.from({ length: 80 }, (_, i) => (
            <line
              key={i}
              transform={'rotate(' + (-108 + (216 * i) / 79) + ' 110 105)'}
              x1="110"
              x2="110"
              y1="5"
              y2={i % 5 === 0 ? 25 : 21}
              strokeWidth="3"
              strokeLinecap="round"
              stroke={i < Math.round(portion * 80) ? 'var(--accent)' : 'var(--orange)'}
            />
          ))}
        </svg>
        <strong>{success(s)}</strong>
        <small>Success rate</small>
      </div>
      <div className="db-line outcomes">
        <span>
          Successful <b>{count(s.calls - s.errors)}</b>
        </span>
        <span>
          Failed <b>{count(s.errors)}</b>
        </span>
      </div>
    </section>
  )
}

function Summary({ data, open }: { data: Report; open: Props['open'] }) {
  const [index, setIndex] = useState(0)
  const s = data.summary
  const totals = [
    count(s.calls),
    tokens(s) === null ? '—' : count(tokens(s)!),
    ms(s.median_ms),
    usd(s.cost_usd),
  ]
  const notes = [
    count(s.calls - s.errors) + ' successful',
    count(s.input_tokens) + ' in · ' + count(s.output_tokens) + ' out',
    'P95 · ' + ms(s.p95_ms),
    s.unpriced ? s.unpriced + ' unpriced' : 'USD · standard rates',
  ]
  return (
    <>
      <div className="db-cards">
        {metrics.map(({ title, icon: Icon, color, read }, i) => {
          const values = data.daily.map(read)
          const peak = Math.max(...values.map((v) => v ?? 0)) || 1
          return (
            <button
              className="db-box"
              key={title}
              style={tone(color)}
              aria-pressed={index === i}
              onClick={() => setIndex(i)}
            >
              <span>
                <Icon />
                {title}
              </span>
              <strong>{totals[i]}</strong>
              <small>{i === 1 && tokens(s) === null ? 'No counts reported' : notes[i]}</small>
              <div aria-hidden="true">
                {values.map((v, j) => (
                  <i
                    key={j}
                    style={{
                      height: (v ? Math.max((v / peak) * 100, 8) : 4) + '%',
                      opacity: v ? 0.85 : 0.22,
                    }}
                  />
                ))}
              </div>
            </button>
          )
        })}
      </div>
      <div className="db-columns">
        <Trend daily={data.daily} index={index} key={data.daily.length} />
        <Reliability summary={s} />
        <section className="db-box model-list">
          <div className="db-line">
            <h2>Model performance</h2>
            <button onClick={() => open('Analytics')}>
              Full analytics <ArrowUpRight />
            </button>
          </div>
          <div className="db-table">
            <table className="metrics-table">
              <thead>
                <tr>
                  {['Model', 'Requests', 'Success', 'Median', 'Est. cost'].map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.models.slice(0, 5).map((m) => (
                  <tr key={m.provider + m.model}>
                    <th scope="row">
                      <span className={m.provider}>{m.model}</span>
                    </th>
                    <td data-label="Requests">{count(m.calls)}</td>
                    <td data-label="Success">{success(m)}</td>
                    <td data-label="Median">{ms(m.median_ms)}</td>
                    <td data-label="Est. cost">{usd(m.cost_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="db-box incidents">
          <div className="db-line">
            <h2>Recent failures</h2>
            <button onClick={() => open('History')}>
              History <ArrowUpRight />
            </button>
          </div>
          {data.recent_failures?.length ? (
            data.recent_failures.map((r) => (
              <div className="db-entry" key={r.id}>
                <CircleAlert />
                <span>
                  {r.model}
                  <small>
                    #{r.id} · {ms(r.latency_ms)}
                  </small>
                </span>
                <small>
                  {dateLabel(r.created_at.slice(0, 10))} · {r.created_at.slice(11, 16)}
                </small>
              </div>
            ))
          ) : (
            <p>
              {s.errors
                ? 'Individual failures are no longer in history.'
                : 'No failed requests in this period.'}
            </p>
          )}
        </section>
      </div>
    </>
  )
}

export default function Dashboard({ open, load, versions, disabled, version }: Props) {
  const [days, setDays] = useState(7)
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState<Report>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    setError('')
    setData(undefined)
    api<Report>('analytics?days=' + days)
      .then((report) => {
        if (current) setData(report)
      })
      .catch((e) => {
        if (current) setError(e.message)
      })
    return () => {
      current = false
    }
  }, [days, refresh, version])
  const recent: Revision[] = []
  for (const item of versions) {
    if (!recent.some((r) => r.name === item.name)) recent.push(item)
    if (recent.length === 3) break
  }
  return (
    <main className="dashboard">
      <div className="db-line db-heading">
        <h1>Dashboard</h1>
        <div className="db-line db-controls">
          <small>UTC</small>
          <label>
            <CalendarDays />
            <select
              aria-label="Dashboard date range"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {[7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </select>
          </label>
          <button
            aria-label="Refresh dashboard"
            title="Refresh dashboard"
            onClick={() => setRefresh((r) => r + 1)}
          >
            <RefreshCw />
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert">{error} Check that the backend is running, then refresh.</p>
      ) : !data ? (
        <p role="status">Loading dashboard…</p>
      ) : data.summary.calls ? (
        <Summary data={data} open={open} />
      ) : (
        <section className="db-box welcome">
          <ChartNoAxesCombined />
          <h2>No requests in the last {days} days</h2>
          <p>
            Open a sample prompt and run it with Mock to see your first results. No API key needed.
          </p>
          <div>
            {starters.map(({ icon: Icon, name }, i) => (
              <button key={name} disabled={disabled} onClick={() => load(undefined, i)}>
                <Icon />
                {name}
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="db-columns">
        <section className="db-box recent">
          <div className="db-line">
            <h2>Recent prompts</h2>
            <button onClick={() => open('Library')}>
              Library <ArrowUpRight />
            </button>
          </div>
          {recent.length ? (
            recent.map((v) => (
              <button key={v.id} className="db-entry" disabled={disabled} onClick={() => load(v)}>
                <FileText />
                <span>{v.name}</span>
                <small>
                  v{v.version} · {dateLabel(v.created_at.slice(0, 10))}
                </small>
                <ChevronRight />
              </button>
            ))
          ) : (
            <p>Save a prompt version in the Playground to pick up where you left off.</p>
          )}
        </section>
        <section className="db-box shortcuts">
          <h2>Quick actions</h2>
          <button className="db-entry" onClick={() => open('Playground')}>
            <SquareTerminal />
            Open playground
            <ChevronRight />
          </button>
          <button className="db-entry" onClick={() => open('Compare')}>
            <GitCompareArrows />
            Compare models
            <ChevronRight />
          </button>
          <button className="db-entry" onClick={() => open('Datasets')}>
            <TableProperties />
            Run a dataset
            <ChevronRight />
          </button>
        </section>
      </div>
      {!data?.summary.calls && (
        <button onClick={() => open('Analytics')}>
          Full analytics <ArrowUpRight />
        </button>
      )}
    </main>
  )
}
