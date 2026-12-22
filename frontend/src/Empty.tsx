import { memo } from 'react'

// Perspective projection of a valley. Each row masks the mesh behind it.
function surface(u: number, v: number) {
  const scale = 0.22 + v * 0.98
  const x = 320 + u * scale * 400
  const ridge = (centre: number, spread: number) => Math.exp(-(((u - centre) / spread) ** 2))
  const height =
    122 * ridge(-0.86 + 0.19 * Math.sin(v * 9), 0.34) * Math.exp(-24 * (v - 0.43) ** 2) +
    102 * ridge(0.87 - 0.26 * Math.sin(v * 5), 0.29) * Math.exp(-26 * (v - 0.52) ** 2) +
    38 * ridge(0.1 - v, 0.59) * Math.exp(-40 * (v - 0.76) ** 2) +
    16 * Math.sin(9 * u + v * 12) * Math.cos(v * 8 + u * 4) * Math.min(1, u * u + v * 0.4)
  return [x, 127 + 142 * v ** 1.7 - height].map((n) => n.toFixed(1)).join(' ')
}

const mesh = Array.from({ length: 42 }, (_, row) => {
  const v = row / 41
  const line = Array.from({ length: 97 }, (_, i) => surface((i - 48) / 32, v))
  const links = line
    .map((point, i) => 'M' + point + 'L' + surface((i - 48) / 32, (row + 1) / 41))
    .join('')
  return (
    <g key={row}>
      <path d={'M' + line.join('L') + 'V320H' + line[0].split(' ')[0] + 'Z'} fill="#19191b" />
      <path d={'M' + line.join('L')} stroke="url(#ember)" strokeWidth=".95" />
      <path d={links} stroke="url(#ember)" opacity=".54" strokeWidth=".78" />
    </g>
  )
})

const Horizon = memo(function Horizon() {
  return (
    <svg className="horizon" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="ember" gradientUnits="userSpaceOnUse" x1="0" y1="65" x2="0" y2="248">
          <stop stopColor="#ff8944" />
          <stop offset=".48" stopColor="#f7692a" />
          <stop offset="1" stopColor="#643324" />
        </linearGradient>
        <linearGradient id="sunset" x2="0" y2="1">
          <stop stopColor="#ffbd76" />
          <stop offset=".5" stopColor="#ff742e" />
          <stop offset="1" stopColor="#e7420c" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#f7631a" stopOpacity=".48" />
          <stop offset="1" stopColor="#f7631a" stopOpacity="0" />
        </radialGradient>
        <clipPath id="disc">
          <circle cx="320" cy="113" r="53" />
        </clipPath>
      </defs>
      <svg viewBox="0 0 640 244" preserveAspectRatio="xMidYMax meet">
        <ellipse cx="320" cy="118" rx="176" ry="114" fill="url(#glow)" />
        <g clipPath="url(#disc)" fill="url(#sunset)">
          <circle cx="320" cy="113" r="53" />
          {Array.from({ length: 10 }, (_, i) => (
            <path
              key={i}
              d={'M264 ' + (87 + i * 7) + 'h112'}
              stroke="#231b18"
              strokeWidth={0.6 + i * 0.43}
            />
          ))}
        </g>
      </svg>
      <svg viewBox="0 0 640 244" preserveAspectRatio="none">
        {mesh}
      </svg>
    </svg>
  )
})

export default function Empty({ running }: { running: boolean }) {
  return (
    <div className={'empty' + (running ? ' processing' : '')} role="status">
      <Horizon />
      <strong>{running ? 'Generating response…' : 'Ready to run'}</strong>
      <span>{running ? 'Waiting for the model' : 'Run your prompt to see the output here.'}</span>
    </div>
  )
}
