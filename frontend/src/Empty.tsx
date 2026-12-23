export default function Empty({ running }: { running: boolean }) {
  return (
    <div className={'empty' + (running ? ' processing' : '')} role="status">
      <svg className="stack" viewBox="0 0 420 210" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#f9fdff" />
            <stop offset=".53" stopColor="#ddeaff" stopOpacity=".85" />
            <stop offset="1" stopColor="#96b8ff" stopOpacity=".9" />
          </linearGradient>
          <linearGradient id="core" x1="0" y1="0" x2=".9" y2="1">
            <stop stopColor="#97e6ff" />
            <stop offset=".43" stopColor="#5697ff" />
            <stop offset="1" stopColor="#3734e7" />
          </linearGradient>
          <linearGradient id="rim">
            <stop stopColor="#819fff" />
            <stop offset=".48" stopColor="#a6e6ff" />
            <stop offset=".55" stopColor="#688cff" />
            <stop offset="1" stopColor="#454eff" />
          </linearGradient>
          <radialGradient id="halo">
            <stop stopColor="#4b86ff" stopOpacity=".38" />
            <stop offset="1" stopColor="#8fbaff" stopOpacity="0" />
          </radialGradient>
          <path
            id="tile"
            d="M-72 -6 -9 -38 Q0 -42 9 -38 L72 -6 Q83 0 72 6 L9 38 Q0 42 -9 38 L-72 6 Q-83 0 -72 -6Z"
          />
          <g id="tray">
            <use href="#tile" y="6" fill="url(#rim)" stroke="#839dff" />
            <use href="#tile" y="3" fill="url(#glass)" stroke="#c8dfff" strokeWidth="3" />
            <use href="#tile" fill="url(#glass)" stroke="#fff" strokeWidth="1.6" />
          </g>
          <g id="pin">
            <circle r="6" fill="#88aaff" fillOpacity=".25" />
            <circle r="3.2" fill="#5784ff" stroke="white" />
          </g>
        </defs>
        <ellipse cx="210" cy="147" rx="149" ry="61" fill="url(#halo)" />
        <g stroke="currentColor" opacity=".5" strokeLinejoin="round">
          <path
            d="M26 91H77L155 131M94 35L158 68M259 75L315 46H383M268 133L331 165H381M63 166H90L151 135M272 102H353"
            strokeDasharray="4 4"
          />
          <path d="M59 116H87L143 87M289 130H309L346 111H390M210 91L314 144L210 198L106 144Z" />
        </g>
        <use href="#pin" x="77" y="91" />
        <use href="#pin" x="315" y="46" />
        <use href="#pin" x="90" y="166" />
        <use href="#pin" x="346" y="111" />
        <g transform="translate(210 136)">
          <use href="#tray" />
          <g className="chip">
            <use href="#tile" y="-27" fill="#3e41db" stroke="#4c6cf8" strokeWidth="6" />
            <use href="#tile" y="-33" fill="url(#core)" stroke="#91ceff" strokeWidth="2" />
            <path d="M-73 -28 -9 5 Q0 9 9 5L73 -28" stroke="#b1faff" strokeWidth="2" />
          </g>
          <g className="lid">
            <use href="#tray" y="-68" />
            <use
              href="#tile"
              transform="translate(0 -68) scale(.87)"
              stroke="#839cff"
              strokeOpacity=".45"
            />
            <path
              transform="matrix(.94 .48 -.94 .48 0 -68)"
              d="M-20 -12 -8 0 -20 12 M-1 12H18"
              stroke="#365ce7"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </g>
      </svg>
      <strong>{running ? 'Generating response…' : 'Awaiting response'}</strong>
      <span>{running ? 'Waiting for the model' : 'Run your prompt to see the output here.'}</span>
    </div>
  )
}
