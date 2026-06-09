import { useState, useRef, useMemo, useCallback, type CSSProperties } from 'react'
import type { PhotoFrame } from '../../types'

export const DEFAULT_FRAME: PhotoFrame = { s: 1, x: 0, y: 0 }

/**
 * Cropper interaktif: seret untuk geser, slider untuk zoom (cover + pan/zoom).
 * Konvensi frame {s,x,y}: s = zoom di atas cover; x,y = geser dalam PERSEN kotak.
 * Math ini SAMA dengan yang dipakai canvas grid foto & flyer agar hasilnya konsisten.
 */
export function PhotoFramer({ url, aspect, frame, onChange }: {
  url: string; aspect: number; frame: PhotoFrame; onChange: (f: PhotoFrame) => void
}) {
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null)
  const drag = useRef<{ px: number; py: number; fx: number; fy: number } | null>(null)

  let bw = 240, bh = bw / aspect
  if (bh > 190) { bh = 190; bw = bh * aspect }
  if (bw > 280) { bw = 280; bh = bw / aspect }
  bw = Math.round(bw); bh = Math.round(bh)

  const clampFrame = useCallback((f: PhotoFrame): PhotoFrame => {
    if (!nat) return f
    const base = Math.max(bw / nat.w, bh / nat.h), k = base * f.s
    const mx = Math.max(0, (nat.w * k / bw - 1) * 50)
    const my = Math.max(0, (nat.h * k / bh - 1) * 50)
    return { s: f.s, x: Math.max(-mx, Math.min(mx, f.x)), y: Math.max(-my, Math.min(my, f.y)) }
  }, [nat, bw, bh])

  const imgStyle = useMemo<CSSProperties>(() => {
    if (!nat) return { display: 'none' }
    const base = Math.max(bw / nat.w, bh / nat.h), k = base * frame.s
    return {
      position: 'absolute', left: `${50 + frame.x}%`, top: `${50 + frame.y}%`,
      width: `${nat.w * k}px`, height: `${nat.h * k}px`, maxWidth: 'none',
      transform: 'translate(-50%,-50%)', userSelect: 'none', pointerEvents: 'none',
    }
  }, [nat, frame, bw, bh])

  return (
    <div className="space-y-2 pt-1">
      <div
        onPointerDown={e => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); drag.current = { px: e.clientX, py: e.clientY, fx: frame.x, fy: frame.y } }}
        onPointerMove={e => { const d = drag.current; if (!d) return; onChange(clampFrame({ s: frame.s, x: d.fx + (e.clientX - d.px) / bw * 100, y: d.fy + (e.clientY - d.py) / bh * 100 })) }}
        onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}
        style={{ width: bw, height: bh, touchAction: 'none' }}
        className="relative mx-auto overflow-hidden rounded-lg border border-pln-border bg-pln-surface cursor-grab active:cursor-grabbing select-none">
        <img src={url} alt="" draggable={false} style={imgStyle}
          onLoad={e => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/40" />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-gray-400 w-8">Zoom</span>
        <input type="range" min={1} max={4} step={0.05} value={frame.s}
          onChange={e => onChange(clampFrame({ s: parseFloat(e.target.value), x: frame.x, y: frame.y }))}
          className="flex-1 accent-pln-blue" />
        <button type="button" className="text-[10px] text-gray-400 hover:text-pln-blue" onClick={() => onChange({ ...DEFAULT_FRAME })}>Reset</button>
      </div>
      <p className="text-[10px] text-gray-400 text-center">Seret gambar untuk geser · slider untuk zoom</p>
    </div>
  )
}
