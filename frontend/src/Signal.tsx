import { useEffect, useRef, useState } from 'react'
import { Activity, ArrowUpRight, Pause, Play } from 'lucide-react'
import type { Run } from './api'

// Draw a family of tilted, rippling rings on a sphere.
export function Signal({ running }: { running: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const phase = useRef(0)
  const tilt = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const element = canvas.current!
    const ctx = element.getContext('2d')
    if (!ctx) return
    const ink = ctx.createLinearGradient(60, 35, 306, 306)
    ink.addColorStop(0, '#45f5a1')
    ink.addColorStop(0.48, '#e6ff82')
    ink.addColorStop(1, '#98ff31')
    let frame = 0,
      last = 0
    let yaw = 0,
      pitch = 0
    function paint(t: number) {
      if (!paused) frame = requestAnimationFrame(paint)
      if (last && t - last < 40) return
      phase.current += Math.min(65, t - last) * (running ? 0.002 : 0.00032)
      last = t
      const angle = phase.current
      yaw += (tilt.current.x - yaw) * 0.15
      pitch += (tilt.current.y - pitch) * 0.15
      const cos = Math.cos(0.495 + yaw),
        sin = Math.sin(0.495 + yaw)
      const vertical = Math.cos(0.558 + pitch),
        depth = Math.sin(0.558 + pitch)
      ctx!.clearRect(0, 0, 360, 360)
      ctx!.strokeStyle = ink
      ctx!.lineWidth = 1.35
      for (let ring = 0; ring < 70; ring++) {
        const v = (ring / 69) * Math.PI
        const s = Math.sin(v),
          h = Math.cos(v)
        ctx!.globalAlpha = 0.45 + 0.48 * s
        ctx!.beginPath()
        for (let i = 0; i <= 128; i++) {
          const u = (i * Math.PI) / 64
          const r = 132 * s * (1 + 0.17 * Math.cos(3 * u + angle + v * 3) * s)
          const x = r * Math.cos(u),
            z = r * Math.sin(u)
          const y = 127 * h + 28 * Math.sin(2 * u + v * 4 - angle) * s
          const py = y * vertical + z * depth
          ctx!.lineTo(180 + x * cos - py * sin, 180 + x * sin + py * cos)
        }
        ctx!.stroke()
      }
    }
    paint(0)
    return () => cancelAnimationFrame(frame)
  }, [paused, running])
  return (
    <div
      className="signal"
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || paused) return
        const r = e.currentTarget.getBoundingClientRect()
        tilt.current = {
          x: ((e.clientX - r.left) / r.width - 0.5) * 0.9,
          y: ((e.clientY - r.top) / r.height - 0.5) * 0.8,
        }
      }}
      onPointerLeave={() => {
        tilt.current = { x: 0, y: 0 }
      }}
    >
      <canvas width="360" height="360" ref={canvas} aria-hidden="true" />
      <button
        type="button"
        aria-label={paused ? 'Animate model' : 'Pause animation'}
        title={paused ? 'Animate model' : 'Pause animation'}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play /> : <Pause />}
      </button>
    </div>
  )
}

function Elapsed() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = window.setInterval(() => setSeconds((performance.now() - start) / 1000), 100)
    return () => clearInterval(timer)
  }, [])
  return <>Running · {seconds.toFixed(1)} s</>
}

export function Trace({
  runs,
  running,
  open,
}: {
  runs: Run[]
  running: boolean
  open: () => void
}) {
  const recent = runs.slice(0, 36).reverse()
  const max = Math.max(0.01, ...recent.map((r) => r.latency_ms))
  const [hover, setHover] = useState<number>()
  const [selected, setSelected] = useState<number>()
  useEffect(() => setSelected(undefined), [runs])
  const shown = recent.find((r) => r.id === (hover ?? selected)) ?? recent.at(-1)
  return (
    <div className="trace">
      <strong>
        <Activity />
        Run trace
      </strong>
      <div className="trace-bars" onMouseLeave={() => setHover(undefined)}>
        {recent.map((r) => (
          <button
            key={r.id}
            type="button"
            onMouseEnter={() => setHover(r.id)}
            onFocus={() => setHover(r.id)}
            onBlur={() => setHover(undefined)}
            onClick={() => setSelected(selected === r.id ? undefined : r.id)}
            aria-pressed={selected === r.id}
            title={r.model + ' · ' + r.latency_ms + ' ms · ' + r.status}
            aria-label={
              'Inspect run ' + r.id + ' · ' + r.model + ' · ' + r.latency_ms + ' ms · ' + r.status
            }
            data-status={r.status}
          >
            <i style={{ height: Math.max(12, Math.sqrt(r.latency_ms / max) * 100) + '%' }} />
          </button>
        ))}
      </div>
      <span title={shown?.model}>
        {running ? (
          <Elapsed />
        ) : shown ? (
          shown.model + ' · ' + shown.latency_ms + ' ms · ' + shown.status
        ) : (
          'No runs yet'
        )}
      </span>
      <button type="button" onClick={open}>
        History
        <ArrowUpRight />
      </button>
    </div>
  )
}
