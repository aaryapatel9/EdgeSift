import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowUpRight, Layers, Play, SquareTerminal, TextCursorInput } from 'lucide-react'
import './styles.css'

type Config = { gemini_configured: boolean; gemini: string | null; max_tokens: number }
type Result = {
  model: string; provider: string; content: string; latency_ms: number
  input_tokens: number | null; output_tokens: number | null; finish_reason: string | null
}

function Playground() {
  const [config, setConfig] = useState<Config>()
  const [provider, setProvider] = useState('mock')
  const [model, setModel] = useState('')
  const [system, setSystem] = useState('You are a concise code reviewer.')
  const [prompt, setPrompt] = useState('Explain why a passing test suite alone cannot prove that a bug is fixed.')
  const [limit, setLimit] = useState(256)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')
  const live = provider === 'gemini'

  useEffect(() => {
    fetch('/api/v1/models').then(async r => {
      if (!r.ok) throw new Error()
      const info: Config = await r.json()
      setConfig(info)
      setModel(info.gemini ?? '')
      setLimit(Math.min(256, info.max_tokens))
    }).catch(() => setError('Start the API on port 8000 and refresh this page.'))
  }, [])

  async function run() {
    if (busy || !config) return
    setBusy(true)
    setResult(undefined)
    setError('')
    try {
      const response = await fetch('/api/v1/playground/run', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({provider, model: live ? model.trim() : 'echo',
          system_prompt: system, user_prompt: prompt, max_tokens: limit}),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(typeof data.detail === 'string' ? data.detail : 'Check the model ID and inputs.')
      } else setResult(data)
    } catch {
      setError('Could not reach EdgeSift. Check that the API is running.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <header><nav><Layers color="#b19aff"/>EdgeSift <span>/</span> <small>Playground</small>
      <a href="http://127.0.0.1:8000/docs" target="_blank" rel="noreferrer">API docs <ArrowUpRight size={15}/></a>
    </nav></header>
    <main>
      <div className="intro"><h1>Prompt playground</h1>
        <small><i className={config ? 'on' : ''}/>{config ? 'Local API connected' : 'API offline'}</small>
      </div>
      <form onSubmit={e => {e.preventDefault(); void run()}}>
        <fieldset disabled={busy || !config}>
          <label>Provider<select value={provider} onChange={e => {
            setProvider(e.target.value); setResult(undefined); setError('')
          }}><option value="mock">Mock · offline</option><option value="gemini">Google Gemini</option></select></label>
          <label>Model<input disabled={!live} required value={live ? model : 'echo'}
            placeholder="Enter a Gemini model ID" onChange={e => setModel(e.target.value)} /></label>
          <label>Max output tokens<input type="number" min="1" max={config?.max_tokens} required
            disabled={!live} value={limit || ''} onChange={e => setLimit(Number(e.target.value))}/></label>
        </fieldset>
        <p>{!live ? 'Mock echoes your user prompt locally. It ignores system instructions and token limits.'
          : config?.gemini_configured ? 'Gemini sends both prompts to Google. Usage charges may apply.'
          : 'Set GEMINI_API_KEY in backend/.env and restart the API to enable live requests.'}</p>
        <div className="panels">
          <section>
            <h2><TextCursorInput size={17}/>Input</h2>
            <label>System instructions<textarea maxLength={8000} rows={3} value={system}
              onChange={e => setSystem(e.target.value)}/></label>
            <label>User prompt<textarea required maxLength={32000} rows={7} value={prompt}
              onChange={e => setPrompt(e.target.value)}/></label>
            <footer><small>{prompt.length} characters</small>
              <button disabled={!config || busy || !prompt.trim() || (live && (!config.gemini_configured || !model.trim()))}>
                <Play size={14} fill="currentColor"/>{busy ? 'Running…' : live ? 'Run on Gemini' : 'Run mock'}
              </button></footer>
          </section>
          <section aria-live="polite">
            <h2><SquareTerminal size={17}/>Last response</h2>
            {error ? <div className="error" role="alert">{error}</div> : result ?
              <article><small>{result.provider} / {result.model} · {result.finish_reason ?? 'complete'}</small>
                <pre>{result.content}</pre></article> :
              <div className="empty"><Activity size={34}/>{busy ? 'Waiting for response…' : 'Run a prompt to see the output'}</div>}
            <footer>{['Latency','Input tokens','Output tokens'].map((name, index) =>
              <div key={name}><small>{name}</small><strong>{result ?
                [result.latency_ms + ' ms', result.input_tokens, result.output_tokens][index] ?? '—' : '—'}</strong></div>)}</footer>
          </section>
        </div>
      </form>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<Playground />)
