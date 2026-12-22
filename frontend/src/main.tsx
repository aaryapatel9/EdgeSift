import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowUpRight, Braces, Copy, Download, Layers, Play, Save, SquareTerminal, TextCursorInput } from 'lucide-react'
import { api, render, variables, type Config, type Metrics, type Output, type Revision, type Run, type Template, type Values } from './api'
import Library from './Library'
import './styles.css'
import './workspace.css'

const blank: Template = {provider:'mock', model:'echo', system_prompt:'', user_prompt:'', max_tokens:256}
const example = {...blank, system_prompt:'You are a concise code reviewer.',
  user_prompt:'Explain why a passing test suite alone cannot prove that a bug is fixed.'}

function Playground() {
  const [config, setConfig] = useState<Config>()
  const [template, setTemplate] = useState(example)
  const [name, setName] = useState('Code review')
  const [selected, setSelected] = useState<number>()
  const [values, setValues] = useState<Values>({})
  const [versions, setVersions] = useState<Revision[]>([])
  const [runs, setRuns] = useState<Run[]>([])
  const [keep, setKeep] = useState(false)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Output & Metrics>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [json, setJson] = useState(false)
  const live = template.provider === 'gemini'
  const keys = variables(template)
  const current = Object.fromEntries(keys.map(k => [k,Object.hasOwn(values,k) ? values[k] : '']))
  const missing = keys.filter(k => !current[k].trim())
  const valid = config && template.user_prompt.trim() && template.model.trim() &&
    template.max_tokens >= 1 && template.max_tokens <= config.max_tokens && Number.isInteger(template.max_tokens)
  const dirty = message === 'Unsaved changes'
  let pretty: string | undefined
  if (result) {
    try { pretty = JSON.stringify(JSON.parse(result.content),null,2) } catch { /* Plain text */ }
  }

  useEffect(() => {
    Promise.all([api<Config>('models'),api<Revision[]>('prompts'),api<Run[]>('playground/history')])
      .then(([info,library,history]) => {
        setConfig(info)
        setTemplate(t => ({...t,max_tokens:Math.min(t.max_tokens,info.max_tokens)}))
        setVersions(library)
        setRuns(history)
      }).catch(() => setError('Start or restart the backend on port 8000, then refresh.'))
  }, [])

  function edit(patch: Partial<Template>) {
    setTemplate({...template,...patch})
    setMessage('Unsaved changes')
    setError('')
  }

  function load(item?: Revision | Run) {
    if (dirty && !window.confirm('Replace your unsaved template changes?')) return
    setKeep(false)
    setPreview(false)
    setError('')
    setResult(undefined)
    setJson(false)
    setValues({})
    setSelected(undefined)
    setMessage('')
    if (!item) {
      setTemplate({...blank,max_tokens:Math.min(256,config?.max_tokens ?? 256)})
      setName('')
    } else if ('version' in item) {
      setTemplate(item.template)
      setName(item.name)
      setSelected(item.id)
      setMessage('Loaded v'+item.version)
    } else if (item.inputs) {
      const {variables:inputs,...rest} = item.inputs
      setValues(inputs)
      setTemplate(rest)
      setName('')
      if (item.output) setResult({...item,...item.output})
      setMessage('Loaded run #'+item.id)
    }
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const saved = await api<Revision>('prompts',{name:name.trim(),template})
      setVersions([saved,...versions])
      setName(saved.name)
      setSelected(saved.id)
      setMessage('Saved v'+saved.version)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  async function run() {
    if (!valid || busy || missing.length || (live && !config?.gemini_configured)) return
    setBusy(true)
    setResult(undefined)
    setError('')
    setJson(false)
    try {
      setResult(await api<Output & Metrics>('playground/run',{...template,variables:current,keep_history:keep}))
    } catch (e) { setError((e as Error).message) }
    finally {
      setKeep(false)
      try { setRuns(await api<Run[]>('playground/history')) }
      catch { setError(old => old || 'Unable to refresh run history.') }
      setBusy(false)
    }
  }

  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify({name,template},null,2)],{type:'application/json'}))
    link.download = 'edgesift-prompt.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href),1000)
  }

  return <>
    <header><nav><Layers color="#b19aff"/>EdgeSift <span>/</span> <small>Playground</small>
      <small className="status"><i className={config ? 'on' : ''}/>{config ? 'Local API connected' : 'API offline'}</small>
      <a href="http://127.0.0.1:8000/docs" target="_blank" rel="noreferrer">API docs <ArrowUpRight size={15}/></a>
    </nav></header>
    <div className="workspace">
      <Library revisions={versions} runs={runs} selected={selected} onLoad={load} onNew={() => load()} busy={busy || !config}/>
      <main>
        <div className="intro"><h1>Prompt playground</h1>
          <div className="actions">
            <button className="secondary" disabled={!valid} onClick={download}><Download size={15}/>Export</button>
            <button disabled={!valid || !name.trim() || busy} onClick={save}><Save size={15}/>Save version</button>
          </div>
        </div>
        <form onSubmit={e => {e.preventDefault(); void run()}}>
          <fieldset disabled={busy || !config}>
            <label>Prompt name<input value={name} maxLength={80} placeholder="Untitled" onChange={e => {
              setName(e.target.value);setMessage('Unsaved changes');setSelected(undefined)
            }}/></label>
            <label>Provider<select value={template.provider} onChange={e => {
              const provider = e.target.value as Template['provider']
              edit({provider,model:provider==='mock' ? 'echo' : config?.gemini ?? ''})
              setResult(undefined)
            }}><option value="mock">Mock · offline</option><option value="gemini">Google Gemini</option></select></label>
            <label>Model<input disabled={!live} required value={template.model} placeholder="Model ID"
              onChange={e => edit({model:e.target.value.trim()})}/></label>
            <label>Max tokens<input type="number" min="1" max={config?.max_tokens} required disabled={!live}
              value={template.max_tokens || ''} onChange={e => edit({max_tokens:Number(e.target.value)})}/></label>
          </fieldset>
          <div className="notice"><small>{!live ? 'Mock echoes the rendered user prompt locally.'
            : config?.gemini_configured ? 'Both prompts go to Google. Usage charges may apply.'
            : 'Configure GEMINI_API_KEY and restart the API.'}</small><small role="status">{message}</small></div>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="panels">
            <section>
              <h2><TextCursorInput size={17}/>Input
                <button className="subtle" type="button" onClick={()=>setPreview(!preview)}>{preview?'Edit template':'Preview'}</button>
              </h2>
              <label>System instructions<textarea disabled={busy} readOnly={preview} maxLength={8000} rows={3}
                value={preview ? render(template.system_prompt,current) : template.system_prompt}
                onChange={e => edit({system_prompt:e.target.value})}/></label>
              <label>User prompt<textarea disabled={busy} readOnly={preview} required maxLength={32000} rows={6}
                value={preview ? render(template.user_prompt,current) : template.user_prompt}
                onChange={e => edit({user_prompt:e.target.value})}/></label>
              <div className="variables">
                <small><Braces size={16}/>Variables <span>Use {'{{name}}'} in either prompt</span></small>
                {keys.map(k => <label key={k}>{k}<textarea rows={2} required disabled={busy} maxLength={32000} value={current[k]}
                  placeholder={'Enter '+k} onChange={e => setValues({...values,[k]:e.target.value})}/></label>)}
              </div>
              <footer>
                <label className="check"><input type="checkbox" disabled={busy} checked={keep} onChange={e=>setKeep(e.target.checked)}/>Save inputs &amp; response locally</label>
                <button disabled={!valid || busy || !!missing.length || (live && !config?.gemini_configured)}>
                  <Play size={14} fill="currentColor"/>{busy ? 'Working…' : live ? 'Run on Gemini' : 'Run mock'}
                </button>
              </footer>
            </section>
            <section aria-live="polite">
              <h2><SquareTerminal size={17}/>Last response
                {pretty && <button type="button" className="subtle" onClick={()=>setJson(!json)}>{json?'Raw':'JSON'}</button>}
                {result && <button className="subtle" type="button" onClick={()=>navigator.clipboard.writeText(result.content)
                  .catch(()=>setError('Clipboard unavailable. Select the response to copy it.'))}><Copy size={14}/>Copy</button>}
              </h2>
              {result ? <article><small>{result.provider} / {result.model} · {result.finish_reason ?? 'complete'}</small>
                <pre>{json ? pretty : result.content}</pre></article> :
                <div className="empty"><Activity size={34}/>{busy ? 'Working…' : 'Run a prompt to see the output'}</div>}
              <footer>{['Latency','Input tokens','Output tokens'].map((key,index) =>
                <div key={key}><small>{key}</small><strong>{result ?
                  [result.latency_ms+' ms',result.input_tokens,result.output_tokens][index] ?? '—' : '—'}</strong></div>)}</footer>
            </section>
          </div>
        </form>
      </main>
    </div>
  </>
}

createRoot(document.getElementById('root')!).render(<Playground />)
