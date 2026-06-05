import { useState, useEffect, useCallback } from 'react'
import { RefreshCw, Zap, Clock, ArrowRight, ArrowLeft, ArrowDown, ArrowUp, Minus, MapPin } from 'lucide-react'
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

// ─── Main Page ────────────────────────────────────────────────────────────────

interface AliranDayaPageProps {
  lockedGis?: string[]
}

export function AliranDayaPage({ lockedGis }: AliranDayaPageProps) {
  const [records, setRecords] = useState<GiFlow[]>([])
  const [loading, setLoading] = useState(true)
  const [lastFetch, setLastFetch] = useState<Date | null>(null)
  const [filterGi, setFilterGi] = useState('')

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
        <div className="flex-1 min-w-48 max-w-72">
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
      <div className="flex flex-wrap gap-3 text-xs text-gray-500">
        <span className="flex items-center gap-1"><ArrowLeft className="h-3.5 w-3.5 text-sky-500" /> Daya masuk (negatif)</span>
        <span className="flex items-center gap-1"><ArrowRight className="h-3.5 w-3.5 text-orange-500" /> Daya keluar (positif)</span>
        <span className="flex items-center gap-1"><ArrowDown className="h-3.5 w-3.5 text-emerald-600" /> Trafo normal (HV→LV)</span>
        <span className="flex items-center gap-1"><ArrowUp className="h-3.5 w-3.5 text-purple-500" /> Trafo reverse (LV→HV)</span>
      </div>

      {/* Grid */}
      {loading && records.length === 0 ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-3 text-pln-blue" />
          Memuat data aliran daya...
        </div>
      ) : visible.length === 0 ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          Belum ada data jurnal beban.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map(gi => <GiFlowCard key={gi.id} gi={gi} />)}
        </div>
      )}

      {/* Info footer */}
      <p className="text-[10px] text-gray-300 text-center">
        Data berdasarkan jurnal beban terakhir per GI · Tanda + = daya keluar dari busbar · Tanda − = daya masuk ke busbar
      </p>
    </div>
  )
}
