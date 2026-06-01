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

export function generateRekapRecommendations(r: RekapData): string[] {
  const recs: string[] = []

  const tripGi = r.rows.filter(x => x.overall === 'trip')
  if (tripGi.length) {
    recs.push(`GI dengan kondisi kritis (Overload/Trip): *${tripGi.map(x => x.gi).join(', ')}*. Lakukan evaluasi segera dan koordinasikan dengan dispatcher.`)
  }

  const alarmGi = r.rows.filter(x => x.overall === 'alarm')
  if (alarmGi.length) {
    recs.push(`GI dalam kondisi Siaga/Alarm: *${alarmGi.map(x => x.gi).join(', ')}*. Monitor ketat dan siapkan rencana antisipasi beban puncak.`)
  }

  const waspGi = r.rows.filter(x => x.overall === 'waspada')
  if (waspGi.length) {
    recs.push(`GI dalam kondisi Waspada: *${waspGi.map(x => x.gi).join(', ')}*. Tingkatkan frekuensi pemantauan.`)
  }

  const tp = r.topPenghantar.filter(p => p.status !== 'normal')
  if (tp.length) {
    recs.push(`Penghantar pembebanan di atas normal: ${tp.map(p => `*${p.nama}* (*${p.gi}*) ${p.value}%`).join(', ')}. Evaluasi kapasitas dan pertimbangkan manuver beban.`)
  }

  const tt = r.topTrafo.filter(t => t.status !== 'normal')
  if (tt.length) {
    recs.push(`Trafo pembebanan di atas normal: ${tt.map(t => `*${t.nama}* (*${t.gi}*) ${t.value}%`).join(', ')}. Optimalkan distribusi beban antar trafo.`)
  }

  if (recs.length === 0) {
    recs.push('Kondisi seluruh GI dalam rentang normal. Lanjutkan monitoring rutin sesuai jadwal operasi.')
  }

  return recs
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
  if (tp) out.push(`Beban penghantar tertinggi lintas GI: *${tp.nama}* di *${tp.gi}* (${tp.value}%).`)
  const tt = r.topTrafo[0]
  if (tt) out.push(`Beban trafo tertinggi lintas GI: *${tt.nama}* di *${tt.gi}* (${tt.value}%).`)

  return out
}
