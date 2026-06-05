import { useState, useEffect, useCallback } from 'react'
import { RefreshCw, Zap, Clock, ArrowRight, ArrowLeft, ArrowDown, ArrowUp, Minus, MapPin, LayoutList, GitBranch } from 'lucide-react'
import { authHeaders } from '../lib/gangguan-api'
import { SearchableSelect } from './ui/SearchableSelect'

// ─── Types ────────────────────────────────────────────────────────────────────

interface RawItem { nama: string; daya: string; persen: string; mvar?: string; arus?: string }
interface RawRecord {
  id: number
  gi: string
  tanggal: string
  waktu: string
  data: {
    busbar?: { nama: string; v1: string; v2: string; v3: string }[]
    penghantar?: RawItem[]
    anotherBay?: RawItem[]
    trafo?: RawItem[]
    jam?: string
  }
}

interface FlowItem {
  nama: string
  daya: number   // MW (negatif = masuk ke busbar)
  persen: number // % loading
  mvar: number
}
interface BusItem { nama: string; kv: number }
interface GiFlow {
  id: number; gi: string; tanggal: string; waktu: string
  busbar: BusItem[]
  penghantar: FlowItem[]
  anotherBay: FlowItem[]
  trafo: FlowItem[]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const n = (s?: string) => parseFloat(s ?? '') || 0
const avg3 = (v1: string, v2: string, v3: string) => {
  const vals = [n(v1), n(v2), n(v3)].filter(x => x > 0)
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
}
const fmtMw = (v: number) => (v >= 0 ? '+' : '') + v.toFixed(1)

function parseRecord(r: RawRecord): GiFlow {
  const parseItems = (items?: RawItem[]): FlowItem[] =>
    (items ?? [])
      .filter(i => i.nama.trim())
      .map(i => ({ nama: i.nama, daya: n(i.daya), persen: n(i.persen), mvar: n(i.mvar) }))

  return {
    id: r.id, gi: r.gi, tanggal: r.tanggal, waktu: r.data.jam ?? r.waktu,
    busbar: (r.data.busbar ?? [])
      .filter(b => b.nama.trim())
      .map(b => ({ nama: b.nama, kv: Math.round(avg3(b.v1, b.v2, b.v3) * 10) / 10 })),
    penghantar: parseItems(r.data.penghantar),
    anotherBay: parseItems(r.data.anotherBay),
    trafo:      parseItems(r.data.trafo),
  }
}

function statusColor(persen: number) {
  if (persen >= 100) return { bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700', badge: 'bg-red-100 text-red-700' }
  if (persen >= 80)  return { bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-700' }
  if (persen >= 60)  return { bg: 'bg-yellow-50', border: 'border-yellow-200', text: 'text-yellow-700', badge: 'bg-amber-100 text-amber-700' }
  return { bg: 'bg-gray-50', border: 'border-gray-100', text: 'text-gray-600', badge: 'bg-gray-100 text-gray-500' }
}

function overallStatus(gi: GiFlow) {
  const percents = [...gi.penghantar, ...gi.anotherBay, ...gi.trafo].map(i => i.persen)
  const max = percents.length ? Math.max(...percents) : 0
  if (max >= 100) return 'trip'
  if (max >= 80)  return 'alarm'
  if (max >= 60)  return 'waspada'
  return 'normal'
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function FlowRow({ item, isTrafo }: { item: FlowItem; isTrafo?: boolean }) {
  const isIn  = item.daya < 0
  const isOut = item.daya > 0
  const col = statusColor(item.persen)

  const ArrowIcon = isTrafo
    ? (isIn ? ArrowUp : ArrowDown)
    : (isIn ? ArrowLeft : isOut ? ArrowRight : Minus)

  const arrowColor = isTrafo
    ? (isIn ? 'text-purple-500' : 'text-emerald-600')
    : (isIn ? 'text-sky-500' : isOut ? 'text-orange-500' : 'text-gray-300')

  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${col.border} ${col.bg} mb-1.5`}>
      <ArrowIcon className={`h-4 w-4 flex-shrink-0 ${arrowColor}`} />
      <span className="text-xs text-gray-700 flex-1 min-w-0 truncate font-medium">{item.nama}</span>
      <span className={`text-xs font-bold tabular-nums flex-shrink-0 ${item.daya < 0 ? 'text-sky-600' : item.daya > 0 ? 'text-orange-600' : 'text-gray-400'}`}>
        {item.daya !== 0 ? `${fmtMw(item.daya)} MW` : '—'}
      </span>
      {item.persen > 0 && (
        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0 ${col.badge}`}>
          {item.persen.toFixed(0)}%
        </span>
      )}
    </div>
  )
}

function GiFlowCard({ gi }: { gi: GiFlow }) {
  const st = overallStatus(gi)
  const statusBadge = {
    trip:    'bg-red-100 text-red-700 border-red-200',
    alarm:   'bg-orange-100 text-orange-700 border-orange-200',
    waspada: 'bg-yellow-100 text-yellow-700 border-yellow-200',
    normal:  'bg-green-100 text-green-700 border-green-200',
  }[st]
  const statusLabel = { trip: 'Overload', alarm: 'Alarm', waspada: 'Waspada', normal: 'Normal' }[st]

  const hasData = gi.penghantar.length + gi.anotherBay.length + gi.trafo.length > 0
  const totalIn  = [...gi.penghantar, ...gi.anotherBay].filter(i => i.daya < 0).reduce((s, i) => s + Math.abs(i.daya), 0)
  const totalOut = [...gi.penghantar, ...gi.anotherBay].filter(i => i.daya > 0).reduce((s, i) => s + i.daya, 0)
  const totalTrafo = gi.trafo.reduce((s, i) => s + i.daya, 0)

  return (
    <div className="card overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 bg-pln-surface border-b border-pln-border">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="h-3.5 w-3.5 text-pln-blue flex-shrink-0" />
            <span className="text-sm font-bold text-gray-800 leading-tight truncate">{gi.gi}</span>
          </div>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border flex-shrink-0 ${statusBadge}`}>
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-1.5 mt-1.5">
          <Clock className="h-3 w-3 text-gray-400" />
          <span className="text-[10px] text-gray-400">{gi.tanggal} · {gi.waktu} WIB</span>
        </div>
        {/* Busbar voltage summary */}
        {gi.busbar.length > 0 && (
          <div className="flex gap-2 mt-2 flex-wrap">
            {gi.busbar.map(b => (
              <span key={b.nama} className="text-[10px] bg-pln-blue/10 text-pln-blue font-semibold px-2 py-0.5 rounded-full">
                {b.nama}: {b.kv > 0 ? `${b.kv} kV` : '—'}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Body */}
      <div className="px-3 pt-3 pb-3 flex-1">
        {!hasData && (
          <p className="text-xs text-gray-400 text-center py-4">Tidak ada data beban.</p>
        )}

        {/* Penghantar */}
        {gi.penghantar.length > 0 && (
          <div className="mb-3">
            <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-1.5 px-1">
              Penghantar
            </p>
            {gi.penghantar.map(p => <FlowRow key={p.nama} item={p} />)}
          </div>
        )}

        {/* Another Bay */}
        {gi.anotherBay.length > 0 && (
          <div className="mb-3">
            <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-1.5 px-1">
              Another Bay
            </p>
            {gi.anotherBay.map(p => <FlowRow key={p.nama} item={p} />)}
          </div>
        )}

        {/* Busbar divider with net flow */}
        {(gi.penghantar.length > 0 || gi.anotherBay.length > 0) && gi.trafo.length > 0 && (
          <div className="flex items-center gap-2 my-3 px-1">
            <div className="flex-1 h-px bg-pln-border" />
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-pln-blue/5 border border-pln-blue/20">
              <Zap className="h-3 w-3 text-pln-blue" />
              <span className="text-[10px] font-bold text-pln-blue">
                BUSBAR
              </span>
              {(totalIn > 0 || totalOut > 0) && (
                <span className="text-[10px] text-gray-500 ml-1">
                  ↓ {fmtMw(totalIn - totalOut + totalTrafo)} MW net
                </span>
              )}
            </div>
            <div className="flex-1 h-px bg-pln-border" />
          </div>
        )}

        {/* Trafo */}
        {gi.trafo.length > 0 && (
          <div>
            <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-1.5 px-1">
              Trafo
            </p>
            {gi.trafo.map(t => <FlowRow key={t.nama} item={t} isTrafo />)}
          </div>
        )}
      </div>

      {/* Footer net flow summary */}
      {hasData && (
        <div className="px-4 py-2.5 border-t border-pln-border bg-pln-surface/60 grid grid-cols-3 gap-2">
          <div className="text-center">
            <p className="text-[9px] text-gray-400 uppercase tracking-wide">Masuk</p>
            <p className="text-xs font-bold text-sky-600">{fmtMw(totalIn)} MW</p>
          </div>
          <div className="text-center border-x border-pln-border">
            <p className="text-[9px] text-gray-400 uppercase tracking-wide">Keluar</p>
            <p className="text-xs font-bold text-orange-500">{fmtMw(totalOut)} MW</p>
          </div>
          <div className="text-center">
            <p className="text-[9px] text-gray-400 uppercase tracking-wide">Trafo</p>
            <p className="text-xs font-bold text-emerald-600">{fmtMw(totalTrafo)} MW</p>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Single Line Diagram ──────────────────────────────────────────────────────

const BAY_W   = 100
const BUS_Y   = 155   // busbar Y center
const BUS_H   = 5     // busbar thickness
const SVG_H   = 330

function bayLineColor(persen: number, daya: number) {
  if (persen >= 100) return '#dc2626'
  if (persen >= 80)  return '#ea580c'
  if (persen >= 60)  return '#d97706'
  return daya < 0 ? '#0284c7' : daya > 0 ? '#059669' : '#9ca3af'
}

/** Satu bay penghantar (ke atas dari busbar) */
function UpBay({ x, item }: { x: number; item: FlowItem }) {
  const col = bayLineColor(item.persen, item.daya)
  const isIn = item.daya < 0  // arus masuk ke busbar (negatif)
  const nameShort = item.nama.length > 15 ? item.nama.slice(0, 14) + '…' : item.nama
  const pmtY = BUS_Y - 58

  // Panah: masuk = mengarah ke bawah (ke busbar), keluar = mengarah ke atas
  const arrowY = 62
  const arrowPts = isIn
    ? `${x},${arrowY + 8} ${x - 6},${arrowY - 2} ${x + 6},${arrowY - 2}`
    : `${x},${arrowY - 8} ${x - 6},${arrowY + 2} ${x + 6},${arrowY + 2}`

  return (
    <g>
      {/* Garis dari ujung atas ke PMT */}
      <line x1={x} y1={72} x2={x} y2={pmtY} stroke={col} strokeWidth={2} />
      {/* PMT (kotak kecil) */}
      <rect x={x - 7} y={pmtY} width={14} height={12} fill="white" stroke={col} strokeWidth={1.5} rx={1} />
      {/* Garis dari PMT ke busbar */}
      <line x1={x} y1={pmtY + 12} x2={x} y2={BUS_Y} stroke={col} strokeWidth={2} />
      {/* Ujung atas (endpoint) */}
      <line x1={x - 16} y1={72} x2={x + 16} y2={72} stroke={col} strokeWidth={2.5} />
      {/* Panah arah */}
      <polygon points={arrowPts} fill={col} />
      {/* Label nama */}
      <text x={x} y={52} textAnchor="middle" fontSize={8.5} fontWeight="700" fill="#1f2937">{nameShort}</text>
      {/* MW */}
      <text x={x} y={38} textAnchor="middle" fontSize={8} fontWeight="700" fill={col}>
        {item.daya !== 0 ? `${fmtMw(item.daya)} MW` : '—'}
      </text>
      {/* Persen */}
      {item.persen > 0 && (
        <text x={x} y={25} textAnchor="middle" fontSize={8} fill={col}>{item.persen.toFixed(0)}%</text>
      )}
    </g>
  )
}

/** Satu bay trafo (ke bawah dari busbar) */
function DownBay({ x, item }: { x: number; item: FlowItem }) {
  const col    = bayLineColor(item.persen, item.daya)
  const tCol   = '#6d28d9'   // warna trafo (ungu)
  const isRev  = item.daya < 0
  const hvCy   = BUS_Y + 45
  const lvCy   = BUS_Y + 70
  const r      = 16
  const secY   = BUS_Y + 100
  const nameShort = item.nama.length > 15 ? item.nama.slice(0, 14) + '…' : item.nama

  // Panah di bawah secondary busbar
  const aPts = isRev
    ? `${x},${secY - 4} ${x - 5},${secY + 8} ${x + 5},${secY + 8}`   // ke atas (reverse)
    : `${x},${secY + 16} ${x - 5},${secY + 4} ${x + 5},${secY + 4}`  // ke bawah (normal)

  return (
    <g>
      {/* Garis busbar ke trafo HV */}
      <line x1={x} y1={BUS_Y + BUS_H} x2={x} y2={hvCy - r} stroke={tCol} strokeWidth={2} />
      {/* Lingkaran HV */}
      <circle cx={x} cy={hvCy} r={r} fill="white" stroke={tCol} strokeWidth={1.5} />
      <text x={x} y={hvCy + 4} textAnchor="middle" fontSize={7} fill={tCol} fontWeight="600">HV</text>
      {/* Lingkaran LV */}
      <circle cx={x} cy={lvCy} r={r} fill="white" stroke={tCol} strokeWidth={1.5} />
      <text x={x} y={lvCy + 4} textAnchor="middle" fontSize={7} fill={tCol} fontWeight="600">LV</text>
      {/* Garis LV ke secondary busbar */}
      <line x1={x} y1={lvCy + r} x2={x} y2={secY} stroke={tCol} strokeWidth={2} />
      {/* Secondary busbar */}
      <line x1={x - 26} y1={secY} x2={x + 26} y2={secY} stroke={tCol} strokeWidth={3} />
      {/* Panah arah aliran */}
      <polygon points={aPts} fill={col} />
      {/* Label nama */}
      <text x={x} y={secY + 30} textAnchor="middle" fontSize={8.5} fontWeight="700" fill="#1f2937">{nameShort}</text>
      {/* MW + % */}
      <text x={x} y={secY + 43} textAnchor="middle" fontSize={8} fontWeight="700" fill={col}>
        {item.daya !== 0 ? `${fmtMw(item.daya)} MW` : '—'}
        {item.persen > 0 ? `  ${item.persen.toFixed(0)}%` : ''}
      </text>
    </g>
  )
}

function SldGiDiagram({ gi }: { gi: GiFlow }) {
  const upBays   = [...gi.penghantar, ...gi.anotherBay]
  const downBays = gi.trafo
  const total    = Math.max(upBays.length + downBays.length, 2)
  const margin   = 30
  const svgW     = total * BAY_W + margin * 2

  // Sebar bay secara merata: up bays di kiri, down bays di kanan
  const upXs   = upBays.map((_, i)   => margin + (i + 0.5) * (svgW - margin * 2) / total)
  const downXs = downBays.map((_, i) => margin + (upBays.length + i + 0.5) * (svgW - margin * 2) / total)

  // Warna busbar berdasarkan tegangan
  const busKv  = gi.busbar[0]?.kv ?? 0
  const busCol = busKv >= 100 ? '#1e40af' : busKv >= 50 ? '#0369a1' : '#1e40af'
  const busLabel = gi.busbar.length > 0
    ? gi.busbar.map(b => `${b.nama} ${b.kv > 0 ? b.kv + ' kV' : ''}`).join(' | ')
    : '150 kV'

  const st = overallStatus(gi)
  const stColors = { trip: '#dc2626', alarm: '#ea580c', waspada: '#d97706', normal: '#16a34a' }

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2.5 bg-pln-surface border-b border-pln-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="h-3.5 w-3.5 text-pln-blue flex-shrink-0" />
          <span className="text-sm font-bold text-gray-800 truncate">{gi.gi}</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-[10px] text-gray-400">{gi.tanggal} · {gi.waktu} WIB</span>
          <span style={{ color: stColors[st] }} className="text-[10px] font-bold">{
            { trip: 'Overload', alarm: 'Alarm', waspada: 'Waspada', normal: 'Normal' }[st]
          }</span>
        </div>
      </div>

      {/* SVG Diagram */}
      <div className="overflow-x-auto bg-white p-2">
        <svg
          viewBox={`0 0 ${svgW} ${SVG_H}`}
          width={svgW}
          height={SVG_H}
          style={{ minWidth: svgW, display: 'block' }}
        >
          {/* Busbar */}
          <rect x={margin / 2} y={BUS_Y} width={svgW - margin} height={BUS_H} fill={busCol} rx={2} />
          {/* Label busbar di tengah */}
          <text x={svgW / 2} y={BUS_Y - 8} textAnchor="middle" fontSize={9} fill={busCol} fontWeight="700">
            {busLabel}
          </text>

          {/* Bay penghantar (up) */}
          {upBays.map((p, i) => <UpBay key={p.nama} x={upXs[i]} item={p} />)}

          {/* Bay trafo (down) */}
          {downBays.map((t, i) => <DownBay key={t.nama} x={downXs[i]} item={t} />)}

          {/* Pesan kosong */}
          {upBays.length === 0 && downBays.length === 0 && (
            <text x={svgW / 2} y={SVG_H / 2} textAnchor="middle" fontSize={11} fill="#9ca3af">
              Tidak ada data beban
            </text>
          )}
        </svg>
      </div>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

interface AliranDayaPageProps {
  lockedGis?: string[]
}

export function AliranDayaPage({ lockedGis }: AliranDayaPageProps) {
  const [records, setRecords] = useState<GiFlow[]>([])
  const [loading, setLoading] = useState(true)
  const [lastFetch, setLastFetch] = useState<Date | null>(null)
  const [filterGi, setFilterGi] = useState('')
  const [view, setView] = useState<'flow' | 'sld'>('flow')

  const fetch = useCallback(async () => {
    setLoading(true)
    try {
      const res = await window.fetch('/api/beban/latest', { headers: authHeaders() })
      if (res.ok) {
        const raw: RawRecord[] = await res.json()
        setRecords(raw.map(parseRecord))
        setLastFetch(new Date())
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetch() }, [fetch])

  const giOptions = [...new Set(records.map(r => r.gi))].sort()

  const visible = records.filter(r => {
    if (lockedGis?.length && !lockedGis.includes(r.gi)) return false
    if (filterGi && r.gi !== filterGi) return false
    return true
  })

  const totalMasuk  = visible.reduce((s, g) => s + [...g.penghantar, ...g.anotherBay].filter(i => i.daya < 0).reduce((a, i) => a + Math.abs(i.daya), 0), 0)
  const totalKeluar = visible.reduce((s, g) => s + [...g.penghantar, ...g.anotherBay].filter(i => i.daya > 0).reduce((a, i) => a + i.daya, 0), 0)
  const totalTrafo  = visible.reduce((s, g) => s + g.trafo.reduce((a, i) => a + i.daya, 0), 0)

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        {/* View toggle */}
        <div className="flex rounded-xl border border-pln-border overflow-hidden bg-white flex-shrink-0">
          <button type="button" onClick={() => setView('flow')}
            className={`flex items-center gap-1.5 h-9 px-3.5 text-sm font-semibold transition-colors ${view === 'flow' ? 'bg-pln-blue text-white' : 'text-gray-500 hover:bg-pln-surface'}`}>
            <LayoutList className="h-3.5 w-3.5" /> Aliran Daya
          </button>
          <button type="button" onClick={() => setView('sld')}
            className={`flex items-center gap-1.5 h-9 px-3.5 text-sm font-semibold transition-colors border-l border-pln-border ${view === 'sld' ? 'bg-pln-blue text-white' : 'text-gray-500 hover:bg-pln-surface'}`}>
            <GitBranch className="h-3.5 w-3.5" /> Single Line
          </button>
        </div>

        <div className="flex-1 min-w-40 max-w-64">
          <SearchableSelect
            value={filterGi}
            onChange={setFilterGi}
            options={[{ value: '', label: 'Semua GI' }, ...giOptions.map(g => ({ value: g, label: g }))]}
            placeholder="Filter GI..."
          />
        </div>
        <button
          type="button"
          onClick={fetch}
          disabled={loading}
          className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-pln-border bg-white text-sm font-semibold text-gray-600 hover:bg-pln-surface transition-colors disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Perbarui
        </button>
        {lastFetch && (
          <span className="text-xs text-gray-400 flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {lastFetch.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
        )}
      </div>

      {/* Summary bar */}
      {visible.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-3 gap-3">
          <div className="card px-4 py-3 text-center">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Total Masuk</p>
            <p className="text-lg font-bold text-sky-600">{totalMasuk.toFixed(1)} MW</p>
            <p className="text-[10px] text-gray-400">dari transmisi</p>
          </div>
          <div className="card px-4 py-3 text-center">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Total Keluar</p>
            <p className="text-lg font-bold text-orange-500">{totalKeluar.toFixed(1)} MW</p>
            <p className="text-[10px] text-gray-400">ke transmisi</p>
          </div>
          <div className="card px-4 py-3 text-center">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Total Trafo</p>
            <p className="text-lg font-bold text-emerald-600">{totalTrafo.toFixed(1)} MW</p>
            <p className="text-[10px] text-gray-400">ke distribusi</p>
          </div>
        </div>
      )}

      {/* Legend */}
      {view === 'flow' ? (
        <div className="flex flex-wrap gap-3 text-xs text-gray-500">
          <span className="flex items-center gap-1"><ArrowLeft className="h-3.5 w-3.5 text-sky-500" /> Masuk (−)</span>
          <span className="flex items-center gap-1"><ArrowRight className="h-3.5 w-3.5 text-orange-500" /> Keluar (+)</span>
          <span className="flex items-center gap-1"><ArrowDown className="h-3.5 w-3.5 text-emerald-600" /> Trafo HV→LV</span>
          <span className="flex items-center gap-1"><ArrowUp className="h-3.5 w-3.5 text-purple-500" /> Trafo LV→HV</span>
        </div>
      ) : (
        <div className="flex flex-wrap gap-4 text-xs text-gray-500">
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full bg-sky-500" /> Masuk (−)</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full bg-emerald-600" /> Keluar (+)</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full bg-amber-500" /> Waspada ≥60%</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full bg-orange-500" /> Alarm ≥80%</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-full bg-red-600" /> Overload ≥100%</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-1 bg-violet-700 mt-1" /> Trafo</span>
          <span className="flex items-center gap-1.5"><span className="text-[10px] font-bold border border-gray-400 px-1">CB</span> PMT</span>
        </div>
      )}

      {/* Grid */}
      {loading && records.length === 0 ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-3 text-pln-blue" />
          Memuat data...
        </div>
      ) : visible.length === 0 ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          Belum ada data jurnal beban.
        </div>
      ) : view === 'flow' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map(gi => <GiFlowCard key={gi.id} gi={gi} />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {visible.map(gi => <SldGiDiagram key={gi.id} gi={gi} />)}
        </div>
      )}

      {/* Info footer */}
      <p className="text-[10px] text-gray-300 text-center">
        Data berdasarkan jurnal beban terakhir per GI · Tanda + = daya keluar dari busbar · Tanda − = daya masuk ke busbar
      </p>
    </div>
  )
}
