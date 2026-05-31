import type { StatusLevel } from '../../types'
import type { ReportComputed } from './compute'
import { worstStatus, STATUS_LABEL } from './thresholds'

export interface RekapRow {
  gi: string
  entries: number
  penghantar: { nama: string; value: number; status: StatusLevel } | null
  trafo: { nama: string; value: number; status: StatusLevel } | null
  suhu: { nama: string; value: number; status: StatusLevel } | null
  teganganMin: number
  teganganMax: number
  teganganStatus: StatusLevel
  overall: StatusLevel
}

export interface RekapData {
  rows: RekapRow[]
  giCount: number
  totalEntries: number
  worst: StatusLevel
  topPenghantar: { gi: string; nama: string; value: number; status: StatusLevel }[]
  topTrafo: { gi: string; nama: string; value: number; status: StatusLevel }[]
}

export function computeRekap(items: { gi: string; computed: ReportComputed }[]): RekapData {
  const rows: RekapRow[] = items.map(({ gi, computed: c }) => {
    const p = c.penghantarStats[0] ?? null
    const t = c.trafoStats[0] ?? null
    const suhuTop = [...c.tempStats].sort((a, b) =>
      Math.max(b.otiMax, b.wtiHvMax, b.wtiLvMax) - Math.max(a.otiMax, a.wtiHvMax, a.wtiLvMax))[0] ?? null
    return {
      gi,
      entries: c.summary.totalRecords,
      penghantar: p ? { nama: p.nama, value: p.max, status: p.maxStatus } : null,
      trafo: t ? { nama: t.nama, value: t.max, status: t.maxStatus } : null,
      suhu: suhuTop ? { nama: suhuTop.nama, value: Math.max(suhuTop.otiMax, suhuTop.wtiHvMax, suhuTop.wtiLvMax), status: suhuTop.status } : null,
      teganganMin: c.summary.teganganMin,
      teganganMax: c.summary.teganganMax,
      teganganStatus: worstStatus(c.voltStats.map(v => v.status)),
      overall: c.summary.overallStatus,
    }
  })

  const topPenghantar = items
    .flatMap(({ gi, computed }) => computed.penghantarStats.map(s => ({ gi, nama: s.nama, value: s.max, status: s.maxStatus })))
    .sort((a, b) => b.value - a.value).slice(0, 5)
  const topTrafo = items
    .flatMap(({ gi, computed }) => computed.trafoStats.map(s => ({ gi, nama: s.nama, value: s.max, status: s.maxStatus })))
    .sort((a, b) => b.value - a.value).slice(0, 5)

  return {
    rows,
    giCount: items.length,
    totalEntries: rows.reduce((s, r) => s + r.entries, 0),
    worst: worstStatus(rows.map(r => r.overall)),
    topPenghantar, topTrafo,
  }
}

export function generateRekapNarrative(r: RekapData, scopeName: string): string[] {
  if (!r.giCount) return ['Tidak ada data jurnal beban pada periode ini.']
  const out: string[] = []
  out.push(`Rekap mencakup ${r.giCount} GI di ${scopeName} dengan total ${r.totalEntries} entri jurnal beban. Kondisi keseluruhan berstatus ${STATUS_LABEL[r.worst].toUpperCase()}.`)

  const perhatian = r.rows.filter(x => x.overall !== 'normal')
  if (perhatian.length) {
    out.push(`GI yang perlu perhatian: ${perhatian.map(x => `${x.gi} (${STATUS_LABEL[x.overall]})`).join(', ')}.`)
  } else {
    out.push('Seluruh GI berada dalam kondisi normal sepanjang periode.')
  }

  const tp = r.topPenghantar[0]
  if (tp) out.push(`Loading penghantar tertinggi lintas GI: ${tp.nama} di ${tp.gi} (${tp.value}%).`)
  const tt = r.topTrafo[0]
  if (tt) out.push(`Loading trafo tertinggi lintas GI: ${tt.nama} di ${tt.gi} (${tt.value}%).`)

  return out
}
