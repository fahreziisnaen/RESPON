import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, Zap, Clock, ArrowRight, ArrowLeft, ArrowDown, ArrowUp, Minus, MapPin, LayoutList, GitBranch, Pencil, Check, Eye, EyeOff, X, Film, Loader2 } from 'lucide-react'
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
  arus: number   // A (arus beban)
}
interface BusItem { nama: string; kv: number }
export interface GiFlow {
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
/** Nama trafo ringkas: "TR Bay 150/20 kV Trafo 1" → "Trafo 1". */
const shortTrafo = (name: string) => {
  const m = name.match(/(?:trafo|ibt)\s*\d+[a-z]?/i)
  return (m ? m[0].replace(/\s+/g, ' ') : name.replace(/^\s*TR\s*Bay\s*[\d/]+\s*kV\s*/i, '').trim()) || name
}

function parseRecord(r: RawRecord): GiFlow {
  const parseItems = (items?: RawItem[]): FlowItem[] =>
    (items ?? [])
      .filter(i => i.nama.trim())
      .map(i => ({ nama: i.nama, daya: n(i.daya), persen: n(i.persen), mvar: n(i.mvar), arus: n(i.arus) }))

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

/**
 * Ambil data aliran daya per-GI (1 record terbaru per GI). Opsional `tanggal`
 * (YYYY-MM-DD) → record terbaru per GI PADA tanggal itu. Dipakai halaman Aliran
 * Daya & render SLD di generate report agar sumber datanya identik.
 */
export async function fetchGlobalGis(tanggal?: string): Promise<GiFlow[]> {
  const url = '/api/beban/latest' + (tanggal ? `?tanggal=${encodeURIComponent(tanggal)}` : '')
  const res = await window.fetch(url, { headers: authHeaders() })
  if (!res.ok) return []
  const raw: RawRecord[] = await res.json()
  return raw.map(parseRecord)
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
  const sName = shortBay(item.nama)
  const nameShort = sName.length > 20 ? sName.slice(0, 19) + '…' : sName

  // Panah: masuk = mengarah ke bawah (ke busbar), keluar = mengarah ke atas
  const arrowY = 62
  const arrowPts = isIn
    ? `${x},${arrowY + 8} ${x - 6},${arrowY - 2} ${x + 6},${arrowY - 2}`
    : `${x},${arrowY - 8} ${x - 6},${arrowY + 2} ${x + 6},${arrowY + 2}`

  return (
    <g>
      {/* Garis lurus dari ujung atas ke busbar */}
      <line x1={x} y1={72} x2={x} y2={BUS_Y} stroke={col} strokeWidth={2} />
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
  const sName  = shortTrafo(item.nama)
  const nameShort = sName.length > 15 ? sName.slice(0, 14) + '…' : sName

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
  const busCol = busKv >= 100 ? '#1e40af' : busKv >= 50 ? '#eab308' : '#1e40af'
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

// ─── Global SLD ───────────────────────────────────────────────────────────────

// Canvas sesuai proporsi referensi ULTG Surabaya Selatan
const GCVS_W = 1100
const GCVS_H = 740
const GND_W  = 170   // lebar acuan (fallback) untuk clamp drag
const GTRF_R = 8     // radius lingkaran trafo (kecil)
const TRSPACE = 26   // jarak maksimal antar trafo

/**
 * Posisi tiap GI berdasarkan referensi ULTG SBS (cx,cy = tengah busbar).
 * Urutan kw dari paling spesifik ke paling umum.
 */
const GI_LAYOUT: { kw: string[]; cx: number; cy: number }[] = [
  { kw: ['darmo'],                      cx: 290,  cy: 105 },
  { kw: ['gunungsari', 'gnsr', 'gnsri'], cx: 545,  cy: 195 },
  { kw: ['babadan', 'bbdan', 'bedan'],  cx: 100,  cy: 270 },
  { kw: ['waru'],                       cx: 640,  cy: 320 },
  { kw: ['buduran', 'bdran'],           cx: 100,  cy: 425 },  // 150kV
  { kw: ['sidoarjo', 'sdrjo'],          cx: 470,  cy: 455 },
  { kw: ['sedati', 'sdati'],            cx: 100,  cy: 575 },
]

function findGiPos(giName: string): { cx: number; cy: number } | null {
  const lower = giName.toLowerCase()
  for (const e of GI_LAYOUT) {
    if (e.kw.some(k => lower.includes(k))) return { cx: e.cx, cy: e.cy }
  }
  return null
}

/** Ekstrak kata kunci lokasi dari nama GI: "GIS 150kV Waru" → ["waru"] */
function giKeywords(giName: string): string[] {
  return giName
    .toLowerCase()
    .replace(/^(gi|gis)\s+/i, '')
    .replace(/\d+\s*kv\s*/gi, '')
    .split(/[\s\-\/]+/)
    .map(w => w.trim())
    .filter(w => w.length >= 4)
}

/** Tegangan (kV) dari nama: "GI 150kV Buduran" / "TL Bay 70 kV SUTT ..." → "150"/"70". */
function voltOf(name: string): string {
  return name.toLowerCase().match(/(\d+)\s*kv/)?.[1] ?? ''
}

/**
 * GI yang paling cocok dirujuk oleh nama penghantar.
 * SEMUA kata kunci nama GI harus muncul di nama penghantar (mencegah salah-cocok
 * "Surabaya Selatan" vs "Barat"). Tegangan harus sama bila keduanya punya — ini
 * yang membedakan GI senama beda tegangan (GI 150kV Buduran vs GI 70kV Buduran).
 * Bila beberapa cocok, pilih yang paling spesifik (tegangan cocok + kata terpanjang).
 */
function matchGiName(phtName: string, gis: GiFlow[], selfGi: string): string | null {
  const phtLow = phtName.toLowerCase()
  const phtVolt = voltOf(phtName)
  let best: { gi: string; score: number } | null = null
  for (const g of gis) {
    if (g.gi === selfGi) continue
    const kws = giKeywords(g.gi)
    if (!kws.length || !kws.every(kw => phtLow.includes(kw))) continue
    const giVolt = voltOf(g.gi)
    if (phtVolt && giVolt && phtVolt !== giVolt) continue   // beda tegangan → bukan GI ini
    const score = kws.join('').length + (phtVolt && phtVolt === giVolt ? 100 : 0)
    if (!best || score > best.score) best = { gi: g.gi, score }
  }
  return best?.gi ?? null
}

interface SideRead { gi: string; name: string; daya: number; mvar: number; arus: number; persen: number }
interface GlobalConn {
  key: string                // `${giA}↔${giB}#${circuit}` (stabil utk simpan offset garis)
  giA: string; giB: string   // endpoint terurut (identitas tetap)
  circuit: string            // nomor line/sirkit
  sideA: SideRead | null     // pembacaan dari giA
  sideB: SideRead | null     // pembacaan dari giB
  source: string; sink: string  // arah aliran daya (sumber → tujuan)
  persen: number
}

/** Nomor sirkit dari nama TL Bay (mis. "...SUTT Waru 1" → "1"). */
function circuitNo(name: string): string {
  return name.trim().match(/(\d+)\s*$/)?.[1] ?? ''
}

/**
 * Bangun koneksi antar-GI PER SIRKIT (line) dari TL Bay penghantar, menyimpan
 * pembacaan KEDUA sisi (nama bay, MW, MVAR, A). Arah aliran = sisi dgn tanda +
 * (keluar). Dicocokkan via nama GI + tegangan + nomor sirkit (line 1↔1, 2↔2).
 */
interface ExtConn { gi: string; destName: string; circuit: string; daya: number; mvar: number; arus: number; persen: number; bayName: string }

/** Nama tujuan luar dari nama bay: "TL Bay 150 kV SKTT Hanil Jaya 1" → "Hanil Jaya". */
function deriveExtName(name: string): string {
  return name
    .replace(/^\s*TL\s*Bay\s*\d+\s*kV\s*/i, '')
    .replace(/^\s*(SUTT|SKTT|SUTM|SKTM|SKLT|SUTET)\s+/i, '')
    .replace(/\s*\d+\s*$/, '')
    .trim() || name
}

function buildConnections(gis: GiFlow[], pairs: Record<string, string> = {}): { internal: GlobalConn[]; external: ExtConn[] } {
  const lines = new Map<string, { giA: string; giB: string; circuit: string; sideA: SideRead | null; sideB: SideRead | null }>()
  const valid = new Set(gis.map(g => g.gi))
  const external: ExtConn[] = []

  for (const gi of gis) {
    for (const pht of gi.penghantar) {   // fokus TL Bay (penghantar), bukan kopel
      if (!pht.nama.trim() || pht.daya === 0) continue
      // Pasangan: override manual (double-klik) bila ada, jika tidak → auto-match.
      const ovKey = `${gi.gi}|${pht.nama.trim()}`
      let lawan: string | null = null, hidden = false
      if (Object.prototype.hasOwnProperty.call(pairs, ovKey)) {
        const to = pairs[ovKey]
        if (to === '') hidden = true
        else if (valid.has(to) && to !== gi.gi) lawan = to
      } else {
        lawan = matchGiName(pht.nama, gis, gi.gi)
      }
      if (lawan) {
        const circuit = circuitNo(pht.nama)
        const [giA, giB] = [gi.gi, lawan].sort()
        const key = `${giA}↔${giB}#${circuit}`
        const e = lines.get(key) ?? { giA, giB, circuit, sideA: null, sideB: null }
        const r: SideRead = { gi: gi.gi, name: pht.nama.trim(), daya: pht.daya, mvar: pht.mvar, arus: pht.arus, persen: pht.persen }
        if (gi.gi === giA) e.sideA = r; else e.sideB = r
        lines.set(key, e)
        continue
      }
      if (hidden) continue   // disembunyikan eksplisit → tidak ditampilkan sama sekali
      // Tujuan di luar dataset → koneksi luar (ditampilkan sebagai node tepi).
      external.push({
        gi: gi.gi, destName: deriveExtName(pht.nama), circuit: circuitNo(pht.nama),
        daya: pht.daya, mvar: pht.mvar, arus: pht.arus, persen: pht.persen, bayName: pht.nama.trim(),
      })
    }
  }

  const internal: GlobalConn[] = []
  for (const e of lines.values()) {
    const reads = [e.sideA, e.sideB].filter(Boolean) as SideRead[]
    if (!reads.length) continue
    const rep = reads.reduce((x, y) => (Math.abs(y.daya) > Math.abs(x.daya) ? y : x))
    const source = rep.daya > 0 ? rep.gi : (rep.gi === e.giA ? e.giB : e.giA)
    internal.push({
      key: `${e.giA}↔${e.giB}#${e.circuit}`,
      giA: e.giA, giB: e.giB, circuit: e.circuit,
      sideA: e.sideA, sideB: e.sideB,
      source, sink: source === e.giA ? e.giB : e.giA,
      persen: Math.max(e.sideA?.persen ?? 0, e.sideB?.persen ?? 0),
    })
  }
  return { internal, external }
}

function connColor(persen: number): string {
  if (persen >= 100) return '#dc2626'
  if (persen >= 80)  return '#ea580c'
  if (persen >= 60)  return '#d97706'
  return '#0369a1'   // biru = pembebanan normal (<60%)
}

/** Trafo menggantung di bawah rel busbar, tersebar di sepanjang rel */
function GiTrafoSvg({ x, trafos, busBottom, width }: { x: number; trafos: FlowItem[]; busBottom: number; width: number }) {
  const n = trafos.length
  if (!n) return null
  const spacing = Math.min(TRSPACE, (width - 20) / Math.max(n, 1))
  const startX  = x - (spacing * (n - 1)) / 2   // trafo terpusat di bawah rel

  return (
    <>
      {trafos.map((t, i) => {
        const tx    = startX + i * spacing
        const ty    = busBottom + 16
        const tcol  = bayLineColor(t.persen, t.daya)
        const isRev = t.daya < 0
        return (
          <g key={t.nama}>
            <line x1={tx} y1={busBottom} x2={tx} y2={ty} stroke="#6d28d9" strokeWidth={1.5} />
            <circle cx={tx} cy={ty + GTRF_R}     r={GTRF_R} fill="white" stroke="#6d28d9" strokeWidth={1.5} />
            <circle cx={tx} cy={ty + GTRF_R * 2.5} r={GTRF_R} fill="white" stroke="#6d28d9" strokeWidth={1.5} />
            <line x1={tx} y1={ty + GTRF_R * 3.5} x2={tx} y2={ty + GTRF_R * 3.5 + 12} stroke="#6d28d9" strokeWidth={1.5} />
            {!isRev
              ? <polygon points={`${tx},${ty+GTRF_R*3.5+16} ${tx-4},${ty+GTRF_R*3.5+8} ${tx+4},${ty+GTRF_R*3.5+8}`} fill={tcol} />
              : <polygon points={`${tx},${ty-4} ${tx-4},${ty+4} ${tx+4},${ty+4}`} fill={tcol} />}
            <text x={tx} y={ty + GTRF_R * 3.5 + 27} textAnchor="middle" fontSize={5.8} fill="#475569" fontWeight="700">
              {shortTrafo(t.nama)}
            </text>
            <text x={tx} y={ty + GTRF_R * 3.5 + 37} textAnchor="middle" fontSize={6.5} fill={tcol} fontWeight="700">
              {t.daya !== 0 ? `${fmtMw(t.daya)}` : '—'}
            </text>
          </g>
        )
      })}
    </>
  )
}

type XY = { cx: number; cy: number }
type LayoutVal = { cx?: number; cy?: number; w?: number; off?: number; ax?: number; bx?: number; to?: string }
type DragState = { kind: 'move' | 'resize' | 'line' | 'tapA' | 'tapB'; id: string; sx: number; sy: number; scale: number; v0: number; v1: number }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** Buang prefix "TL Bay 150 kV " → sisakan "SUTT Waru 1". */
const shortBay = (name: string) => name
  .replace(/^\s*TL\s*Bay\s*\d+\s*kV\s*/i, '')
  .replace(/^\s*(SUTT|SKTT|SUTM|SKTM|SKLT|SUTET|SUTTAS|SKLT)\s+/i, '')
  .trim() || name
/** Nama GI ringkas: buang prefix "GI/GIS NNkV " → "Darmogrande". */
const shortGi = (name: string) => name.replace(/^\s*GIS?\s*\d+\s*kV\s*/i, '').replace(/^\s*GIS?\s+/i, '').trim() || name
export function GlobalSldDiagram({ gis }: { gis: GiFlow[] }) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const saveTimer = useRef<number | null>(null)
  const [layout, setLayout] = useState<Record<string, LayoutVal>>({})
  const [editing, setEditing] = useState(false)
  const editSnapshot = useRef<Record<string, LayoutVal>>({})            // tata letak sebelum edit (utk Batal)
  const [pairModal, setPairModal] = useState<GlobalConn | null>(null)   // line yg sedang dibenarkan pasangannya
  const [pairSel, setPairSel] = useState<Record<string, string>>({})    // pilihan pasangan per sisi di modal
  const [showExt, setShowExt] = useState(true)                          // tampilkan koneksi ke lokasi luar
  const [extConnModal, setExtConnModal] = useState<ExtConn | null>(null) // line luar yg disambungkan ke GI terdaftar
  const [extConnSel, setExtConnSel] = useState('')                       // pilihan GI tujuan di modal sambung
  const [pairName, setPairName] = useState('')                          // rename nama line (modal pasangan)
  const [extConnName, setExtConnName] = useState('')                    // rename nama line luar (modal sambung)
  const [mp4Busy, setMp4Busy] = useState(false)                         // sedang generate MP4 animasi

  useEffect(() => {
    let alive = true
    fetch('/api/settings/sld_layout', { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d?.value && typeof d.value === 'object') setLayout(d.value as Record<string, LayoutVal>) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  const persist = useCallback((lay: Record<string, LayoutVal>) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      fetch('/api/settings/sld_layout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(lay),
      }).catch(() => {})
    }, 600)
  }, [])

  const beginDrag = useCallback((e: React.PointerEvent, st: Omit<DragState, 'sx' | 'sy' | 'scale'>) => {
    e.stopPropagation()
    const rect = svgRef.current?.getBoundingClientRect()
    const scale = rect && rect.width ? GCVS_W / rect.width : 1
    dragRef.current = { ...st, sx: e.clientX, sy: e.clientY, scale }
    try { svgRef.current?.setPointerCapture(e.pointerId) } catch { /* ignore */ }
  }, [])

  const onMove = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current; if (!d) return
    const dx = (e.clientX - d.sx) * d.scale
    const dy = (e.clientY - d.sy) * d.scale
    setLayout(prev => {
      const cur = prev[d.id] ?? {}
      if (d.kind === 'move') {
        const cx = clamp(Math.round(d.v0 + dx), GND_W / 2, GCVS_W - GND_W / 2)
        const cy = clamp(Math.round(d.v1 + dy), 40, GCVS_H - 40)
        return { ...prev, [d.id]: { ...cur, cx, cy } }
      }
      if (d.kind === 'resize') {
        return { ...prev, [d.id]: { ...cur, w: clamp(Math.round(d.v0 + 2 * dx), 120, 560) } }
      }
      if (d.kind === 'tapA') {   // geser titik tap di sisi giA (kiri-kanan)
        return { ...prev, [d.id]: { ...cur, ax: Math.round(d.v0 + dx) } }
      }
      if (d.kind === 'tapB') {   // geser titik tap di sisi giB (kiri-kanan)
        return { ...prev, [d.id]: { ...cur, bx: Math.round(d.v0 + dx) } }
      }
      return { ...prev, [d.id]: { ...cur, off: clamp(Math.round(d.v0 + dy), -340, 340) } }
    })
  }, [])

  const onUp = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return
    try { svgRef.current?.releasePointerCapture(e.pointerId) } catch { /* ignore */ }
    dragRef.current = null
    setLayout(prev => { persist(prev); return prev })
  }, [persist])

  if (gis.length === 0) return null

  // ── Posisi & lebar rel: pakai layout user bila ada, jika tidak pakai default ──
  const giPos: Record<string, XY> = {}
  const busW: Record<string, number> = {}
  gis.forEach((gi, i) => {
    const def = findGiPos(gi.gi) || { cx: 160 + (i % 4) * 250, cy: 95 + Math.floor(i / 4) * 165 }
    const l = layout[gi.gi]
    giPos[gi.gi] = { cx: l?.cx ?? def.cx, cy: l?.cy ?? def.cy }
    const defW = Math.max(150, Math.min(320, gi.trafo.length * TRSPACE + 84))
    busW[gi.gi] = clamp(l?.w ?? defW, 120, 560)
  })

  // Override pasangan manual (key `pair:<gi>|<bay>` → GI tujuan, '' = sembunyikan)
  const pairs: Record<string, string> = {}
  for (const [k, v] of Object.entries(layout)) {
    if (k.startsWith('pair:') && v && typeof v.to === 'string') pairs[k.slice(5)] = v.to
  }
  const { internal, external } = buildConnections(gis, pairs)

  // ── Kelompokkan koneksi luar per nama tujuan; posisi & nama bisa di-custom ──
  const extGroups = new Map<string, ExtConn[]>()
  if (showExt) for (const e of external) {
    const arr = extGroups.get(e.destName) ?? []
    arr.push(e); extGroups.set(e.destName, arr)
  }
  // Default posisi: sebar horizontal di sekitar GI sumber (hindari tumpuk antar-tujuan).
  const extBySrc = new Map<string, string[]>()
  for (const [destName, conns] of extGroups) {
    const a = extBySrc.get(conns[0].gi) ?? []
    a.push(destName); extBySrc.set(conns[0].gi, a)
  }
  const extList = [...extGroups.entries()].map(([destName, conns]) => {
    const src = giPos[conns[0].gi] || { cx: 120, cy: 120 }
    const sibs = extBySrc.get(conns[0].gi) ?? [destName]
    const li = sibs.indexOf(destName)
    const def = {
      cx: clamp(src.cx + (li - (sibs.length - 1) / 2) * 125, 80, GCVS_W - 80),
      cy: clamp(src.cy < GCVS_H / 2 ? src.cy + 150 : src.cy - 150, 30, GCVS_H - 30),
    }
    const lp = layout['ext:' + destName]
    const pos = { cx: lp?.cx ?? def.cx, cy: lp?.cy ?? def.cy }
    const label = layout['extname:' + destName]?.to || destName
    const w = clamp(lp?.w ?? Math.max(90, label.length * 6 + 20), 80, 560)
    return { destName, conns, pos, label, w }
  })

  // ── Sebar titik tap di sepanjang rel (tidak menyatu di ujung) ──
  // Sisi kiri rel utk lawan di kiri, sisi kanan utk lawan di kanan; bagian tengah
  // (band trafo) dihindari agar garis tak menembus trafo.
  const otherOf = (c: GlobalConn, g: string) => (c.giA === g ? c.giB : c.giA)
  const tapAt: Record<string, number> = {}   // `${c.key}@${gi}` → x
  gis.forEach(gi => {
    const cx = giPos[gi.gi].cx, w = busW[gi.gi]
    const conns = internal.filter(c => c.giA === gi.gi || c.giB === gi.gi)
    const nT = gi.trafo.length
    const tsp = nT ? Math.min(TRSPACE, (w - 20) / Math.max(nT, 1)) : 0
    const tHalf = nT ? ((nT - 1) / 2) * tsp + GTRF_R + 10 : 0
    const left: GlobalConn[] = [], right: GlobalConn[] = []
    conns.forEach(c => { (giPos[otherOf(c, gi.gi)].cx < cx ? left : right).push(c) })
    const place = (arr: GlobalConn[], lo: number, hi: number) => {
      arr.sort((p, q) => giPos[otherOf(p, gi.gi)].cy - giPos[otherOf(q, gi.gi)].cy)
      const m = arr.length
      arr.forEach((c, i) => { tapAt[`${c.key}@${gi.gi}`] = lo + (m === 1 ? 0.5 : i / (m - 1)) * (hi - lo) })
    }
    place(left, cx - w / 2 + 8, Math.max(cx - w / 2 + 8, cx - tHalf - 6))
    place(right, Math.min(cx + w / 2 - 8, cx + tHalf + 6), cx + w / 2 - 8)
  })

  const stColors = { trip: '#dc2626', alarm: '#ea580c', waspada: '#d97706', normal: '#16a34a' }

  // Geometri satu line internal (dipakai utk gambar path & overlay handle seret).
  const lineGeom = (conn: GlobalConn) => {
    const A = giPos[conn.giA]; const B = giPos[conn.giB]
    if (!A || !B) return null
    const adj = layout['ln:' + conn.key] || {}
    const wA = busW[conn.giA] ?? GND_W, wB = busW[conn.giB] ?? GND_W
    const tA = clamp((tapAt[`${conn.key}@${conn.giA}`] ?? A.cx) + (adj.ax ?? 0), A.cx - wA/2 + 6, A.cx + wA/2 - 6)
    const tB = clamp((tapAt[`${conn.key}@${conn.giB}`] ?? B.cx) + (adj.bx ?? 0), B.cx - wB/2 + 6, B.cx + wB/2 - 6)
    const sameRow = Math.abs(A.cy - B.cy) < 44
    const baseMid = sameRow ? Math.min(A.cy, B.cy) - 36 : (A.cy + B.cy) / 2
    const midY = baseMid + (adj.off ?? 0)
    return { A, B, tA, tB, midY, adj }
  }

  // Label nama bay di cabang dekat rel: prefix "Ke" bila mengirim (daya>0), "Dari" bila menerima.
  // `displayName` sudah final (override rename atau shortBay). Vertikal, menjauhi rel, + halo putih.
  const branchLabel = (displayName: string, daya: number, tx: number, busY: number, midY: number) => {
    const toMid = Math.sign(midY - busY) || -1
    const ly = busY + toMid * 14
    const dir = daya > 0 ? 'Ke' : 'Dari'
    const anchor = toMid > 0 ? 'end' : 'start'
    return (
      <g transform={`rotate(-90 ${tx} ${ly})`}>
        <text x={tx} y={ly + 11} textAnchor={anchor} fontSize={6.2} fontWeight="700"
          stroke="#ffffff" strokeWidth={2.4} paintOrder="stroke" fill="#475569">{dir} {displayName}</text>
      </g>
    )
  }
  // Nama line custom bila ada (override rename), jika tidak pakai shortBay otomatis.
  const lineName = (key: string, fallback: string) => layout['lnname:' + key]?.to || shortBay(fallback)

  // Generate MP4 animasi (loop di WA spt GIF Giphy). Server auto-fit bbox + resolusi tinggi.
  const downloadMp4 = async () => {
    const svgEl = svgRef.current
    if (!svgEl || mp4Busy) return
    setMp4Busy(true)
    try {
      const svgStr = new XMLSerializer().serializeToString(svgEl)
      const res = await window.fetch('/api/sld/mp4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ svg: svgStr, frames: 24, scale: 2, maxWidth: 2600, duration: 6 }),
      })
      if (!res.ok) throw new Error('Server menolak permintaan')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = 'sld-global.mp4'
      document.body.appendChild(a); a.click(); a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      window.alert('Gagal membuat MP4: ' + ((e as Error)?.message || e))
    } finally {
      setMp4Busy(false)
    }
  }

  // Buka modal benarkan-pasangan: isi pilihan awal dari override / auto.
  const openPairModal = (conn: GlobalConn) => {
    const init: Record<string, string> = {}
    for (const side of [conn.sideA, conn.sideB]) {
      if (!side) continue
      const k = `${side.gi}|${side.name}`
      init[k] = Object.prototype.hasOwnProperty.call(pairs, k) ? pairs[k] : '__auto__'
    }
    setPairSel(init)
    setPairName(layout['lnname:' + conn.key]?.to || '')
    setPairModal(conn)
  }
  const savePairs = () => {
    if (!pairModal) return
    setLayout(prev => {
      const next = { ...prev }
      for (const side of [pairModal.sideA, pairModal.sideB]) {
        if (!side) continue
        const k = 'pair:' + side.gi + '|' + side.name
        const sel = pairSel[`${side.gi}|${side.name}`]
        if (sel === undefined || sel === '__auto__') delete next[k]
        else next[k] = { ...(next[k] || {}), to: sel }
      }
      const nk = 'lnname:' + pairModal.key                  // rename nama line (opsional)
      if (pairName.trim()) next[nk] = { ...(next[nk] || {}), to: pairName.trim() }
      else delete next[nk]
      persist(next)
      return next
    })
    setPairModal(null)
  }
  // Ganti nama tujuan luar (double-klik pada namanya).
  const renameExt = (destName: string, current: string) => {
    const nn = window.prompt('Nama lokasi luar:', current)
    if (nn === null) return
    setLayout(prev => {
      const next = { ...prev }
      const t = nn.trim()
      if (!t || t === destName) delete next['extname:' + destName]
      else next['extname:' + destName] = { ...(next['extname:' + destName] || {}), to: t }
      persist(next); return next
    })
  }
  // Sambungkan line luar ke GI terdaftar (double-klik line luar) — tulis override pair.
  const openExtConnModal = (c: ExtConn) => {
    const cur = pairs[`${c.gi}|${c.bayName}`]
    setExtConnSel(cur && gis.some(g => g.gi === cur) ? cur : '')
    setExtConnName(layout['lnname:' + c.gi + '|' + c.bayName]?.to || '')
    setExtConnModal(c)
  }
  const saveExtConn = () => {
    if (!extConnModal) return
    const c = extConnModal
    const k = 'pair:' + c.gi + '|' + c.bayName
    const nk = 'lnname:' + c.gi + '|' + c.bayName
    setLayout(prev => {
      const next = { ...prev }
      if (extConnName.trim()) next[nk] = { ...(next[nk] || {}), to: extConnName.trim() }  // rename nama line (opsional)
      else delete next[nk]
      if (!extConnSel) { delete next[k]; persist(next); return next }   // kosong → tetap koneksi luar
      next[k] = { ...(next[k] || {}), to: extConnSel }                  // sambung ke GI terdaftar
      delete next['extln:' + c.gi + '|' + c.bayName]                    // offset line luar jadi dormant
      // bila tak ada lagi line luar dgn nama tujuan yg sama → buang posisi & nama custom-nya
      const newPairs: Record<string, string> = {}
      for (const [kk, vv] of Object.entries(next)) {
        if (kk.startsWith('pair:') && vv && typeof vv.to === 'string') newPairs[kk.slice(5)] = vv.to
      }
      if (!buildConnections(gis, newPairs).external.some(e => e.destName === c.destName)) {
        delete next['ext:' + c.destName]
        delete next['extname:' + c.destName]
      }
      persist(next); return next
    })
    setExtConnModal(null)
  }

  return (
    <div className="card overflow-hidden">
      <div className="px-4 py-2.5 bg-pln-surface border-b border-pln-border flex items-center gap-2">
        <Zap className="h-3.5 w-3.5 text-pln-blue" />
        <span className="text-sm font-bold text-gray-800">Single Line Diagram Global — {gis.length} GI</span>
        <span className="text-[10px] text-gray-400 ml-1 hidden sm:inline">
          {editing ? 'Mode edit: seret rel · ujung rel = panjangkan · cabang vertikal = geser kiri-kanan · garis mendatar = geser atas-bawah' : 'Klik Edit untuk mengatur tata letak'}
        </span>
        {!editing && (
          <button type="button" onClick={downloadMp4} disabled={mp4Busy}
            className="ml-auto text-[11px] flex items-center gap-1 px-2 py-1 rounded-lg border bg-pln-blue/5 text-pln-blue border-pln-blue/30 hover:bg-pln-blue/10 transition-colors disabled:opacity-50"
            title="Unduh SLD global sebagai video MP4 6 detik (loop di WA seperti GIF)">
            {mp4Busy ? <><Loader2 className="h-3 w-3 animate-spin" /> Membuat MP4…</> : <><Film className="h-3 w-3" /> MP4</>}
          </button>
        )}
        <button type="button" onClick={() => setShowExt(v => !v)}
          className={[!editing ? '' : 'ml-auto', 'text-[11px] flex items-center gap-1 px-2 py-1 rounded-lg border transition-colors',
            showExt ? 'bg-slate-100 text-slate-600 border-slate-300' : 'text-gray-400 border-pln-border hover:text-pln-blue hover:border-pln-blue'].join(' ')}
          title="Tampilkan/sembunyikan koneksi ke lokasi luar (GI tak terdaftar)">
          {showExt ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />} Koneksi luar
        </button>
        <button type="button"
          onClick={() => {
            if (!editing) { editSnapshot.current = JSON.parse(JSON.stringify(layout)); setEditing(true) }
            else setEditing(false)   // Selesai → simpan (perubahan sudah ter-persist tiap seret)
          }}
          className={['text-[11px] flex items-center gap-1 px-2 py-1 rounded-lg border transition-colors',
            editing ? 'bg-pln-blue text-white border-pln-blue' : 'text-gray-600 border-pln-border hover:text-pln-blue hover:border-pln-blue'].join(' ')}
          title={editing ? 'Selesai mengedit (simpan)' : 'Edit tata letak SLD'}>
          {editing ? <><Check className="h-3 w-3" /> Selesai</> : <><Pencil className="h-3 w-3" /> Edit</>}
        </button>
        {editing && (
          <button type="button"
            onClick={() => { const snap = editSnapshot.current; setLayout(snap); persist(snap); setEditing(false) }}
            className="text-[11px] text-gray-500 hover:text-pln-blue flex items-center gap-1" title="Batalkan perubahan (kembali ke sebelum edit)">
            <X className="h-3 w-3" /> Batal
          </button>
        )}
        {editing && (
          <button type="button"
            onClick={() => { if (window.confirm('Kembalikan semua tata letak SLD ke default? Semua pengaturan posisi, nama line, dan pasangan manual akan dihapus.')) { setLayout({}); persist({}) } }}
            className="text-[11px] text-gray-500 hover:text-red-600 flex items-center gap-1" title="Kembalikan tata letak default">
            <RefreshCw className="h-3 w-3" /> Reset
          </button>
        )}
      </div>
      <div className="overflow-auto bg-white">
        <svg ref={svgRef} data-sld="global" viewBox={`0 0 ${GCVS_W} ${GCVS_H}`} width={GCVS_W} height={GCVS_H}
          onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          style={{ minWidth: GCVS_W, display: 'block', touchAction: editing ? 'none' : 'auto' }}>

          {/* ── Koneksi per sirkit (line) TL Bay — mencabang dari rel ke rel ── */}
          {internal.map(conn => {
            const geo = lineGeom(conn)
            if (!geo) return null
            const { A, B, tA, tB, midY } = geo
            // Sisi PENGIRIM (source). Line 2-arah: cukup tampilkan data pengirim.
            const sideOf = (g: string): SideRead | null => conn.sideA?.gi === g ? conn.sideA : conn.sideB?.gi === g ? conn.sideB : null
            const sender = sideOf(conn.source) ?? conn.sideA ?? conn.sideB
            const persenShown = sender?.persen ?? conn.persen
            const col = connColor(persenShown)
            const d = `M ${tA} ${A.cy} L ${tA} ${midY} L ${tB} ${midY} L ${tB} ${B.cy}`

            // Panah arah aliran: di stub menuju rel TUJUAN (sink), mendekat ke relnya
            // → jelas "alirannya ke mana" & tidak tertutup label MW di tengah.
            const sinkIsA = conn.sink === conn.giA
            const flowAtoB = conn.source === conn.giA   // path digambar A→B; arah aliran utk animasi
            const sTap = sinkIsA ? tA : tB
            const sCy  = sinkIsA ? A.cy : B.cy
            const vdir = Math.sign(sCy - midY) || 1     // arah masuk ke rel sink
            const arrTip = sCy - vdir * 2, arrBase = sCy - vdir * 13
            const pts = `${sTap},${arrTip} ${sTap-5},${arrBase} ${sTap+5},${arrBase}`

            // Label tengah: data sisi PENGIRIM saja (MW · Ampere · Persentase) —
            // line 2-arah tidak lagi menampilkan kedua sisi yang duplikatif.
            const midText = sender
              ? `${sender.daya > 0 ? '+' : ''}${sender.daya.toFixed(0)}MW · ${sender.arus.toFixed(0)}A · ${persenShown.toFixed(0)}%`
              : ''
            const mlw = midText.length * 4.2 + 12
            const cxm = (tA + tB) / 2

            // Nama line: tampilkan SATU label di sisi pengirim. 2-arah → selalu "Ke <partner>";
            // 1-arah → "Ke" bila sisi pelapor mengirim, "Dari" bila menerima (ikut tanda daya).
            const senderTap = sender ? (sender.gi === conn.giA ? tA : tB) : tA
            const senderCy  = sender ? (sender.gi === conn.giA ? A.cy : B.cy) : A.cy

            return (
              <g key={conn.key} onDoubleClick={() => openPairModal(conn)} style={{ cursor: 'pointer' }}>
                <path d={d} stroke={col} strokeWidth={conn.persen >= 80 ? 2.5 : 1.8} fill="none" strokeLinejoin="round" />
                {/* animasi aliran: dash putih TEBAL berjalan searah aliran (source → sink),
                    cepat (2× periode) & opacity penuh agar pergerakan jelas terlihat. */}
                <path d={d} fill="none" stroke="#ffffff" strokeWidth={conn.persen >= 80 ? 2 : 1.5}
                  strokeDasharray="8 12" strokeLinecap="round" opacity={1} style={{ pointerEvents: 'none' }}>
                  <animate attributeName="stroke-dashoffset" from="0" to={flowAtoB ? '-40' : '40'} dur="0.9s" repeatCount="indefinite" />
                </path>
                {/* area double-klik untuk benarkan pasangan (dimatikan saat edit agar tak menghalangi seret) */}
                <path d={d} stroke="transparent" strokeWidth={16} fill="none" style={{ pointerEvents: editing ? 'none' : 'auto' }} />
                <rect x={tA-2.3} y={A.cy-2.3} width={4.6} height={4.6} fill={col} />
                <rect x={tB-2.3} y={B.cy-2.3} width={4.6} height={4.6} fill={col} />
                {midText && <>
                  <rect x={cxm - mlw/2} y={midY - 8} width={mlw} height={15} rx={3} fill="white" stroke={col} strokeWidth={0.5} opacity={0.96} />
                  <text x={cxm} y={midY + 3.5} textAnchor="middle" fontSize={7} fontWeight="700" fill={col}>{midText}</text>
                </>}
                {sender && branchLabel(lineName(conn.key, sender.name), sender.daya, senderTap, senderCy, midY)}
                {/* panah arah aliran (di atas semua, dekat rel tujuan) */}
                <polygon points={pts} fill={col} />
              </g>
            )
          })}

          {/* ── Rel busbar GI ── */}
          {gis.map(gi => {
            const { cx, cy } = giPos[gi.gi]
            const w  = busW[gi.gi]
            const x1 = cx - w/2, x2 = cx + w/2
            const st = overallStatus(gi)
            const busKv    = gi.busbar[0]?.kv ?? 0
            const busColor = busKv >= 100 ? '#dc2626' : busKv >= 50 ? '#eab308' : '#dc2626'
            const fullName = gi.gi.trim()
            const nameFs   = Math.max(7, Math.min(11, (w - 8) / (fullName.length * 0.56)))

            return (
              <g key={gi.gi}
                onPointerDown={editing ? e => beginDrag(e, { kind: 'move', id: gi.gi, v0: cx, v1: cy }) : undefined}
                style={{ cursor: editing ? 'grab' : 'default' }}>
                {/* Nama lokasi ASLI lengkap + status, di atas rel */}
                <text x={cx} y={cy - 12} textAnchor="middle" fontSize={nameFs} fontWeight="800" fill="#1e293b">
                  {fullName}
                </text>
                <circle cx={x2 + 6} cy={cy - 15} r={4} fill={stColors[st]} />
                {/* Rel busbar panjang (warna sesuai tegangan) */}
                <line x1={x1} y1={cy} x2={x2} y2={cy} stroke={busColor} strokeWidth={6} strokeLinecap="round" />
                {/* kV (kiri) + waktu (kanan) */}
                <text x={x1 + 2} y={cy - 4} fontSize={7.5} fill={busColor} fontWeight="700">
                  {busKv > 0 ? `${busKv} kV` : ''}
                </text>
                <text x={x2 - 2} y={cy - 4} textAnchor="end" fontSize={7} fill="#94a3b8">
                  {gi.waktu}
                </text>
                {/* Trafo menggantung di bawah rel */}
                <GiTrafoSvg x={cx} trafos={gi.trafo} busBottom={cy} width={w} />
                {/* Mode edit: pita seret (pindah) sepanjang rel + handle panjangkan di ujung (area tangkap besar) */}
                {editing && <>
                  <rect x={x1} y={cy - 8} width={w} height={16} fill="transparent" style={{ cursor: 'grab' }}
                    onPointerDown={e => beginDrag(e, { kind: 'move', id: gi.gi, v0: cx, v1: cy })} />
                  <rect x={x2 - 8} y={cy - 14} width={30} height={28} fill="transparent" style={{ cursor: 'ew-resize' }}
                    onPointerDown={e => beginDrag(e, { kind: 'resize', id: gi.gi, v0: w, v1: 0 })} />
                  <rect x={x2 - 5} y={cy - 6} width={12} height={12} rx={2} fill="white" stroke={busColor} strokeWidth={1.5} style={{ pointerEvents: 'none' }} />
                </>}
              </g>
            )
          })}

          {/* ── Koneksi ke lokasi LUAR (GI tak terdaftar) — rel busbar seperti GI ── */}
          {extList.map(g => {
            const node = g.pos
            const kv = voltOf(g.conns[0].bayName)
            const busColor = +kv >= 100 ? '#dc2626' : +kv >= 50 ? '#eab308' : '#dc2626'
            const nw = g.w
            const ex1 = node.cx - nw/2, ex2 = node.cx + nw/2
            const nameFs = Math.max(7, Math.min(11, (nw - 8) / (g.label.length * 0.56)))
            const n = g.conns.length
            return (
              <g key={'ext:' + g.destName}>
                {g.conns.map((c, i) => {
                  const src = giPos[c.gi]; if (!src) return null
                  const sW = busW[c.gi]; const col = connColor(c.persen)
                  const lnId = 'extln:' + c.gi + '|' + c.bayName
                  const adj = layout[lnId] || {}
                  // sebar tap di sepanjang rel luar (tidak menyatu di satu titik) + geseran user
                  const eTap = clamp(ex1 + 8 + (n === 1 ? (nw-16)/2 : (i/(n-1))*(nw-16)) + (adj.bx ?? 0), ex1 + 6, ex2 - 6)
                  // Tap sisi sumber juga disebar — jangan menyatu di satu titik saat
                  // di-clamp ke tepi rel (kasus "2 line ujungnya jadi 1").
                  const sL = src.cx - sW/2 + 8, sR = src.cx + sW/2 - 8
                  const sSpread = Math.min(14, (sR - sL) / Math.max(n, 1))
                  const tap = clamp(clamp(node.cx, sL, sR) + (i - (n-1)/2) * sSpread + (adj.ax ?? 0), sL, sR)
                  const midY = (src.cy + node.cy) / 2 + (i - (n-1)/2) * 6 + (adj.off ?? 0)
                  const d = `M ${tap} ${src.cy} L ${tap} ${midY} L ${eTap} ${midY} L ${eTap} ${node.cy}`
                  const toNode = c.daya > 0   // keluar dari GI → mengalir ke lokasi luar
                  // panah masuk ke sink (rel luar bila keluar, rel sumber bila masuk)
                  const aX = toNode ? eTap : tap
                  const aY = toNode ? node.cy : src.cy
                  const adir = Math.sign(aY - midY) || 1
                  const aPts = `${aX},${aY - adir*2} ${aX-4.5},${aY - adir*11} ${aX+4.5},${aY - adir*11}`
                  const label = `${c.daya > 0 ? '+' : ''}${c.daya.toFixed(0)}MW · ${c.arus.toFixed(0)}A · ${c.persen.toFixed(0)}%`
                  const lw = label.length * 4.2 + 8
                  const mx = (tap + eTap) / 2
                  return (
                    <g key={c.bayName} onDoubleClick={() => openExtConnModal(c)} style={{ cursor: 'pointer' }}>
                      <path d={d} stroke={col} strokeWidth={1.6} fill="none" strokeLinejoin="round" strokeDasharray="5 3" />
                      {/* area double-klik untuk sambung ke GI (dimatikan saat edit agar tak menghalangi seret) */}
                      <path d={d} stroke="transparent" strokeWidth={16} fill="none" style={{ pointerEvents: editing ? 'none' : 'auto' }} />
                      <path d={d} fill="none" stroke="#ffffff" strokeWidth={1.6} strokeDasharray="8 12" strokeLinecap="round" opacity={1} style={{ pointerEvents: 'none' }}>
                        <animate attributeName="stroke-dashoffset" from="0" to={toNode ? '-40' : '40'} dur="0.9s" repeatCount="indefinite" />
                      </path>
                      <rect x={tap-2} y={src.cy-2} width={4} height={4} fill={col} />
                      <rect x={eTap-2} y={node.cy-2} width={4} height={4} fill={col} />
                      <polygon points={aPts} fill={col} />
                      <rect x={mx - lw/2} y={midY - 7} width={lw} height={14} rx={3} fill="white" stroke={col} strokeWidth={0.4} opacity={0.95} />
                      <text x={mx} y={midY + 3} textAnchor="middle" fontSize={6.5} fontWeight="700" fill={col}>{label}</text>
                      {/* Nama line di sisi sumber — seragam dgn line lokasi (Ke/Dari) */}
                      {branchLabel(lineName(c.gi + '|' + c.bayName, c.bayName), c.daya, tap, src.cy, midY)}
                      {/* area seret (mode edit): stub sumber/luar = geser kiri-kanan; mendatar = geser atas-bawah */}
                      {editing && <>
                        <line x1={tap} y1={src.cy} x2={tap} y2={midY} stroke="transparent" strokeWidth={22}
                          style={{ cursor: 'ew-resize' }}
                          onPointerDown={e => beginDrag(e, { kind: 'tapA', id: lnId, v0: adj.ax ?? 0, v1: 0 })} />
                        <line x1={eTap} y1={node.cy} x2={eTap} y2={midY} stroke="transparent" strokeWidth={22}
                          style={{ cursor: 'ew-resize' }}
                          onPointerDown={e => beginDrag(e, { kind: 'tapB', id: lnId, v0: adj.bx ?? 0, v1: 0 })} />
                        <line x1={tap} y1={midY} x2={eTap} y2={midY} stroke="transparent" strokeWidth={22}
                          style={{ cursor: 'ns-resize' }}
                          onPointerDown={e => beginDrag(e, { kind: 'line', id: lnId, v0: adj.off ?? 0, v1: 0 })} />
                      </>}
                    </g>
                  )
                })}
                {/* Rel busbar luar — garis putus2 (luar) + nama di atas (drag = pindah · double-klik = ganti nama) */}
                <g onPointerDown={editing ? e => beginDrag(e, { kind: 'move', id: 'ext:' + g.destName, v0: node.cx, v1: node.cy }) : undefined}
                  onDoubleClick={() => renameExt(g.destName, g.label)}
                  style={{ cursor: editing ? 'grab' : 'pointer' }}>
                  <text x={node.cx} y={node.cy - 11} textAnchor="middle" fontSize={nameFs} fontWeight="800" fill="#475569">{g.label}</text>
                  <line x1={ex1} y1={node.cy} x2={ex2} y2={node.cy} stroke={busColor} strokeWidth={6} strokeLinecap="round" strokeDasharray="7 3" />
                  {/* Mode edit: pita seret (pindah) + handle panjangkan ujung (area tangkap besar) */}
                  {editing && <>
                    <rect x={ex1} y={node.cy - 8} width={nw} height={16} fill="transparent" style={{ cursor: 'grab' }}
                      onPointerDown={e => beginDrag(e, { kind: 'move', id: 'ext:' + g.destName, v0: node.cx, v1: node.cy })} />
                    <rect x={ex2 - 8} y={node.cy - 14} width={30} height={28} fill="transparent" style={{ cursor: 'ew-resize' }}
                      onPointerDown={e => beginDrag(e, { kind: 'resize', id: 'ext:' + g.destName, v0: g.w, v1: 0 })} />
                    <rect x={ex2 - 5} y={node.cy - 6} width={12} height={12} rx={2} fill="white" stroke={busColor} strokeWidth={1.5} style={{ pointerEvents: 'none' }} />
                  </>}
                </g>
              </g>
            )
          })}

          {/* ── Overlay handle seret line internal (paling atas agar tak tertutup rel/eksternal) ── */}
          {editing && internal.map(conn => {
            const geo = lineGeom(conn); if (!geo) return null
            const { A, B, tA, tB, midY, adj } = geo
            const gapA = Math.sign(midY - A.cy) * 10   // sisakan celah di rel agar rel tetap bisa diseret
            const gapB = Math.sign(midY - B.cy) * 10
            return (
              <g key={'lh:' + conn.key}>
                <line x1={tA} y1={A.cy + gapA} x2={tA} y2={midY} stroke="transparent" strokeWidth={24}
                  style={{ cursor: 'ew-resize' }}
                  onPointerDown={e => beginDrag(e, { kind: 'tapA', id: 'ln:' + conn.key, v0: adj.ax ?? 0, v1: 0 })} />
                <line x1={tB} y1={B.cy + gapB} x2={tB} y2={midY} stroke="transparent" strokeWidth={24}
                  style={{ cursor: 'ew-resize' }}
                  onPointerDown={e => beginDrag(e, { kind: 'tapB', id: 'ln:' + conn.key, v0: adj.bx ?? 0, v1: 0 })} />
                <line x1={tA} y1={midY} x2={tB} y2={midY} stroke="transparent" strokeWidth={24}
                  style={{ cursor: 'ns-resize' }}
                  onPointerDown={e => beginDrag(e, { kind: 'line', id: 'ln:' + conn.key, v0: adj.off ?? 0, v1: 0 })} />
              </g>
            )
          })}
        </svg>
      </div>

      {/* Modal: benarkan pasangan line (double-klik) */}
      {pairModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setPairModal(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-pln-blue" />
              <h3 className="text-sm font-bold text-gray-800">Benarkan Pasangan Line</h3>
            </div>
            <p className="text-[11px] text-gray-500 -mt-1">
              Tentukan GI tujuan tiap bay pada line ini. Pilih <b>Otomatis</b> untuk kembali ke deteksi otomatis,
              atau <b>Sembunyikan</b> bila line tidak seharusnya ada.
            </p>
            <div className="rounded-xl border border-pln-border p-3 space-y-1.5">
              <label className="text-xs font-semibold text-gray-700">Nama line (opsional)</label>
              <input value={pairName} onChange={e => setPairName(e.target.value)}
                placeholder="Kosongkan untuk otomatis…"
                className="w-full rounded-lg border border-pln-border px-2 py-1.5 text-sm focus:border-pln-blue outline-none" />
            </div>
            {[pairModal.sideA, pairModal.sideB].filter((s): s is SideRead => !!s).map(side => {
              const k = `${side.gi}|${side.name}`
              const current = side.gi === pairModal.giA ? pairModal.giB : pairModal.giA
              return (
                <div key={k} className="rounded-xl border border-pln-border p-3 space-y-1.5">
                  <p className="text-xs font-semibold text-gray-700">{side.gi}</p>
                  <p className="text-[11px] text-gray-500">Bay: <span className="font-medium text-gray-700">{shortBay(side.name)}</span> · saat ini → {shortGi(current)}</p>
                  <select value={pairSel[k] ?? '__auto__'} onChange={e => setPairSel(s => ({ ...s, [k]: e.target.value }))}
                    className="w-full rounded-lg border border-pln-border px-2 py-1.5 text-sm focus:border-pln-blue outline-none">
                    <option value="__auto__">Otomatis (deteksi)</option>
                    <option value="">— Sembunyikan (tidak terhubung)</option>
                    {gis.filter(g => g.gi !== side.gi).map(g => <option key={g.gi} value={g.gi}>{g.gi}</option>)}
                  </select>
                </div>
              )
            })}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={savePairs}
                className="flex-1 h-9 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors">Simpan</button>
              <button type="button" onClick={() => setPairModal(null)}
                className="flex-1 h-9 rounded-xl border border-pln-border text-gray-600 text-sm font-semibold hover:bg-pln-surface transition-colors">Batal</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: sambungkan line luar ke GI terdaftar (double-klik line luar) */}
      {extConnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setExtConnModal(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-pln-blue" />
              <h3 className="text-sm font-bold text-gray-800">Sambungkan ke GI</h3>
            </div>
            <p className="text-[11px] text-gray-500 -mt-1">
              Line ini dianggap menuju lokasi luar. Pilih GI terdaftar untuk menyambungkannya,
              atau biarkan <b>kosong</b> agar tetap sebagai koneksi luar.
            </p>
            <div className="rounded-xl border border-pln-border p-3 space-y-1.5">
              <p className="text-xs font-semibold text-gray-700">{extConnModal.gi}</p>
              <p className="text-[11px] text-gray-500">Bay: <span className="font-medium text-gray-700">{shortBay(extConnModal.bayName)}</span> · saat ini → {extConnModal.destName} (luar)</p>
              <select value={extConnSel} onChange={e => setExtConnSel(e.target.value)}
                className="w-full rounded-lg border border-pln-border px-2 py-1.5 text-sm focus:border-pln-blue outline-none">
                <option value="">— Tetap koneksi luar</option>
                {gis.filter(g => g.gi !== extConnModal.gi).map(g => <option key={g.gi} value={g.gi}>{g.gi}</option>)}
              </select>
              <label className="text-xs font-semibold text-gray-700 pt-1 block">Nama line (opsional)</label>
              <input value={extConnName} onChange={e => setExtConnName(e.target.value)}
                placeholder="Kosongkan untuk otomatis…"
                className="w-full rounded-lg border border-pln-border px-2 py-1.5 text-sm focus:border-pln-blue outline-none" />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={saveExtConn}
                className="flex-1 h-9 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors">Simpan</button>
              <button type="button" onClick={() => setExtConnModal(null)}
                className="flex-1 h-9 rounded-xl border border-pln-border text-gray-600 text-sm font-semibold hover:bg-pln-surface transition-colors">Batal</button>
            </div>
          </div>
        </div>
      )}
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
  const [filterDate, setFilterDate] = useState('')   // '' = data terbaru
  const [view, setView] = useState<'flow' | 'sld'>('flow')
  const [sldMode, setSldMode] = useState<'pergi' | 'global'>('pergi')

  const fetch = useCallback(async () => {
    setLoading(true)
    try {
      setRecords(await fetchGlobalGis(filterDate || undefined))
      setLastFetch(new Date())
    } finally {
      setLoading(false)
    }
  }, [filterDate])

  useEffect(() => { fetch() }, [fetch])

  const giOptions = [...new Set(records.map(r => r.gi))].sort()

  const visible = records.filter(r => {
    if (lockedGis !== undefined && !lockedGis.includes(r.gi)) return false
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
        {/* Filter tanggal — kosong = data terbaru */}
        <div className="flex items-center gap-1">
          <input type="date" value={filterDate} max={new Date().toISOString().slice(0, 10)}
            onChange={e => setFilterDate(e.target.value)}
            title="Filter tanggal (kosong = data terbaru)"
            className="h-9 rounded-xl border border-pln-border px-2 text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-pln-blue/30" />
          {filterDate && (
            <button type="button" onClick={() => setFilterDate('')}
              className="h-9 px-2.5 rounded-xl border border-pln-border bg-white text-xs font-semibold text-gray-500 hover:text-pln-blue hover:border-pln-blue transition-colors"
              title="Kembali ke data terbaru">Terbaru</button>
          )}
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

      {/* Sub-toggle untuk SLD: Per GI vs Global */}
      {view === 'sld' && (
        <div className="flex rounded-xl border border-pln-border overflow-hidden bg-white w-fit">
          <button type="button" onClick={() => setSldMode('pergi')}
            className={`flex items-center gap-1.5 h-8 px-3 text-xs font-semibold transition-colors ${sldMode === 'pergi' ? 'bg-pln-blue text-white' : 'text-gray-500 hover:bg-pln-surface'}`}>
            Per GI
          </button>
          <button type="button" onClick={() => setSldMode('global')}
            className={`flex items-center gap-1.5 h-8 px-3 text-xs font-semibold transition-colors border-l border-pln-border ${sldMode === 'global' ? 'bg-pln-blue text-white' : 'text-gray-500 hover:bg-pln-surface'}`}>
            Global
          </button>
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
      ) : sldMode === 'global' ? (
        <GlobalSldDiagram gis={visible} />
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
