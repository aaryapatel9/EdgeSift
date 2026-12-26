import {
  LayoutDashboard,
  ChevronDown,
  FolderOpen,
  Moon,
  Sun,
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

export type Tool =
  | 'Dashboard'
  | 'Playground'
  | 'Library'
  | 'History'
  | 'Compare'
  | 'Datasets'
  | 'Analytics'
  | 'Optimize'
export function pathFor(tool: Tool) {
  return tool === 'Dashboard' ? '/' : '/' + tool.toLowerCase()
}
export function currentTool() {
  const path = window.location.pathname.replace(/\/$/, '')
  if (path === '/optimize') return 'Optimize' as const
  if (path === '/analytics') return 'Analytics' as const
  return links.find(([key]) => pathFor(key) === path)?.[0] ?? 'Dashboard'
}
const links = [
  ['Dashboard', LayoutDashboard],
  ['Playground', SquareTerminal],
  ['Compare', GitCompareArrows],
  ['Datasets', TableProperties],
  ['Library', LibraryBig],
  ['History', History],
] as const
export function Navigation({
  disabled,
  open,
  active,
  dark,
  toggle,
  create,
}: {
  disabled: boolean
  active: Tool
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
          {links.map(([tool, Icon]) => {
            return (
              <a
                key={tool}
                href={pathFor(tool)}
                aria-current={tool === active ? 'page' : undefined}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return
                  e.preventDefault()
                  open(tool)
                }}
              >
                <Icon />
                {tool}
              </a>
            )
          })}
        </nav>
        <div className="utilities">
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
