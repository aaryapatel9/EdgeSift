import { useEffect, useState } from 'react'
import { GitCompare, Search } from 'lucide-react'
import { api, type Revision } from './api'

type Props = {
  revisions: Revision[]
  onLoad: (item: Revision) => void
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

export default function Library({ revisions, onLoad, busy, selected }: Props) {
  const [query, setQuery] = useState('')
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const [compare, setCompare] = useState('')
  const names = [...new Set(revisions.map((item) => item.name))]
  return (
    <main className="archive page" aria-label="Library">
      <div className="page-body">
        <div className="page-head">
          <h2>Prompt library</h2>
        </div>
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder="Search prompts"
            aria-label="Search prompts"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {query && !names.some(matches) && <p>No matches found.</p>}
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
      </div>
    </main>
  )
}
