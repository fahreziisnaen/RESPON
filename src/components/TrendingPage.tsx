import { useState, useEffect, useMemo } from 'react'
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { format, parseISO, eachDayOfInterval, subDays, differenceInDays } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import {
  TrendingUp, Activity, Zap, Thermometer, Gauge,
  BarChart2, CalendarDays, Loader2, AlertCircle, MapPin, AlertTriangle, FileCheck2,
} from 'lucide-react'
import { SearchableSelect } from './ui/SearchableSelect'
import { authHeaders } from '../lib/gangguan-api'
import type { DataMaster, HistoryType } from '../types'

// ── Types ────────────────────────────────────────────────────
interface ActivityRow { type: string; tanggal: string; count: number }

interface BebanEntry {
  id: number; tanggal: string; waktu: string; sesi: 'pagi' | 'malam' | null
  busbar:     { nama: string; v1: number; v2: number; v3: number }[]
  penghantar: { nama: string; persen: number }[]
  trafo:      { nama: string; persen: number }[]
  suhuTrafo:  { nama: string; suhu1: number; suhu2: number; suhu3: number }[]
}

type BebanTab = 'busbar' | 'penghantar' | 'trafo' | 'suhu'
type MainTab  = 'aktivitas' | 'beban'

// ── Constants ────────────────────────────────────────────────
const TYPE_META: Record<string, { label: string; color: string }> = {
  deklarasi:         { label: 'Deklarasi ULTG',      color: '#EF4444' },
  laporan:           { label: 'Laporan Gangguan',     color: '#3B82F6' },
  manuver:           { label: 'Jurnal Manuver',       color: '#F59E0B' },
  jurnal_gangguan:   { label: 'Jurnal Gangguan GI',   color: '#DC2626' },
  laporan_beban:     { label: 'Jurnal Beban GI',      color: '#10B981' },
  laporan_pekerjaan: { label: 'Laporan Pekerjaan',    color: '#6366F1' },
  temuan:            { label: 'Temuan Anomali',       color: '#F97316' },
  briefing_pdkb:     { label: 'Briefing PDKB',        color: '#0284C7' },
}

const PALETTE = [
  '#005BAC', '#F59E0B', '#10B981', '#EF4444',
  '#8B5CF6', '#EC4899', '#06B6D4', '#84CC16',
]

const BEBAN_TABS: { id: BebanTab; label: string; labelShort: string; icon: React.ElementType; unit: string; color: string }[] = [
  { id: 'busbar',     label: 'Tegangan Busbar',  labelShort: 'Tegangan', icon: Zap,         unit: 'kV',  color: '#F59E0B' },
  { id: 'penghantar', label: 'Beban Penghantar', labelShort: 'Penghantar', icon: Activity,  unit: '%',   color: '#005BAC' },
  { id: 'trafo',      label: 'Beban Trafo',      labelShort: 'Trafo',    icon: Gauge,       unit: '%',   color: '#8B5CF6' },
  { id: 'suhu',       label: 'Suhu Trafo',       labelShort: 'Suhu',     icon: Thermometer, unit: '°C',  color: '#EF4444' },
]

const RANGE_PRESETS = [
  { days: 7,  label: '1 Minggu' },
  { days: 30, label: '1 Bulan'  },
]

function todayIso() { return format(new Date(), 'yyyy-MM-dd') }
function fromIso(days: number) { return format(subDays(new Date(), days - 1), 'yyyy-MM-dd') }

// ── Helpers ──────────────────────────────────────────────────
function fmtDate(iso: string, dayCount: number) {
  try {
    const d = parseISO(iso)
    return dayCount > 14
      ? format(d, 'd MMM', { locale: idLocale })
      : format(d, 'EEE d/M', { locale: idLocale })
  } catch { return iso }
}

function avgV(b: { v1: number; v2: number; v3: number }) {
  const vals = [b.v1, b.v2, b.v3].filter(v => v > 0)
  return vals.length ? +(vals.reduce((a, c) => a + c, 0) / vals.length).toFixed(2) : null
}

function safeNum(n: number) { return n > 0 ? n : null }

function allDates(from: string, to: string) {
  try {
    return eachDayOfInterval({ start: parseISO(from), end: parseISO(to) })
      .map(d => format(d, 'yyyy-MM-dd'))
  } catch { return [] }
}

// ── Custom Tooltip ────────────────────────────────────────────
function BebanTooltip({ active, payload, label, unit }: {
  active?: boolean; payload?: { name: string; value: number; color: string; strokeDasharray?: string }[];
  label?: string; unit: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white border border-pln-border rounded-xl shadow-card-md px-4 py-3 text-xs space-y-1.5 min-w-[160px]">
      <p className="font-bold text-gray-800 mb-2 border-b border-pln-border pb-1.5">{label}</p>
      {payload.map(p => p.value != null && (
        <div key={p.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-gray-600 truncate max-w-[110px]">
            <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="font-semibold text-gray-900">{p.value} {unit}</span>
        </div>
      ))}
    </div>
  )
}

function ActivityTooltip({ active, payload, label }: {
  active?: boolean; payload?: { name: string; value: number; fill: string }[]; label?: string
}) {
  if (!active || !payload?.length) return null
  const total = payload.reduce((s, p) => s + (p.value || 0), 0)
  return (
    <div className="bg-white border border-pln-border rounded-xl shadow-card-md px-4 py-3 text-xs space-y-1.5 min-w-[180px]">
      <p className="font-bold text-gray-800 mb-2 border-b border-pln-border pb-1.5">{label}</p>
      {payload.filter(p => p.value > 0).map(p => (
        <div key={p.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-gray-600">
            <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ background: p.fill }} />
            {p.name}
          </span>
          <span className="font-semibold text-gray-900">{p.value}</span>
        </div>
      ))}
      <div className="flex items-center justify-between border-t border-pln-border pt-1.5 mt-1.5">
        <span className="font-semibold text-gray-600">Total</span>
        <span className="font-bold text-gray-900">{total}</span>
      </div>
    </div>
  )
}

// ── Empty / Loading States ────────────────────────────────────
function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-52 text-center gap-2">
      <AlertCircle className="h-8 w-8 text-gray-200" />
      <p className="text-sm text-gray-400">{message}</p>
    </div>
  )
}

function ChartLoading() {
  return (
    <div className="flex items-center justify-center h-52 gap-2 text-gray-400">
      <Loader2 className="h-5 w-5 animate-spin" />
      <span className="text-sm">Memuat data...</span>
    </div>
  )
}

// ── Stat Card ─────────────────────────────────────────────────
function StatCard({ label, value, color, icon: Icon }: {
  label: string; value: number; color: string; icon: React.ElementType
}) {
  return (
    <div className="bg-white rounded-2xl border border-pln-border shadow-card p-4 flex items-center gap-3">
      <div className="h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0"
        style={{ background: `${color}18` }}>
        <Icon className="h-5 w-5" style={{ color }} />
      </div>
      <div className="min-w-0">
        <p className="text-xl font-extrabold text-gray-900 leading-none">{value}</p>
        <p className="text-xs text-gray-500 mt-0.5 truncate">{label}</p>
      </div>
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────
interface TrendingPageProps {
  dataMaster: DataMaster
  lockedGis?: string[]
  allowAllInScope?: boolean
  allowedActivityTypes?: HistoryType[]
  hideBebanTab?: boolean
}

export function TrendingPage({
  dataMaster,
  lockedGis,
  allowAllInScope = false,
  allowedActivityTypes,
  hideBebanTab = false,
}: TrendingPageProps) {
  const [dateFrom, setDateFrom] = useState(() => fromIso(7))
  const [dateTo,   setDateTo]   = useState(() => todayIso())
  const [mainTab, setMainTab]   = useState<MainTab>('aktivitas')
  const [bebanTab, setBebanTab] = useState<BebanTab>('busbar')

  const activeTypeEntries = useMemo(() => {
    return Object.entries(TYPE_META).filter(([type]) =>
      allowedActivityTypes
        ? allowedActivityTypes.includes(type as HistoryType)
        : type !== 'briefing_pdkb' && type !== 'temuan',
    )
  }, [allowedActivityTypes])

  // GI: locked (admin_gi / admin_ultg / admin_pdkb) or all (superadmin)
  const giOptions = lockedGis ?? dataMaster.lokasi
  const showAllOpt = !lockedGis || allowAllInScope
  const [selectedGi, setSelectedGi] = useState<string>(showAllOpt ? '' : (giOptions[0] ?? ''))

  const dayCount = useMemo(() => {
    try { return differenceInDays(parseISO(dateTo), parseISO(dateFrom)) + 1 }
    catch { return 7 }
  }, [dateFrom, dateTo])

  // ── Fetch: Activity ──
  const [activityRows, setActivityRows] = useState<ActivityRow[]>([])
  const [activityLoading, setActivityLoading] = useState(false)

  useEffect(() => {
    setActivityLoading(true)
    const qs = new URLSearchParams({ from: dateFrom, to: dateTo })
    if (selectedGi) qs.set('gi', selectedGi)
    fetch(`/api/trending/activity?${qs}`, { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then((d: ActivityRow[]) => setActivityRows(d))
      .catch(() => setActivityRows([]))
      .finally(() => setActivityLoading(false))
  }, [dateFrom, dateTo, selectedGi])

  // ── Fetch: Beban ──
  const [bebanRecords, setBebanRecords] = useState<BebanEntry[]>([])
  const [bebanLoading, setBebanLoading] = useState(false)

  useEffect(() => {
    if (!selectedGi || hideBebanTab) return
    setBebanLoading(true)
    const qs = new URLSearchParams({ from: dateFrom, to: dateTo, gi: selectedGi })
    fetch(`/api/trending/beban?${qs}`, { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then((d: BebanEntry[]) => setBebanRecords(d))
      .catch(() => setBebanRecords([]))
      .finally(() => setBebanLoading(false))
  }, [dateFrom, dateTo, selectedGi, hideBebanTab])

  // ── Chart data: Activity ──
  const dates = useMemo(() => allDates(dateFrom, dateTo), [dateFrom, dateTo])

  const activityChartData = useMemo(() => {
    const countMap: Record<string, Record<string, number>> = {}
    for (const row of activityRows) {
      if (!countMap[row.tanggal]) countMap[row.tanggal] = {}
      countMap[row.tanggal][row.type] = Number(row.count)
    }
    return dates.map(d => {
      const entry: Record<string, string | number> = { date: fmtDate(d, dayCount) }
      for (const [type, meta] of activeTypeEntries) {
        entry[meta.label] = countMap[d]?.[type] ?? 0
      }
      return entry
    })
  }, [activityRows, dates, dayCount, activeTypeEntries])

  const activeTypeSet = useMemo(() => new Set(activeTypeEntries.map(([t]) => t)), [activeTypeEntries])

  const activityTotals = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const row of activityRows) {
      if (!activeTypeSet.has(row.type)) continue
      totals[row.type] = (totals[row.type] ?? 0) + Number(row.count)
    }
    return totals
  }, [activityRows, activeTypeSet])

  const totalAll = Object.values(activityTotals).reduce((s, v) => s + v, 0)

  // ── Chart data: Beban ──
  const bebanChartData = useMemo(() => {
    const pagiRecords  = bebanRecords.filter(r => r.sesi === 'pagi')
    const malamRecords = bebanRecords.filter(r => r.sesi === 'malam')

    const getRecord = (list: BebanEntry[], tanggal: string) =>
      list.find(r => r.tanggal === tanggal)

    if (bebanTab === 'busbar') {
      const names = [...new Set(bebanRecords.flatMap(r => r.busbar.map(b => b.nama).filter(Boolean)))]
      return {
        data: dates.map(d => {
          const p = getRecord(pagiRecords, d)
          const m = getRecord(malamRecords, d)
          const entry: Record<string, string | number | null> = { date: fmtDate(d, dayCount) }
          for (const n of names) {
            entry[`${n} (Pagi)`]  = p ? avgV(p.busbar.find(b => b.nama === n) ?? { v1:0,v2:0,v3:0 }) : null
            entry[`${n} (Malam)`] = m ? avgV(m.busbar.find(b => b.nama === n) ?? { v1:0,v2:0,v3:0 }) : null
          }
          return entry
        }),
        keys: names.flatMap(n => [`${n} (Pagi)`, `${n} (Malam)`]),
      }
    }

    if (bebanTab === 'penghantar') {
      const names = [...new Set(bebanRecords.flatMap(r => r.penghantar.map(p => p.nama).filter(Boolean)))]
      return {
        data: dates.map(d => {
          const p = getRecord(pagiRecords, d)
          const m = getRecord(malamRecords, d)
          const entry: Record<string, string | number | null> = { date: fmtDate(d, dayCount) }
          for (const n of names) {
            entry[`${n} (Pagi)`]  = p ? safeNum(p.penghantar.find(x => x.nama === n)?.persen ?? 0) : null
            entry[`${n} (Malam)`] = m ? safeNum(m.penghantar.find(x => x.nama === n)?.persen ?? 0) : null
          }
          return entry
        }),
        keys: names.flatMap(n => [`${n} (Pagi)`, `${n} (Malam)`]),
      }
    }

    if (bebanTab === 'trafo') {
      const names = [...new Set(bebanRecords.flatMap(r => r.trafo.map(t => t.nama).filter(Boolean)))]
      return {
        data: dates.map(d => {
          const p = getRecord(pagiRecords, d)
          const m = getRecord(malamRecords, d)
          const entry: Record<string, string | number | null> = { date: fmtDate(d, dayCount) }
          for (const n of names) {
            entry[`${n} (Pagi)`]  = p ? safeNum(p.trafo.find(x => x.nama === n)?.persen ?? 0) : null
            entry[`${n} (Malam)`] = m ? safeNum(m.trafo.find(x => x.nama === n)?.persen ?? 0) : null
          }
          return entry
        }),
        keys: names.flatMap(n => [`${n} (Pagi)`, `${n} (Malam)`]),
      }
    }

    // suhu
    const names = [...new Set(bebanRecords.flatMap(r => r.suhuTrafo.map(s => s.nama).filter(Boolean)))]
    const suhuKeys = ['OTI', 'WTI HV', 'WTI LV'] as const
    return {
      data: dates.map(d => {
        const p = getRecord(pagiRecords, d)
        const m = getRecord(malamRecords, d)
        const entry: Record<string, string | number | null> = { date: fmtDate(d, dayCount) }
        for (const n of names) {
          const pi = p?.suhuTrafo.find(x => x.nama === n)
          const mi = m?.suhuTrafo.find(x => x.nama === n)
          const [k1, k2, k3] = ['suhu1', 'suhu2', 'suhu3'] as const
          entry[`${n} OTI (P)`]    = pi ? safeNum(pi[k1]) : null
          entry[`${n} OTI (M)`]    = mi ? safeNum(mi[k1]) : null
          entry[`${n} WTI HV (P)`] = pi ? safeNum(pi[k2]) : null
          entry[`${n} WTI HV (M)`] = mi ? safeNum(mi[k2]) : null
          entry[`${n} WTI LV (P)`] = pi ? safeNum(pi[k3]) : null
          entry[`${n} WTI LV (M)`] = mi ? safeNum(mi[k3]) : null
        }
        return entry
      }),
      keys: names.flatMap(n => suhuKeys.flatMap(k => [`${n} ${k} (P)`, `${n} ${k} (M)`])),
    }
  }, [bebanRecords, bebanTab, dates, dayCount])

  const currentBebanTab = BEBAN_TABS.find(t => t.id === bebanTab)!

  // ── Icons for activity stat cards ──
  const TYPE_ICONS: Record<string, React.ElementType> = {
    deklarasi: AlertCircle, laporan: BarChart2, manuver: Zap,
    jurnal_gangguan: Activity, laporan_beban: Gauge, laporan_pekerjaan: TrendingUp,
    temuan: AlertTriangle, briefing_pdkb: FileCheck2,
  }

  // Y-axis width based on unit
  const yAxisWidth = currentBebanTab.unit === 'kV' ? 54 : currentBebanTab.unit === '°C' ? 44 : 38

  return (
    <div className="max-w-6xl mx-auto space-y-4">

      {/* ── Header Controls ─────────────────────────────────── */}
      <div className="space-y-2">
        {/* Row 1: tabs + range presets */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Main tabs */}
          {!hideBebanTab && (
            <div className="flex bg-white border border-pln-border rounded-xl p-1 gap-1">
              {([['aktivitas', BarChart2, 'Aktivitas'], ['beban', Gauge, 'Beban GI']] as const).map(([id, Icon, label]) => (
                <button key={id} type="button"
                  onClick={() => setMainTab(id)}
                  className={[
                    'flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all duration-150',
                    mainTab === id
                      ? 'bg-pln-blue text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-800',
                  ].join(' ')}>
                  <Icon className="h-3.5 w-3.5" />{label}
                </button>
              ))}
            </div>
          )}

          {/* Range presets */}
          <div className="flex bg-white border border-pln-border rounded-xl p-1 gap-1">
            {RANGE_PRESETS.map(p => {
              const isActive = dateFrom === fromIso(p.days) && dateTo === todayIso()
              return (
                <button key={p.days} type="button"
                  onClick={() => { setDateFrom(fromIso(p.days)); setDateTo(todayIso()) }}
                  className={[
                    'flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all duration-150',
                    isActive ? 'bg-pln-navy text-white shadow-sm' : 'text-gray-500 hover:text-gray-800',
                  ].join(' ')}>
                  <CalendarDays className="h-3.5 w-3.5" />{p.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Row 2: date range pickers */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-gray-500 font-medium flex-shrink-0">Periode :</span>
          <div className="flex items-center gap-1.5">
            <input type="date" value={dateFrom} max={dateTo}
              onChange={e => setDateFrom(e.target.value)}
              className="h-8 rounded-xl border border-pln-border px-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors" />
            <span className="text-xs text-gray-400">—</span>
            <input type="date" value={dateTo} min={dateFrom} max={todayIso()}
              onChange={e => setDateTo(e.target.value)}
              className="h-8 rounded-xl border border-pln-border px-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors" />
          </div>
          <span className="text-xs text-gray-400">({dayCount} hari)</span>
        </div>

        {/* Row 3: GI filter — full width on mobile */}
        <div className="flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
          {lockedGis?.length === 1 ? (
            <span className="text-sm font-semibold text-gray-700">{lockedGis[0]}</span>
          ) : (
            <div className="flex-1 max-w-xs">
              <SearchableSelect
                value={selectedGi}
                onChange={setSelectedGi}
                options={[
                  ...(showAllOpt ? [{ value: '', label: allowAllInScope ? (hideBebanTab ? '— Semua GI UPT —' : '— Semua GI ULTG —') : '— Semua GI —' }] : []),
                  ...giOptions.map(g => ({ value: g, label: g })),
                ]}
                placeholder="Pilih GI..."
                className="!h-9"
              />
            </div>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════ */}
      {/* AKTIVITAS TAB                                         */}
      {/* ══════════════════════════════════════════════════════ */}
      {mainTab === 'aktivitas' && (
        <div className="space-y-4">

          {/* Stat summary cards */}
          <div className={`grid grid-cols-2 sm:grid-cols-3 ${activeTypeEntries.length <= 3 ? 'xl:grid-cols-3' : 'xl:grid-cols-6'} gap-3`}>
            {activeTypeEntries.map(([type, meta]) => (
              <StatCard
                key={type}
                label={meta.label}
                value={activityTotals[type] ?? 0}
                color={meta.color}
                icon={TYPE_ICONS[type] ?? Activity}
              />
            ))}
          </div>

          {/* Total badge */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-start gap-2 bg-pln-navy text-white rounded-xl px-4 py-2 text-xs sm:text-sm font-bold">
              <TrendingUp className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>Total {totalAll} aktivitas dalam {dayCount} hari terakhir</span>
            </div>
          </div>

          {/* Bar chart */}
          <div className="card-section">
            <div className="card-section-header">
              <div className="section-dot bg-blue-50">
                <BarChart2 className="h-3.5 w-3.5 text-pln-blue" />
              </div>
              <span className="text-sm font-semibold text-gray-700">Aktivitas Harian</span>
            </div>
            <div className="card-section-body">
              {activityLoading ? <ChartLoading /> : activityRows.length === 0 ? (
                <ChartEmpty message="Belum ada aktivitas dalam periode ini" />
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={activityChartData} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}
                    barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#9CA3AF' }}
                      tickLine={false} axisLine={false} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 10, fill: '#9CA3AF' }} tickLine={false} axisLine={false}
                      allowDecimals={false} width={24} />
                    <Tooltip content={<ActivityTooltip />} cursor={{ fill: '#F3F4F6', radius: 6 }} />
                    <Legend iconType="circle" iconSize={7}
                      wrapperStyle={{ fontSize: 10, paddingTop: 12 }} />
                    {activeTypeEntries.map(([type, meta], idx) => (
                      <Bar key={type} dataKey={meta.label} stackId="a"
                        fill={meta.color} radius={idx === activeTypeEntries.length - 1 ? [4,4,0,0] : [0,0,0,0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Per-type breakdown cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {activeTypeEntries.filter(([type]) => activityTotals[type] > 0).map(([type, meta]) => {
              const typeRows = activityRows.filter(r => r.type === type)
              const maxCount = Math.max(...typeRows.map(r => Number(r.count)), 1)
              return (
                <div key={type} className="bg-white rounded-2xl border border-pln-border shadow-card p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="h-2 w-2 rounded-full flex-shrink-0" style={{ background: meta.color }} />
                    <p className="text-xs font-bold text-gray-700">{meta.label}</p>
                    <span className="ml-auto text-lg font-extrabold" style={{ color: meta.color }}>
                      {activityTotals[type]}
                    </span>
                  </div>
                  <div className="flex items-end gap-0.5 h-12">
                    {dates.map(d => {
                      const row = typeRows.find(r => r.tanggal === d)
                      const h = row ? Math.max((Number(row.count) / maxCount) * 100, 8) : 0
                      return (
                        <div key={d} className="flex-1 flex items-end" title={`${fmtDate(d, dayCount)}: ${row?.count ?? 0}`}>
                          <div className="w-full rounded-sm transition-all duration-300"
                            style={{ height: `${h}%`, background: h > 0 ? meta.color : '#F3F4F6', opacity: h > 0 ? 0.85 : 1 }} />
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* BEBAN GI TAB                                          */}
      {/* ══════════════════════════════════════════════════════ */}
      {mainTab === 'beban' && (
        <div className="space-y-4">

          {!selectedGi && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-700 font-medium flex items-center gap-2">
              <MapPin className="h-4 w-4 flex-shrink-0" />
              Pilih GI terlebih dahulu untuk melihat tren beban.
            </div>
          )}

          {/* Beban sub-tabs */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            {BEBAN_TABS.map(tab => {
              const Icon = tab.icon
              return (
                <button key={tab.id} type="button"
                  onClick={() => setBebanTab(tab.id)}
                  className={[
                    'flex items-center justify-center sm:justify-start gap-2 h-9 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-all duration-150',
                    bebanTab === tab.id
                      ? 'text-white border-transparent shadow-sm'
                      : 'bg-white text-gray-600 border-pln-border hover:border-gray-300',
                  ].join(' ')}
                  style={bebanTab === tab.id ? { background: tab.color, borderColor: tab.color } : {}}>
                  <Icon className="h-3.5 w-3.5 flex-shrink-0" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.labelShort}</span>
                </button>
              )
            })}
          </div>

          {/* Legend for pagi/malam */}
          <div className="flex items-center gap-5 px-1">
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <svg width="24" height="4"><line x1="0" y1="2" x2="24" y2="2" stroke="#6B7280" strokeWidth="2"/></svg>
              Pagi (10.00)
            </div>
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <svg width="24" height="4"><line x1="0" y1="2" x2="24" y2="2" stroke="#6B7280" strokeWidth="2" strokeDasharray="4 2"/></svg>
              Malam (19.00)
            </div>
          </div>

          {/* Main line chart */}
          <div className="card-section">
            <div className="card-section-header">
              <div className="section-dot" style={{ background: `${currentBebanTab.color}18` }}>
                <currentBebanTab.icon className="h-3.5 w-3.5" style={{ color: currentBebanTab.color }} />
              </div>
              <span className="text-sm font-semibold text-gray-700">{currentBebanTab.label}</span>
              <span className="ml-auto text-xs text-gray-400 font-medium">({currentBebanTab.unit})</span>
            </div>
            <div className="card-section-body">
              {!selectedGi ? (
                <ChartEmpty message="Pilih GI untuk melihat data beban" />
              ) : bebanLoading ? <ChartLoading /> : bebanChartData.keys.length === 0 ? (
                <ChartEmpty message={`Belum ada data ${currentBebanTab.label.toLowerCase()} untuk ${selectedGi}`} />
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={bebanChartData.data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#9CA3AF' }}
                      tickLine={false} axisLine={false} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 10, fill: '#9CA3AF' }} tickLine={false} axisLine={false}
                      width={yAxisWidth}
                      tickFormatter={v => `${v}${currentBebanTab.unit}`} />
                    <Tooltip content={<BebanTooltip unit={currentBebanTab.unit} />} />
                    <Legend iconSize={7} wrapperStyle={{ fontSize: 10, paddingTop: 12 }}
                      formatter={(value: string) => (
                        <span style={{ color: '#6B7280' }}>{value}</span>
                      )} />
                    {bebanChartData.keys.map((key, i) => {
                      const isMalam = key.endsWith('(Malam)') || key.endsWith('(M)')
                      const colorIdx = Math.floor(i / 2) % PALETTE.length
                      return (
                        <Line
                          key={key}
                          type="monotone"
                          dataKey={key}
                          stroke={PALETTE[colorIdx]}
                          strokeWidth={isMalam ? 1.5 : 2}
                          strokeDasharray={isMalam ? '5 3' : undefined}
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 0 }}
                          connectNulls={false}
                        />
                      )
                    })}
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Per-item mini cards */}
          {!bebanLoading && selectedGi && bebanChartData.keys.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {(() => {
                const uniqueItems = [...new Set(
                  bebanChartData.keys.map(k => k.replace(/ \((Pagi|Malam|P|M)\)$/, '').trim())
                )]
                return uniqueItems.map((nama, i) => {
                  const colorIdx = i % PALETTE.length
                  // get latest non-null value for pagi and malam
                  const latestData = [...bebanChartData.data].reverse()
                  const pagiKey   = bebanChartData.keys.find(k => k.startsWith(nama) && (k.endsWith('(Pagi)') || k.endsWith('(P)')))
                  const malamKey  = bebanChartData.keys.find(k => k.startsWith(nama) && (k.endsWith('(Malam)') || k.endsWith('(M)')))
                  const pagiVal   = pagiKey  ? latestData.find(d => d[pagiKey]  != null)?.[pagiKey]  : null
                  const malamVal  = malamKey ? latestData.find(d => d[malamKey] != null)?.[malamKey] : null
                  return (
                    <div key={nama} className="bg-white rounded-2xl border border-pln-border shadow-card p-4">
                      <div className="flex items-center gap-2 mb-3">
                        <div className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ background: PALETTE[colorIdx] }} />
                        <p className="text-xs font-semibold text-gray-700 truncate" title={nama}>{nama}</p>
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-gray-400">Pagi</span>
                          <span className="font-bold text-gray-900">
                            {pagiVal != null ? `${pagiVal} ${currentBebanTab.unit}` : '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-gray-400">Malam</span>
                          <span className="font-bold text-gray-900">
                            {malamVal != null ? `${malamVal} ${currentBebanTab.unit}` : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
