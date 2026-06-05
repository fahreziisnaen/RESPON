import type { ReportBebanRecord, StatusLevel, ReportThresholds } from '../../types'
import {
  DEFAULT_THRESHOLDS, classifyPenghantar, classifyTrafo, classifyKapasitor, isKapasitor,
  classifyOti, classifyWti, classifyTegangan, extractNominalKv, worstStatus,
} from './thresholds'

export interface EquipStat {
  nama: string
  max: number; min: number; avg: number
  dayaAtMax: number  // MW saat beban % tertinggi
  maxStatus: StatusLevel
  trendPct: number   // perubahan rata-rata paruh-akhir vs paruh-awal (%)
}
export interface VoltStat {
  nama: string
  max: number; min: number; avg: number   // kV (rata-rata fasa)
  status: StatusLevel
}
export interface TempStat {
  nama: string
  otiMax: number; wtiHvMax: number; wtiLvMax: number
  status: StatusLevel
}
export interface SeriesPoint { tanggal: string; [key: string]: number | string | null }
export interface ChartSeries { keys: string[]; data: SeriesPoint[] }

export interface ReportSummary {
  totalRecords: number
  loadingPenghantarTertinggi: { nama: string; value: number } | null
  loadingTrafoTertinggi: { nama: string; value: number } | null
  teganganMax: number
  teganganMin: number
  suhuTertinggi: { nama: string; value: number } | null
  bebanPenghantarAvg: number
  bebanTrafoAvg: number
  counts: { waspada: number; alarm: number; trip: number }
  overallStatus: StatusLevel
}

export interface ReportComputed {
  summary: ReportSummary
  penghantarStats: EquipStat[]
  anotherBayStats: EquipStat[]
  trafoStats: EquipStat[]
  voltStats: VoltStat[]
  tempStats: TempStat[]
  top5Penghantar: { nama: string; value: number }[]
  top5Trafo: { nama: string; value: number }[]
  penghantarSeries: ChartSeries
  anotherBaySeries: ChartSeries
  trafoSeries: ChartSeries
  suhuSeries: ChartSeries
  teganganSeries: ChartSeries
}

const avg = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d

/** trend: rata-rata paruh-kedua vs paruh-pertama (selisih %) */
function trend(values: number[]): number {
  if (values.length < 2) return 0
  const mid = Math.floor(values.length / 2)
  const a = avg(values.slice(0, mid))
  const b = avg(values.slice(mid))
  if (!a) return 0
  return round(((b - a) / a) * 100)
}

function uniqNames<T extends { nama: string }>(records: ReportBebanRecord[], pick: (r: ReportBebanRecord) => T[]): string[] {
  const s = new Set<string>()
  for (const r of records) for (const it of pick(r)) if (it.nama) s.add(it.nama)
  return [...s]
}

export function computeReport(
  records: ReportBebanRecord[],
  gi: string,
  thresholds: ReportThresholds = DEFAULT_THRESHOLDS,
): ReportComputed {
  const nominalKv = extractNominalKv(gi)
  const counts = { waspada: 0, alarm: 0, trip: 0 }
  const bump = (s: StatusLevel) => { if (s === 'waspada') counts.waspada++; else if (s === 'alarm') counts.alarm++; else if (s === 'trip') counts.trip++ }

  // ── Penghantar stats (hanya TL Bay — non-kapasitor) ──
  // Backward compat: record lama mungkin simpan kapasitor di penghantar[]; pisahkan di sini.
  const pNames = uniqNames(records, r => r.penghantar.filter(p => !isKapasitor(p.nama)))
  const penghantarStats: EquipStat[] = pNames.map(nama => {
    const items = records.flatMap(r => r.penghantar.filter(p => p.nama === nama && !isKapasitor(p.nama)))
    const vals = items.map(p => p.persen)
    const mx = vals.length ? Math.max(...vals) : 0
    const mxIdx = vals.indexOf(mx)
    const st = classifyPenghantar(mx, thresholds)
    vals.forEach(v => bump(classifyPenghantar(v, thresholds)))
    return { nama, max: round(mx), min: round(vals.length ? Math.min(...vals) : 0), avg: round(avg(vals)), dayaAtMax: mxIdx >= 0 ? round(items[mxIdx].daya, 2) : 0, maxStatus: st, trendPct: trend(vals) }
  }).sort((a, b) => b.max - a.max)

  // ── Another Bay stats (kapasitor + items dari anotherBay[]) ──
  // Gabungkan: anotherBay[] baru + kapasitor lama dari penghantar[] (backward compat)
  const abNames = uniqNames(records, r => [
    ...(r.anotherBay ?? []),
    ...r.penghantar.filter(p => isKapasitor(p.nama)),
  ])
  const anotherBayStats: EquipStat[] = abNames.map(nama => {
    const items = records.flatMap(r => [
      ...(r.anotherBay ?? []).filter(p => p.nama === nama),
      ...r.penghantar.filter(p => p.nama === nama && isKapasitor(p.nama)),
    ])
    const vals = items.map(p => p.persen)
    const mx = vals.length ? Math.max(...vals) : 0
    const mxIdx = vals.indexOf(mx)
    const st = classifyKapasitor(mx, thresholds)
    vals.forEach(v => bump(classifyKapasitor(v, thresholds)))
    return { nama, max: round(mx), min: round(vals.length ? Math.min(...vals) : 0), avg: round(avg(vals)), dayaAtMax: mxIdx >= 0 ? round(items[mxIdx].daya, 2) : 0, maxStatus: st, trendPct: trend(vals) }
  }).sort((a, b) => b.max - a.max)

  // ── Trafo stats ──
  const tNames = uniqNames(records, r => r.trafo)
  const trafoStats: EquipStat[] = tNames.map(nama => {
    const items = records.flatMap(r => r.trafo.filter(t => t.nama === nama))
    const vals = items.map(t => t.persen)
    const mx = vals.length ? Math.max(...vals) : 0
    const mxIdx = vals.indexOf(mx)
    const cls = isKapasitor(nama) ? classifyKapasitor : classifyTrafo
    const st = cls(mx, thresholds)
    vals.forEach(v => bump(cls(v, thresholds)))
    return { nama, max: round(mx), min: round(vals.length ? Math.min(...vals) : 0), avg: round(avg(vals)), dayaAtMax: mxIdx >= 0 ? round(items[mxIdx].daya, 2) : 0, maxStatus: st, trendPct: trend(vals) }
  }).sort((a, b) => b.max - a.max)

  // ── Tegangan (busbar) ──
  const bNames = uniqNames(records, r => r.busbar)
  const voltStats: VoltStat[] = bNames.map(nama => {
    const phaseAvgs = records.flatMap(r => r.busbar.filter(b => b.nama === nama).map(b => avg([b.v1, b.v2, b.v3].filter(x => x > 0))))
      .filter(x => x > 0)
    const mx = phaseAvgs.length ? Math.max(...phaseAvgs) : 0
    const mn = phaseAvgs.length ? Math.min(...phaseAvgs) : 0
    const av = avg(phaseAvgs)
    const st = worstStatus(phaseAvgs.map(v => classifyTegangan(v, nominalKv, thresholds)))
    phaseAvgs.forEach(v => bump(classifyTegangan(v, nominalKv, thresholds)))
    return { nama, max: round(mx), min: round(mn), avg: round(av), status: st }
  })

  // ── Suhu trafo ──
  const sNames = uniqNames(records, r => r.suhuTrafo)
  const tempStats: TempStat[] = sNames.map(nama => {
    const items = records.flatMap(r => r.suhuTrafo.filter(s => s.nama === nama))
    const otiMax = items.length ? Math.max(...items.map(i => i.oti)) : 0
    const hvMax  = items.length ? Math.max(...items.map(i => i.wtiHv)) : 0
    const lvMax  = items.length ? Math.max(...items.map(i => i.wtiLv)) : 0
    const st = worstStatus([classifyOti(otiMax, thresholds), classifyWti(hvMax, thresholds), classifyWti(lvMax, thresholds)])
    items.forEach(i => { bump(classifyOti(i.oti, thresholds)); bump(classifyWti(i.wtiHv, thresholds)); bump(classifyWti(i.wtiLv, thresholds)) })
    return { nama, otiMax: round(otiMax), wtiHvMax: round(hvMax), wtiLvMax: round(lvMax), status: st }
  })

  // ── Chart series (per tanggal, rata-rata harian) ──
  const dates = [...new Set(records.map(r => r.tanggal))].sort()
  const buildSeries = (names: string[], valOf: (r: ReportBebanRecord, nama: string) => number[]): ChartSeries => ({
    keys: names,
    data: dates.map(tgl => {
      const point: SeriesPoint = { tanggal: tgl }
      const dayRecs = records.filter(r => r.tanggal === tgl)
      for (const nama of names) {
        const vals = dayRecs.flatMap(r => valOf(r, nama)).filter(v => v > 0)
        point[nama] = vals.length ? round(avg(vals)) : null
      }
      return point
    }),
  })
  const penghantarSeries = buildSeries(pNames, (r, n) => r.penghantar.filter(p => p.nama === n && !isKapasitor(p.nama)).map(p => p.persen))
  const anotherBaySeries = buildSeries(abNames, (r, n) => [
    ...(r.anotherBay ?? []).filter(p => p.nama === n),
    ...r.penghantar.filter(p => p.nama === n && isKapasitor(p.nama)),
  ].map(p => p.persen))
  const trafoSeries      = buildSeries(tNames, (r, n) => r.trafo.filter(t => t.nama === n).map(t => t.persen))
  const suhuSeries       = buildSeries(sNames, (r, n) => r.suhuTrafo.filter(s => s.nama === n).map(s => s.oti))
  const teganganSeries   = buildSeries(bNames, (r, n) => r.busbar.filter(b => b.nama === n).map(b => avg([b.v1, b.v2, b.v3].filter(x => x > 0))))

  // ── Summary ──
  const allKv = voltStats.flatMap(v => [v.max, v.min]).filter(x => x > 0)
  const topP = penghantarStats[0] ?? null
  const topT = trafoStats[0] ?? null
  const topSuhu = [...tempStats].sort((a, b) => Math.max(b.otiMax, b.wtiHvMax, b.wtiLvMax) - Math.max(a.otiMax, a.wtiHvMax, a.wtiLvMax))[0]

  const overallStatus = worstStatus([
    ...penghantarStats.map(s => s.maxStatus),
    ...trafoStats.map(s => s.maxStatus),
    ...voltStats.map(s => s.status),
    ...tempStats.map(s => s.status),
  ])

  const summary: ReportSummary = {
    totalRecords: records.length,
    loadingPenghantarTertinggi: topP ? { nama: topP.nama, value: topP.max } : null,
    loadingTrafoTertinggi: topT ? { nama: topT.nama, value: topT.max } : null,
    teganganMax: allKv.length ? round(Math.max(...allKv)) : 0,
    teganganMin: allKv.length ? round(Math.min(...allKv)) : 0,
    suhuTertinggi: topSuhu ? { nama: topSuhu.nama, value: round(Math.max(topSuhu.otiMax, topSuhu.wtiHvMax, topSuhu.wtiLvMax)) } : null,
    bebanPenghantarAvg: round(avg(penghantarStats.map(s => s.avg))),
    bebanTrafoAvg: round(avg(trafoStats.map(s => s.avg))),
    counts,
    overallStatus,
  }

  return {
    summary, penghantarStats, anotherBayStats, trafoStats, voltStats, tempStats,
    top5Penghantar: penghantarStats.slice(0, 5).map(s => ({ nama: s.nama, value: s.max })),
    top5Trafo: trafoStats.slice(0, 5).map(s => ({ nama: s.nama, value: s.max })),
    penghantarSeries, anotherBaySeries, trafoSeries, suhuSeries, teganganSeries,
  }
}
