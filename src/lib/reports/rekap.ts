import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { StatusLevel } from '../../types'
import type { ReportComputed } from './compute'
import { worstStatus, STATUS_LABEL } from './thresholds'
import { fmtId } from './daily'
import { WA_HEADER } from '../templates'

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

/**
 * Rekomendasi rekap semua GI — RINGKAS, berbasis status (bukan daftar nilai per lokasi).
 * Menyebut jumlah GI per status + alasan singkat "kenapa" + tindakan. Adaptif terhadap
 * kondisi aktual (daftar GI-nya sendiri sudah ada di bagian Status GI).
 */
export function generateRekapRecommendations(r: RekapData): string[] {
  const recs: string[] = []
  const giWord = (n: number) => `${n} GI`
  const nTrip = r.rows.filter(x => x.overall === 'trip').length
  const nAlarm = r.rows.filter(x => x.overall === 'alarm').length
  const nWasp = r.rows.filter(x => x.overall === 'waspada').length

  if (nTrip)
    recs.push(`${giWord(nTrip)} berstatus Overload — pembebanan melampaui kapasitas. Manuver pengalihan beban & evaluasi segera, koordinasikan dengan dispatcher.`)
  if (nAlarm)
    recs.push(`${giWord(nAlarm)} berstatus Alarm — beban tinggi mendekati batas operasi. Pantau ketat dan siapkan antisipasi beban puncak.`)
  if (nWasp)
    recs.push(`${giWord(nWasp)} berstatus Waspada — beban mulai mendekati ambang. Tingkatkan frekuensi pemantauan.`)

  // Sorotan jenis peralatan yang membebani di atas normal — tanpa nilai/lokasi.
  const pen = r.topPenghantar.some(p => p.status !== 'normal')
  const trf = r.topTrafo.some(t => t.status !== 'normal')
  if (pen && trf)
    recs.push('Sebagian penghantar dan trafo membebani di atas normal — pertimbangkan optimalisasi distribusi dan manuver beban.')
  else if (pen)
    recs.push('Sebagian penghantar membebani di atas normal — pertimbangkan manuver pengalihan beban.')
  else if (trf)
    recs.push('Sebagian trafo membebani di atas normal — optimalkan distribusi beban antar trafo.')

  if (recs.length === 0)
    recs.push('Seluruh GI dalam rentang normal. Lanjutkan monitoring rutin sesuai jadwal operasi.')

  return recs
}

export function generateRekapNarrative(r: RekapData, scopeName: string): string[] {
  if (!r.giCount) return ['Tidak ada data jurnal beban pada periode ini.']
  const out: string[] = []
  out.push(`Rekap mencakup ${r.giCount} GI di ${scopeName} dengan total ${r.totalEntries} data jurnal beban. Kondisi keseluruhan berstatus ${STATUS_LABEL[r.worst].toUpperCase()}.`)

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

const stEmoji = (s: StatusLevel): string =>
  s === 'trip' ? '🛑' : s === 'alarm' ? '🔴' : s === 'waspada' ? '⚠️' : ''

/** Daya MW dengan tanda eksplisit: + = keluar (export), − = masuk (import). */
const dayaSigned = (d: number): string => `${d > 0 ? '+' : ''}${fmtId(d)} MW`

/**
 * Format WA ringkas untuk Rekap Semua GI — harian.
 * Status GI dikelompokkan + sorotan tertinggi lintas GI (bukan daftar penuh per kategori).
 */
export function generateRekapDailyWaMessage(
  rekap: RekapData,
  tanggal: string,
  recommendations: string[],
  scopeName: string,
  ultgName?: string,
  waktu?: string,
): string {
  const parts: string[] = []

  // ── Header ──
  parts.push(`*REKAP BEBAN — ${scopeName.toUpperCase()}*`)
  parts.push(`📅 ${fmtDateLong(tanggal)}${waktu ? ` · ${waktu} WIB` : ''}`)
  parts.push(`${rekap.giCount} GI · ${rekap.totalEntries} data`)
  parts.push('')

  // ── Status GI (dikelompokkan per level) ──
  const byStatus = (lvl: StatusLevel) => rekap.rows.filter(r => r.overall === lvl).map(r => r.gi)
  const normal = byStatus('normal'), waspada = byStatus('waspada'), alarm = byStatus('alarm'), trip = byStatus('trip')
  parts.push('*Status GI:*')
  parts.push(`✅ Normal: ${normal.length ? normal.join(', ') : '—'}`)
  parts.push(`⚠️ Waspada: ${waspada.length ? waspada.join(', ') : '—'}`)
  parts.push(`🔴 Alarm: ${alarm.length ? alarm.join(', ') : '—'}`)
  if (trip.length) parts.push(`🛑 Overload: ${trip.join(', ')}`)
  parts.push('')

  // ── Tertinggi Hari Ini (lintas GI) ──
  const tp = rekap.topPenghantar[0]
  const tt = rekap.topTrafo[0]
  const suhuTop = rekap.rows.filter(r => r.suhu && r.suhu.value > 0)
    .sort((a, b) => b.suhu!.value - a.suhu!.value)[0]
  if (tp || tt || suhuTop) {
    parts.push('*Tertinggi Hari Ini:*')
    if (tp) {
      const dayaStr = tp.daya ? ` / ${dayaSigned(tp.daya)}` : ''
      const em = stEmoji(tp.status)
      parts.push(`📊 ${tp.nama} (${tp.gi}) — ${fmtId(tp.value)}%${dayaStr}${em ? ` ${em}` : ''}`)
    }
    if (tt) {
      const dayaStr = tt.daya ? ` / ${dayaSigned(tt.daya)}` : ''
      const em = stEmoji(tt.status)
      parts.push(`🔋 ${tt.nama} (${tt.gi}) — ${fmtId(tt.value)}%${dayaStr}${em ? ` ${em}` : ''}`)
    }
    if (suhuTop) {
      const s = suhuTop.suhu!
      const em = stEmoji(s.status)
      parts.push(`🌡️ ${s.nama} (${suhuTop.gi}) — ${s.metric} ${fmtId(s.value)}°C${em ? ` ${em}` : ''}`)
    }
    parts.push('')
  }

  // ── Rekomendasi ──
  if (recommendations.length) {
    parts.push('*Rekomendasi:*')
    for (const rec of recommendations) parts.push(`- ${rec}`)
    parts.push('')
  }

  parts.push('📎 Detail di PDF terlampir')
  parts.push('')
  parts.push('Terimakasih')
  if (ultgName) parts.push(`_${ultgName}_`)

  return WA_HEADER + parts.join('\n')
}
