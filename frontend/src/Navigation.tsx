import {
  ChevronDown,
  FolderOpen,
  Moon,
  Sun,
  BookOpen,
  CodeXml,
  FileText,
  GitCompareArrows,
  History,
  LibraryBig,
  MessageSquareText,
  Plus,
  SquareTerminal,
  TableProperties,
} from 'lucide-react'
import type { Revision } from './api'

export const starters = [
  {
    name: 'Code review',
    icon: CodeXml,
    system_prompt: 'You are a concise code reviewer.',
    user_prompt: 'Explain why a passing test suite alone cannot prove that a bug is fixed.',
  },
  {
    name: 'Summarise text',
    icon: FileText,
    system_prompt:
      'Summarise the supplied text in three short bullets. Keep all names and figures accurate.',
    user_prompt: 'Summarise the following for {{audience}}.\n\n{{text}}',
  },
  {
    name: 'Classify feedback',
    icon: MessageSquareText,
    system_prompt:
      'Classify feedback as positive, neutral or negative. Return JSON with sentiment and a short reason.',
    user_prompt: 'Feedback: {{feedback}}',
  },
]

export type Tool = 'Library' | 'History' | 'Compare' | 'Datasets'
const links = [
  ['Compare', GitCompareArrows],
  ['Datasets', TableProperties],
  ['Library', LibraryBig],
  ['History', History],
] as const
export function Navigation({
  online,
  disabled,
  open,
  dark,
  toggle,
  create,
}: {
  online: boolean
  disabled: boolean
  open: (tab: Tool) => void
  dark: boolean
  toggle: () => void
  create: () => void
}) {
  const theme = dark ? 'Use light theme' : 'Use dark theme'
  return (
    <header>
      <div className="mast">
        <div className="brand">
          <img src="/mark.svg" width="31" height="31" alt="" />
          EdgeSift
        </div>
        <nav aria-label="Workspace">
          <a aria-current="page" href="#playground">
            <SquareTerminal />
            Playground
          </a>
          {links.map(([key, Icon]) => (
            <button
              key={key}
              disabled={disabled && (key === 'Compare' || key === 'Datasets')}
              onClick={() => open(key)}
            >
              <Icon />
              {key}
            </button>
          ))}
        </nav>
        <div className="utilities">
          <span
            className="connection"
            role="status"
            aria-label={online ? 'API connected' : 'API offline'}
            title={online ? 'API connected' : 'API offline'}
          >
            <i className={online ? 'online' : ''} />
            <span>{online ? 'API connected' : 'Offline'}</span>
          </span>
          <a
            href="http://127.0.0.1:8000/docs"
            target="_blank"
            rel="noreferrer"
            aria-label="API docs"
            title="API docs"
          >
            <BookOpen />
          </a>
          <button aria-label={theme} title={theme} onClick={toggle}>
            {dark ? <Sun /> : <Moon />}
          </button>
          <button className="new" disabled={disabled} onClick={create}>
            <Plus />
            New prompt
          </button>
        </div>
      </div>
    </header>
  )
}
export function PromptPicker({
  disabled,
  active,
  revisions,
  load,
  restore,
  menu,
  toggle,
}: {
  disabled: boolean
  active: string
  revisions: Revision[]
  load: (i: number) => void
  restore: (item: Revision) => void
  menu: boolean
  toggle: () => void
}) {
  const recent = revisions
    .filter((item, i) => revisions.findIndex((r) => r.name === item.name) === i)
    .slice(0, 5)
  return (
    <div className="picker">
      <button
        className="browse"
        disabled={disabled}
        aria-expanded={menu}
        aria-label="Templates and recent prompts"
        title="Templates and recent prompts"
        onClick={toggle}
      >
        <FolderOpen />
        <ChevronDown />
      </button>
      {menu && (
        <div className="choices">
          <h3>Templates</h3>
          {starters.map(({ name, icon: Icon }, i) => (
            <button key={name} className={active === name ? 'current' : ''} onClick={() => load(i)}>
              <Icon />
              {name}
            </button>
          ))}
          {!!recent.length && (
            <>
              <h3>Recently saved</h3>
              {recent.map((item) => (
                <button key={item.id} onClick={() => restore(item)}>
                  <FileText />
                  <span>{item.name}</span>v{item.version}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
