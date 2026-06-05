import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { StatusLevel } from '../../types'
import type { ReportComputed } from './compute'
import { worstStatus, STATUS_LABEL, statusLabel } from './thresholds'
import { fmtId } from './daily'

const fmtDateLong = (s: string) => { try { return format(parseISO(s), 'd MMMM yyyy', { locale: idLocale }) } catch { return s } }

export interface RekapRow {
  gi: string
  entries: number
  penghantar: { nama: string; value: number; daya: number; status: StatusLevel } | null
  trafo: { nama: string; value: number; daya: number; status: StatusLevel } | null
  suhu: { nama: string; metric: string; value: number; status: StatusLevel } | null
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
  topPenghantar: { gi: string; nama: string; value: number; daya: number; status: StatusLevel }[]
  topTrafo: { gi: string; nama: string; value: number; daya: number; status: StatusLevel }[]
}

export function computeRekap(items: { gi: string; computed: ReportComputed }[]): RekapData {
  const rows: RekapRow[] = items.map(({ gi, computed: c }) => {
    const p = c.penghantarStats[0] ?? null
    const t = c.trafoStats[0] ?? null
    const suhuTop = [...c.tempStats].sort((a, b) =>
      Math.max(b.otiMax, b.wtiHvMax, b.wtiLvMax) - Math.max(a.otiMax, a.wtiHvMax, a.wtiLvMax))[0] ?? null
    let suhuField: RekapRow['suhu'] = null
    if (suhuTop) {
      const cands = [
        { metric: 'OTI',    value: suhuTop.otiMax   },
        { metric: 'WTI HV', value: suhuTop.wtiHvMax },
        { metric: 'WTI LV', value: suhuTop.wtiLvMax },
      ].filter(c => c.value > 0).sort((a, b) => b.value - a.value)
      const top = cands[0]
      if (top) suhuField = { nama: suhuTop.nama, metric: top.metric, value: top.value, status: suhuTop.status }
    }
    return {
      gi,
      entries: c.summary.totalRecords,
      penghantar: p ? { nama: p.nama, value: p.max, daya: p.dayaAtMax, status: p.maxStatus } : null,
      trafo: t ? { nama: t.nama, value: t.max, daya: t.dayaAtMax, status: t.maxStatus } : null,
      suhu: suhuField,
      teganganMin: c.summary.teganganMin,
      teganganMax: c.summary.teganganMax,
      teganganStatus: worstStatus(c.voltStats.map(v => v.status)),
      overall: c.summary.overallStatus,
    }
  })

  const topPenghantar = items
    .flatMap(({ gi, computed }) => computed.penghantarStats.map(s => ({ gi, nama: s.nama, value: s.max, daya: s.dayaAtMax, status: s.maxStatus })))
    .sort((a, b) => b.value - a.value).slice(0, 5)
  const topTrafo = items
    .flatMap(({ gi, computed }) => computed.trafoStats.map(s => ({ gi, nama: s.nama, value: s.max, daya: s.dayaAtMax, status: s.maxStatus })))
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
    recs.push(`Penghantar pembebanan di atas normal: ${tp.map(p => `*${p.nama}* (*${p.gi}*) ${p.value}%${p.daya ? ` / ${p.daya} MW` : ''}`).join(', ')}. Evaluasi kapasitas dan pertimbangkan manuver beban.`)
  }

  const tt = r.topTrafo.filter(t => t.status !== 'normal')
  if (tt.length) {
    recs.push(`Trafo pembebanan di atas normal: ${tt.map(t => `*${t.nama}* (*${t.gi}*) ${t.value}%${t.daya ? ` / ${t.daya} MW` : ''}`).join(', ')}. Optimalkan distribusi beban antar trafo.`)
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
  if (tp) out.push(`Beban penghantar tertinggi lintas GI: *${tp.nama}* di *${tp.gi}* (${tp.value}%${tp.daya ? ` / ${tp.daya} MW` : ''}).`)
  const tt = r.topTrafo[0]
  if (tt) out.push(`Beban trafo tertinggi lintas GI: *${tt.nama}* di *${tt.gi}* (${tt.value}%${tt.daya ? ` / ${tt.daya} MW` : ''}).`)

  return out
}

/**
 * Format WA terstruktur untuk Rekap Semua GI — harian.
 * Satu pesan per hari, data tertinggi/terburuk lintas semua GI.
 */
export function generateRekapDailyWaMessage(
  rekap: RekapData,
  tanggal: string,
  recommendations: string[],
  scopeName: string,
  ultgName?: string,
): string {
  const parts: string[] = []

  // ── Header ──
  parts.push(`*REKAP JURNAL BEBAN — ${scopeName.toUpperCase()}*`)
  parts.push(`📅 ${fmtDateLong(tanggal)}`)
  parts.push(`${rekap.giCount} GI · ${rekap.totalEntries} entri`)
  parts.push('')

  // ── A. Beban Puncak ──
  parts.push('*A. Beban Puncak*')
  parts.push('')

  // 1. Tegangan Busbar — per GI
  const rowsWithKv = rekap.rows.filter(r => r.teganganMax > 0)
  if (rowsWithKv.length) {
    parts.push('*1. Tegangan Busbar*')
    for (const r of rowsWithKv) {
      const kondisi = r.teganganStatus === 'normal' ? 'Normal' : statusLabel(r.teganganStatus, 'tegangan')
      const range = r.teganganMin === r.teganganMax
        ? `${fmtId(r.teganganMax)} kV`
        : `${fmtId(r.teganganMin)}–${fmtId(r.teganganMax)} kV`
      parts.push(`- ${r.gi} : *${kondisi}* (${range})`)
    }
    parts.push('')
  }

  // 2. Beban Penghantar — semua GI, non-normal diberi label status
  const rowsWithPeng = rekap.rows.filter(r => r.penghantar)
  if (rowsWithPeng.length) {
    parts.push('*2. Beban Penghantar*')
    for (const r of rowsWithPeng) {
      const p = r.penghantar!
      const stLabel = p.status !== 'normal' ? ` — *${statusLabel(p.status, 'loading')}*` : ''
      const dayaStr = p.daya ? ` / *${fmtId(p.daya)} MW*` : ''
      parts.push(`- ${r.gi} : *${p.nama}* (*${fmtId(p.value)}%*${dayaStr})${stLabel}`)
    }
    parts.push('')
  }

  // 3. Beban Trafo — semua GI, non-normal diberi label status
  const rowsWithTrafo = rekap.rows.filter(r => r.trafo)
  if (rowsWithTrafo.length) {
    parts.push('*3. Beban Trafo*')
    for (const r of rowsWithTrafo) {
      const t = r.trafo!
      const stLabel = t.status !== 'normal' ? ` — *${statusLabel(t.status, 'loading')}*` : ''
      const dayaStr = t.daya ? ` / *${fmtId(t.daya)} MW*` : ''
      parts.push(`- ${r.gi} : *${t.nama}* (*${fmtId(t.value)}%*${dayaStr})${stLabel}`)
    }
    parts.push('')
  }

  // 4. Kondisi Suhu — semua GI, non-normal diberi label status
  const rowsWithSuhu = rekap.rows.filter(r => r.suhu && r.suhu.value > 0)
  if (rowsWithSuhu.length) {
    parts.push('*4. Kondisi Suhu*')
    for (const r of rowsWithSuhu) {
      const s = r.suhu!
      const stLabel = s.status !== 'normal' ? ` — *${statusLabel(s.status, 'suhu')}*` : ''
      parts.push(`- ${r.gi} : *${s.nama}*, ${s.metric} *${fmtId(s.value)}°C*${stLabel}`)
    }
    parts.push('')
  }

  // 5. Status per GI
  parts.push('*5. Status per GI*')
  for (const r of rekap.rows) {
    const st = r.overall === 'normal' ? 'Normal' : statusLabel(r.overall, 'umum')
    parts.push(`- ${r.gi} : *${st}*`)
  }
  parts.push('')

  // ── B. Rekomendasi ──
  if (recommendations.length) {
    parts.push('*B. Rekomendasi*')
    for (const rec of recommendations) parts.push(`- ${rec}`)
    parts.push('')
  }

  parts.push('📎 _Detail tabel lengkap ada pada PDF terlampir._')
  parts.push('')
  parts.push('_Terimakasih_')
  if (ultgName) parts.push(`_${ultgName}_`)

  return parts.join('\n')
}
