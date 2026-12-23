import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  CodeXml,
  FileText,
  GitCompareArrows,
  History,
  LibraryBig,
  MessageSquareText,
  Plus,
  SquareTerminal,
  TableProperties,
  X,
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

type Props = {
  online: boolean
  disabled: boolean
  active: string
  revisions: Revision[]
  open: (tab: 'Library' | 'History' | 'Compare' | 'Datasets') => void
  close: () => void
  load: (index?: number) => void
  restore: (item: Revision) => void
}

export default function Sidebar({
  online,
  disabled,
  active,
  revisions,
  open,
  close,
  load,
  restore,
}: Props) {
  const recent = revisions
    .filter((item, i) => revisions.findIndex((r) => r.name === item.name) === i)
    .slice(0, 5)
  return (
    <aside>
      <div className="brand">
        <img src="/mark.svg" width="29" height="29" alt="" />
        EdgeSift
        <button className="mobile" aria-label="Close menu" onClick={close}>
          <X />
        </button>
      </div>
      <button className="new" disabled={disabled} onClick={() => load()}>
        <Plus />
        New prompt
      </button>
      <nav aria-label="Workspace">
        <button aria-current="page" onClick={close}>
          <SquareTerminal />
          Playground
        </button>
        <button disabled={disabled} onClick={() => open('Compare')}>
          <GitCompareArrows />
          Compare models
        </button>
        <button disabled={disabled} onClick={() => open('Datasets')}>
          <TableProperties />
          Datasets
        </button>
        <button onClick={() => open('Library')}>
          <LibraryBig />
          Prompt library
        </button>
        <button onClick={() => open('History')}>
          <History />
          Run history
        </button>
      </nav>
      <div className="side-scroll">
        <h3>Templates</h3>
        {starters.map(({ name, icon: Icon }, i) => (
          <button
            key={name}
            disabled={disabled}
            className={active === name ? 'current' : ''}
            onClick={() => load(i)}
          >
            <Icon />
            {name}
          </button>
        ))}
        {recent.length > 0 && (
          <>
            <h3>Recently saved</h3>
            {recent.map((item) => (
              <button
                disabled={disabled}
                key={item.id}
                onClick={() => restore(item)}
                title={item.name}
              >
                <FileText />
                <span>{item.name}</span>
                <ChevronRight className="end" />
              </button>
            ))}
          </>
        )}
      </div>
      <div className="base">
        <a href="http://127.0.0.1:8000/docs" target="_blank" rel="noreferrer">
          <BookOpen />
          API docs
          <ArrowUpRight className="end" />
        </a>
        <div className="connection">
          <i className={online ? 'online' : ''} />
          {online ? 'Local API connected' : 'API offline'}
        </div>
      </div>
    </aside>
  )
}
