import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bot,
  Braces,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Cpu,
  Download,
  Eye,
  FileCode2,
  Maximize2,
  Minimize2,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  SquareTerminal,
  UserRound,
  WandSparkles,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import { Navigation, PromptPicker, starters, currentTool, pathFor, type Tool } from './Navigation'
import Empty from './Empty'
import { Signal } from './Signal'
import {
  api,
  render,
  variables,
  type Config,
  type Metrics,
  type Output,
  type Revision,
  type Run,
  type Template,
  type Values,
} from './api'
import Library from './Library'
import HistoryPage from './HistoryPage'
import Analytics from './Analytics'
import Dashboard from './Dashboard'
import Compare from './Compare'
import Datasets from './Datasets'
import './styles.css'
import './workspace.css'
import './interactions.css'

const blank: Template = {
  provider: 'mock',
  model: 'echo',
  system_prompt: '',
  user_prompt: '',
  max_tokens: 256,
}

function Playground() {
  const [config, setConfig] = useState<Config>()
  const [template, setTemplate] = useState<Template>({
    ...blank,
    system_prompt: starters[0].system_prompt,
    user_prompt: starters[0].user_prompt,
  })
  const [tab, setPage] = useState<Tool>(currentTool)
  function navigate(tool: Tool) {
    const path = pathFor(tool)
    if (location.pathname !== path) window.history.pushState(null, '', path)
    setPage(tool)
  }
  useEffect(() => {
    const back = () => setPage(currentTool())
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    document.title = tab + ' · EdgeSift'
    setMenu(false)
    window.scrollTo(0, 0)
    document
      .querySelector('nav [aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tab])
  const [menu, setMenu] = useState(false)
  const [running, setRunning] = useState(false)
  const [copied, setCopied] = useState(false)
  const [dark, setDark] = useState(() => localStorage.getItem('edgesift-canvas-theme') !== 'light')
  const [focus, setFocus] = useState<'editor' | 'response' | null>(null)
  const [adding, setAdding] = useState(false)
  const [variable, setVariable] = useState('')
  const target = useRef<'user_prompt' | 'system_prompt' | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const variableValid = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(variable)
  useEffect(() => {
    localStorage.setItem('edgesift-canvas-theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => {
    if (adding) input.current?.focus()
  }, [adding])
  const title = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const responsePanel = useRef<HTMLElement>(null)
  const alertPanel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const dismiss = (e: Event) => {
      if (e.target instanceof Element && !e.target.closest('.picker')) setMenu(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [menu])
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu(false)
      if (e.key === 'Escape' && tab === 'Playground' && !menu) {
        if (adding) setAdding(false)
        else setFocus(null)
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && tab === 'Playground' && !menu) {
        e.preventDefault()
        if (!e.repeat) form.current?.requestSubmit()
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [tab, menu, adding])
  const [name, setName] = useState('Code review')
  const [selected, setSelected] = useState<number>()
  const [values, setValues] = useState<Values>({})
  const [versions, setVersions] = useState<Revision[]>([])
  const [historyVersion, setHistoryVersion] = useState(0)
  const [keep, setKeep] = useState(false)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [stale, setStale] = useState(false)
  const [result, setResult] = useState<Output & Metrics>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (tab !== 'Playground' || window.innerWidth > 960) return
    if (error) alertPanel.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
    else if (running)
      responsePanel.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      })
  }, [error, tab, running])
  const [message, setMessage] = useState('')
  const [json, setJson] = useState(false)
  const live = template.provider === 'gemini'
  const keys = variables(template)
  const current = Object.fromEntries(
    keys.map((k) => [k, Object.hasOwn(values, k) ? values[k] : '']),
  )
  const missing = keys.filter((k) => !current[k].trim())
  const valid =
    config &&
    template.user_prompt.trim() &&
    template.model.trim() &&
    template.max_tokens >= 1 &&
    template.max_tokens <= config.max_tokens &&
    Number.isInteger(template.max_tokens)
  const dirty = message === 'Unsaved changes'
  let pretty: string | undefined
  if (result) {
    try {
      pretty = JSON.stringify(JSON.parse(result.content), null, 2)
    } catch {
      /* Plain text */
    }
  }

  const [setupFailed, setSetupFailed] = useState(false)
  function loadWorkspace() {
    setSetupFailed(false)
    Promise.all([api<Config>('models'), api<Revision[]>('prompts')])
      .then(([info, library]) => {
        setConfig(info)
        setTemplate((t) => ({ ...t, max_tokens: Math.min(t.max_tokens, info.max_tokens) }))
        setVersions(library)
      })
      .catch(() => setSetupFailed(true))
  }
  useEffect(loadWorkspace, [])

  function edit(patch: Partial<Template>) {
    if (result) setStale(true)
    setSelected(undefined)
    setTemplate({ ...template, ...patch })
    setMessage('Unsaved changes')
    setError('')
  }

  function insertVariable() {
    if (!variableValid || busy) return
    const field = target.current ?? 'user_prompt'
    const area = document.getElementById(field) as HTMLTextAreaElement
    const text = template[field]
    const start = target.current ? area.selectionStart : text.length
    const end = target.current ? area.selectionEnd : text.length
    const token = (!target.current && /\S$/.test(text) ? ' ' : '') + '{{' + variable + '}}'
    if (text.length - (end - start) + token.length > area.maxLength) {
      setError('Make room for the variable in your prompt.')
      return
    }
    edit({ [field]: text.slice(0, start) + token + text.slice(end) })
    setAdding(false)
    setVariable('')
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(start + token.length, start + token.length)
    })
  }

  function load(item?: Revision | Run, starter?: number) {
    if (dirty && !window.confirm('Replace your unsaved template changes?')) return
    navigate('Playground')
    setFocus(null)
    setAdding(false)
    setVariable('')
    target.current = null
    setMenu(false)
    setCopied(false)
    setKeep(false)
    setPreview(false)
    setError('')
    setStale(false)
    setResult(undefined)
    setJson(false)
    setValues({})
    setSelected(undefined)
    setMessage('')
    if (!item) {
      setTemplate({ ...blank, max_tokens: Math.min(256, config?.max_tokens ?? 256) })
      if (starter === undefined) {
        setName('')
        requestAnimationFrame(() => title.current?.focus())
      } else {
        const { name, system_prompt, user_prompt } = starters[starter]
        setTemplate((t) => ({ ...t, system_prompt, user_prompt }))
        setName(name)
      }
    } else if ('version' in item) {
      setTemplate(item.template)
      setName(item.name)
      setSelected(item.id)
      setMessage('Loaded v' + item.version)
    } else if (item.inputs) {
      const { variables: inputs, ...rest } = item.inputs
      setValues(inputs)
      setTemplate(rest)
      setName('')
      if (item.output) setResult({ ...item, ...item.output })
      setMessage('Loaded run #' + item.id)
    }
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const saved = await api<Revision>('prompts', { name: name.trim(), template })
      setVersions([saved, ...versions])
      setName(saved.name)
      setSelected(saved.id)
      setMessage('Saved v' + saved.version)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function run() {
    if (!valid || busy || missing.length || (live && !config?.gemini_configured)) return
    if (focus === 'editor') setFocus('response')
    setBusy(true)
    setRunning(true)
    setStale(false)
    setCopied(false)
    setResult(undefined)
    setError('')
    setJson(false)
    try {
      setResult(
        await api<Output & Metrics>('playground/run', {
          ...template,
          variables: current,
          keep_history: keep,
        }),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setRunning(false)
      setKeep(false)
      void refreshHistory()
      setBusy(false)
    }
  }

  async function refreshHistory() {
    setHistoryVersion((v) => v + 1)
  }

  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify({ name, template }, null, 2)], { type: 'application/json' }),
    )
    link.download = 'edgesift-prompt.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  const unavailable = !valid || busy || !!missing.length || (live && !config?.gemini_configured)
  const editor = (field: 'system_prompt' | 'user_prompt') => {
    const system = field === 'system_prompt'
    return (
      <div className="block">
        <label htmlFor={field}>
          {system ? <Bot /> : <UserRound />}
          {system ? 'System instructions' : 'User prompt'}
          <span className="count">
            {(preview ? render(template[field], current) : template[field]).length} chars
          </span>
        </label>
        <textarea
          id={field}
          onFocus={() => {
            target.current = field
          }}
          spellCheck={false}
          disabled={busy}
          readOnly={preview}
          required={!system}
          maxLength={system ? 8000 : 32000}
          placeholder={
            system ? 'Describe the model’s role and behaviour…' : 'Write your prompt here…'
          }
          value={preview ? render(template[field], current) : template[field]}
          onChange={(e) => edit({ [field]: e.target.value })}
        />
      </div>
    )
  }

  return (
    <div data-theme={dark ? 'dark' : 'light'} data-focus={focus ?? ''} className="shell">
      <Navigation
        disabled={busy || !config}
        dark={dark}
        toggle={() => setDark(!dark)}
        active={tab === 'Analytics' ? 'Dashboard' : tab === 'Optimize' ? 'Datasets' : tab}
        open={navigate}
        create={() => load()}
      />
      {setupFailed && (
        <div className="error" role="alert">
          Could not load models or prompts. Check the local server.{' '}
          <button type="button" onClick={loadWorkspace}>Retry setup</button>
        </div>
      )}
      {tab === 'Dashboard' && (
        <Dashboard
          open={navigate}
          version={historyVersion}
          versions={versions}
          disabled={busy || !config}
          load={load}
        />
      )}
      {tab === 'Analytics' && <Analytics />}
      {tab !== 'Playground' && tab !== 'Dashboard' && tab !== 'Analytics' && !config && (
        !setupFailed && <main role="status">Loading workspace…</main>
      )}
      {config && (
        <div hidden={tab !== 'Compare'}>
          <Compare
            key={JSON.stringify([template, current])}
            config={config}
            template={template}
            values={current}
            refresh={refreshHistory}
          />
        </div>
      )}
      {config && (
        <Datasets
          open={tab === 'Datasets' || tab === 'Optimize'}
          optimizing={tab === 'Optimize'}
          switchMode={() => navigate(tab === 'Optimize' ? 'Datasets' : 'Optimize')}
          apply={(instructions) => {
            navigate('Playground')
            edit({ system_prompt: instructions })
            setResult(undefined)
            setSelected(undefined)
            setPreview(false)
            setFocus(null)
            setAdding(false)
            setKeep(false)
            setJson(false)
          }}
          config={config}
          template={template}
          values={current}
          refresh={refreshHistory}
        />
      )}
      {config && tab === 'History' && (
        <HistoryPage version={historyVersion} busy={busy} onLoad={load} />
      )}
      {config && tab === 'Library' && (
        <Library revisions={versions} selected={selected} onLoad={load} busy={busy || !config} />
      )}
      <div className="canvas" hidden={tab !== 'Playground'}>
        <main>
          <div className="title-row">
            <PromptPicker
              disabled={busy || !config}
              menu={menu}
              toggle={() => setMenu(!menu)}
              active={name}
              revisions={versions}
              load={(i) => load(undefined, i)}
              restore={load}
            />
            <label className="title">
              <input
                aria-label="Prompt name"
                ref={title}
                maxLength={80}
                value={name}
                disabled={busy}
                placeholder="Untitled prompt"
                style={{ width: Math.max(5, name.length || 15) + 'ch' }}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  setName(e.target.value)
                  setMessage('Unsaved changes')
                  setSelected(undefined)
                }}
              />
              <Pencil />
            </label>
            <span className="state" role="status">
              {message || 'Draft'}
            </span>
            <div className="actions">
              <button
                className="opt-launch"
                title="Optimize instructions"
                aria-label="Optimize instructions"
                disabled={busy || !config}
                onClick={() => navigate('Optimize')}
              >
                <WandSparkles />
                <span>Optimize</span>
              </button>
              <button
                className="export"
                aria-label="Export prompt"
                title="Export prompt"
                disabled={!valid}
                onClick={download}
              >
                <Download />
              </button>
              <button className="save" disabled={!valid || !name.trim() || busy} onClick={save}>
                <Save />
                {busy && !running ? 'Saving…' : 'Save version'}
              </button>
              <button form="playground" className="primary" disabled={!!unavailable || adding}>
                <Play fill="currentColor" />
                {running ? 'Running…' : 'Run flow'}
                <kbd>Ctrl ↵</kbd>
              </button>
            </div>
          </div>
          <form
            ref={form}
            id="playground"
            onSubmit={(e) => {
              e.preventDefault()
              if (adding) {
                insertVariable()
                return
              }
              void run()
            }}
          >
            {live && (
              <p className="hint">
                {config?.gemini_configured
                  ? 'Both prompts go to Google. Usage charges may apply.'
                  : 'Set GEMINI_API_KEY and restart the API.'}
              </p>
            )}
            {error && (
              <div className="error" role="alert" ref={alertPanel}>
                {error}
                <button type="button" aria-label="Dismiss error" onClick={() => setError('')}>
                  <X />
                </button>
              </div>
            )}
            <div
              className="panels"
              data-running={running}
              onPointerMove={(event) => {
                if (event.pointerType !== 'mouse') return
                const panel = (event.target as Element).closest<HTMLElement>('section,fieldset')
                if (!panel) return
                const rect = panel.getBoundingClientRect()
                panel.style.setProperty('--spot-x', event.clientX - rect.left + 'px')
                panel.style.setProperty('--spot-y', event.clientY - rect.top + 'px')
              }}
            >
              <section className="editor">
                <div className="panel-head">
                  <h2>
                    <FileCode2 />
                    Prompt
                  </h2>
                  <button
                    type="button"
                    aria-pressed={preview}
                    onClick={() => {
                      setAdding(false)
                      setPreview(!preview)
                    }}
                  >
                    <Eye />
                    {preview ? 'Edit template' : 'Preview'}
                  </button>
                  <button
                    type="button"
                    aria-label={focus ? 'Restore split view' : 'Expand editor'}
                    title={focus ? 'Restore split view' : 'Expand editor'}
                    onClick={() => setFocus(focus ? null : 'editor')}
                  >
                    {focus ? <Minimize2 /> : <Maximize2 />}
                  </button>
                </div>
                {editor('system_prompt')}
                {editor('user_prompt')}
                <div className="variables">
                  <div>
                    <Braces />
                    Variables <span>{keys.length}</span>
                    {!preview && (
                      <button
                        className="insert"
                        type="button"
                        disabled={busy}
                        onClick={() => setAdding(!adding)}
                      >
                        <Plus />
                        Insert variable
                      </button>
                    )}
                  </div>
                  {adding && (
                    <div className="insert-row">
                      <input
                        ref={input}
                        aria-label="Variable name"
                        maxLength={64}
                        placeholder="Variable name"
                        value={variable}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            insertVariable()
                          }
                        }}
                        onChange={(e) => setVariable(e.target.value)}
                      />
                      <button type="button" disabled={!variableValid} onClick={insertVariable}>
                        Insert
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel insertion"
                        onClick={() => setAdding(false)}
                      >
                        <X />
                      </button>
                    </div>
                  )}
                  {adding && (
                    <small>
                      {variable && !variableValid
                        ? 'Use letters, digits and underscores. Start with a letter or underscore.'
                        : !target.current
                          ? 'Append to the user prompt.'
                          : 'Insert at the cursor in ' +
                            (target.current === 'user_prompt'
                              ? 'the user prompt.'
                              : 'system instructions.')}
                    </small>
                  )}
                  {keys.length === 0 && !adding ? (
                    <small>
                      Type <code>{'{{name}}'}</code> in a prompt to add a variable.
                    </small>
                  ) : (
                    keys.map((k) => (
                      <label key={k}>
                        {k}
                        <textarea
                          rows={1}
                          required
                          disabled={busy}
                          maxLength={32000}
                          value={current[k]}
                          placeholder={'Enter ' + k}
                          onChange={(e) => {
                            if (result) setStale(true)
                            setValues({ ...values, [k]: e.target.value })
                          }}
                        />
                      </label>
                    ))
                  )}
                </div>
              </section>
              <div className="wire left-wire" aria-hidden="true">
                <i />
              </div>
              <fieldset disabled={busy || !config} aria-label="Model settings">
                <div className="panel-head">
                  <h2>
                    <Cpu />
                    Model
                  </h2>
                  <span className="node-id">{running ? 'RUNNING' : live ? 'GEMINI' : 'LOCAL'}</span>
                </div>
                <Signal running={running} visible={tab === 'Playground' && !focus} />
                <div className="control">
                  <label htmlFor="provider">Provider</label>
                  <div className="field">
                    <select
                      id="provider"
                      value={template.provider}
                      onChange={(e) => {
                        const provider = e.target.value as Template['provider']
                        edit({
                          provider,
                          model: provider === 'mock' ? 'echo' : (config?.gemini ?? ''),
                        })
                        setResult(undefined)
                      }}
                    >
                      <option value="mock">Mock · local</option>
                      <option value="gemini">Google Gemini</option>
                    </select>
                    <ChevronDown />
                  </div>
                </div>
                <div className="control">
                  <label htmlFor="model">Model ID</label>
                  <div className="field">
                    <input
                      id="model"
                      disabled={!live}
                      required
                      value={template.model}
                      placeholder="Model ID"
                      onChange={(e) => edit({ model: e.target.value.trim() })}
                    />
                  </div>
                </div>
                <div className="control">
                  <label htmlFor="tokens">Max tokens</label>
                  <div className="field">
                    <SlidersHorizontal />
                    <input
                      type="number"
                      id="tokens"
                      required
                      min="1"
                      max={config?.max_tokens}
                      disabled={!live}
                      value={template.max_tokens || ''}
                      onChange={(e) => edit({ max_tokens: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </fieldset>

              <div className="wire right-wire" aria-hidden="true">
                <i />
              </div>
              <section className="output" ref={responsePanel} aria-live="polite">
                <div className="panel-head">
                  <h2>
                    <SquareTerminal />
                    Response
                    {result &&
                      !stale &&
                      (result.provider === 'mock' ||
                        result.finish_reason?.toLowerCase() === 'stop') && (
                        <span className="done">
                          <Check />
                          Complete
                        </span>
                      )}
                  </h2>
                  {pretty && (
                    <button type="button" onClick={() => setJson(!json)}>
                      {json ? 'Raw' : 'JSON'}
                    </button>
                  )}
                  {result && (
                    <button
                      type="button"
                      title="Clear response"
                      aria-label="Clear response"
                      onClick={() => setResult(undefined)}
                    >
                      <RotateCcw />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!result}
                    aria-label="Copy response"
                    title="Copy response"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(result!.content)
                        setCopied(true)
                        setTimeout(() => setCopied(false), 1500)
                      } catch {
                        setError('Clipboard unavailable. Select the response to copy it.')
                      }
                    }}
                  >
                    {copied ? <Check /> : <Copy />}
                  </button>
                  <button
                    type="button"
                    title={focus ? 'Restore split view' : 'Expand response'}
                    aria-label={focus ? 'Restore split view' : 'Expand response'}
                    onClick={() => {
                      setAdding(false)
                      setFocus(focus ? null : 'response')
                    }}
                  >
                    {focus ? <Minimize2 /> : <Maximize2 />}
                  </button>
                </div>
                {result ? (
                  <article>
                    {stale && (
                      <p role="status" className="previous-response">
                        Previous response · Run again to update
                      </p>
                    )}
                    <small>
                      {result.provider === 'mock'
                        ? 'Mock · local echo'
                        : result.model + ' · ' + (result.finish_reason ?? 'complete')}
                    </small>
                    <pre>{json ? pretty : result.content}</pre>
                  </article>
                ) : (
                  <Empty running={running} />
                )}
                <footer>
                  {[Clock3, ArrowDownToLine, ArrowUpFromLine].map((Icon, i) => (
                    <div key={i}>
                      <small>
                        <Icon />
                        {['Latency', 'Input tokens', 'Output tokens'][i]}
                      </small>
                      <strong>
                        {result
                          ? ([result.latency_ms + ' ms', result.input_tokens, result.output_tokens][
                              i
                            ] ?? '—')
                          : '—'}
                      </strong>
                    </div>
                  ))}
                </footer>
              </section>
            </div>
            <div className="below">
              <label className="keep">
                <input
                  type="checkbox"
                  disabled={busy || config?.snapshot_days === 0}
                  checked={keep}
                  onChange={(e) => setKeep(e.target.checked)}
                />
                {config?.snapshot_days === 0
                  ? 'Snapshots disabled'
                  : 'Save inputs & response locally'}
              </label>
              <small>
                {missing.length
                  ? 'Fill in all variables to run.'
                  : !live
                    ? 'Mock echoes your prompt without calling a model.'
                    : 'Live request · Google Gemini'}
              </small>
            </div>
          </form>
        </main>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Playground />)
