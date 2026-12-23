export default function Empty({ running }: { running: boolean }) {
  return (
    <div className={'empty' + (running ? ' transmitting' : '')} role="status">
      <svg viewBox="0 0 262 84" aria-hidden="true">
        {Array.from({ length: 53 }, (_, i) => {
          const x = (i - 26) / 26
          const height =
            1.1 + Math.exp(-5 * x * x) * (6 + 23 * Math.cos(x * 11) ** 2 + 8 * Math.sin(i * 3.7))
          return (
            <path
              key={i}
              d={'M' + (1 + 5 * i) + ' ' + (42 - height) + 'v' + height * 2}
              stroke="currentColor"
              opacity={1 - Math.abs(x) * 0.75}
              strokeWidth="2.6"
              strokeLinecap="round"
              style={{ animationDelay: i * -0.08 + 's' }}
            />
          )
        })}
      </svg>
      <strong>{running ? 'Receiving response…' : 'Awaiting signal'}</strong>
      <span>{running ? 'Waiting for the model' : 'Run your prompt to see the response.'}</span>
    </div>
  )
}
