export default function Empty({ running }: { running: boolean }) {
  return (
    <div className="empty" role="status">
      <svg viewBox="0 0 140 108" width="140" height="108" fill="none" aria-hidden="true">
        <g strokeLinejoin="round" strokeLinecap="round" strokeWidth="1.6">
          <g transform="translate(24 22) rotate(-12 40 30)" stroke="#c3c7cd" fill="#f4f5f6">
            <rect width="78" height="56" rx="7" />
            <path d="M0 13h78" />
          </g>
          <g transform="translate(41 26) rotate(7 38 30)" stroke="#828992" fill="#fff">
            <rect width="76" height="57" rx="7" />
            <path d="M0 14h76" />
            <path d="M8 7h.5m5 0h.5m5 0h.5" strokeWidth="2.5" />
            <path d="m14 27 9 7-9 7m15 0h14" stroke="#ed5d25" strokeWidth="3" />
          </g>
          <path stroke="#f47138" d="m111 15 4-8m3 13 8-4M18 76v10m-5-5h10" />
        </g>
      </svg>
      <strong>{running ? 'Running prompt…' : 'Ready to run'}</strong>
      <span>
        {running
          ? 'Waiting for the model to respond.'
          : 'Run your prompt to see the response here.'}
      </span>
    </div>
  )
}
