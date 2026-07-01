import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { ReportBebanRecord, StatusLevel, ReportThresholds } from '../../types'
import {
  DEFAULT_THRESHOLDS, classifyPenghantar, classifyKapasitor, isKapasitor,
  classifyOti, classifyWti, classifyTegangan, extractNominalKv, worstStatus, statusLabel,
} from './thresholds'
import { WA_HEADER } from '../templates'

const fmtDateLong = (s: string) => { try { return format(parseISO(s), 'd MMMM yyyy', { locale: idLocale }) } catch { return s } }

/** Format angka gaya Indonesia (desimal koma): 47.8 → "47,8", 190 → "190" */
export const fmtId = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Status sebuah item penghantar — kapasitor pakai ambang IEC, lainnya SPLN */
export function classifyPenghantarItem(nama: string, persen: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  return isKapasitor(nama) ? classifyKapasitor(persen, t) : classifyPenghantar(persen, t)
}

/** Jam tanpa detik: "10:00:00" → "10:00" */
export function fmtJam(waktu: string): string {
  if (!waktu) return ''
  const m = waktu.match(/^(\d{1,2}:\d{2})/)
  return m ? m[1] : waktu
}

/** Label snapshot beban — "Beban Puncak Pagi/Malam" sesuai sesi */
export function sesiLabel(rec: ReportBebanRecord): string {
  if (rec.sesi === 'pagi') return 'Beban Puncak Pagi'
  if (rec.sesi === 'malam') return 'Beban Puncak Malam'
  return 'Beban Puncak'
}

/**
 * Ringkasan Operasi untuk laporan HARIAN — narasi rule-based dari satu snapshot
 * jurnal beban (tanpa tren). Mengembalikan array kalimat.
 */
export function generateDailyRingkasan(rec: ReportBebanRecord, gi: string, t = DEFAULT_THRESHOLDS): string[] {
  const out: string[] = []
  const nominalKv = extractNominalKv(gi)

  // 1. Tegangan busbar (rentang min–max antar fasa)
  const allKv: number[] = []
  for (const b of rec.busbar) for (const v of [b.v1, b.v2, b.v3]) if (v > 0) allKv.push(v)
  if (allKv.length) {
    const lo = Math.min(...allKv), hi = Math.max(...allKv)
    const worst = worstStatus(allKv.map(v => classifyTegangan(v, nominalKv, t)))
    const kondisi = worst === 'normal' ? 'dalam kondisi normal' : `dalam kondisi ${statusLabel(worst, 'tegangan').toLowerCase()}`
    out.push(`Tegangan busbar ${kondisi} (${fmtId(lo)}–${fmtId(hi)} kV).`)
  }

  // 2. Beban penghantar tertinggi — hanya TL Bay (non-kapasitor)
  const peng = [...rec.penghantar].filter(p => !isKapasitor(p.nama) && (p.persen > 0 || p.daya > 0))
    .sort((a, b) => b.persen - a.persen || b.daya - a.daya)[0]
  if (peng) {
    out.push(`Beban tertinggi pada penghantar ${peng.nama} sebesar ${fmtId(peng.daya)} MW dengan beban ${fmtId(peng.persen)}%.`)
  }

  // 2b. Beban Another Bay tertinggi (kapasitor + anotherBay[]; backward compat)
  const abList = [
    ...(rec.anotherBay ?? []),
    ...rec.penghantar.filter(p => isKapasitor(p.nama)),
  ].filter(p => p.persen > 0 || p.daya > 0).sort((a, b) => b.persen - a.persen || b.daya - a.daya)
  const ab = abList[0]
  if (ab) {
    const st = classifyKapasitor(ab.persen, t)
    const note = st === 'normal' ? '' : `, berstatus ${statusLabel(st, 'loading').toLowerCase()}`
    out.push(`Beban Another Bay tertinggi pada ${ab.nama} sebesar ${fmtId(ab.persen)}%${note}.`)
  }

  // 3. Beban trafo tertinggi
  const tr = [...rec.trafo].filter(p => p.persen > 0 || p.daya > 0)
    .sort((a, b) => b.persen - a.persen || b.daya - a.daya)[0]
  if (tr) {
    out.push(`Beban trafo tertinggi pada ${tr.nama} sebesar ${fmtId(tr.daya)} MW dengan beban ${fmtId(tr.persen)}%.`)
  }

  // 4. Suhu tertinggi (di antara seluruh OTI/WTI HV/WTI LV)
  let hottest: { nama: string; metric: string; value: number; status: StatusLevel } | null = null
  for (const s of rec.suhuTrafo) {
    const cands: [string, number, StatusLevel][] = [
      ['OTI', s.oti, classifyOti(s.oti, t)],
      ['WTI HV', s.wtiHv, classifyWti(s.wtiHv, t)],
      ['WTI LV', s.wtiLv, classifyWti(s.wtiLv, t)],
    ]
    for (const [metric, value, status] of cands) {
      if (value > 0 && (!hottest || value > hottest.value)) hottest = { nama: s.nama, metric, value, status }
    }
  }
  if (hottest) {
    const note = hottest.status === 'normal'
      ? ', masih dalam batas operasi normal'
      : `, berstatus ${statusLabel(hottest.status, 'suhu').toLowerCase()}`
    out.push(`Suhu tertinggi tercatat pada ${hottest.nama} dengan ${hottest.metric} ${fmtId(hottest.value)}°C${note}.`)
  }

  // 5. Instalasi & cuaca
  const inst = rec.instalasi?.trim()
  const cuaca = rec.cuaca?.trim()
  if (inst || cuaca) {
    const parts: string[] = []
    if (inst) parts.push(`Instalasi dalam kondisi ${inst.toLowerCase()}`)
    if (cuaca) parts.push(`cuaca ${cuaca.toLowerCase()}`)
    out.push(parts.join(' dan ') + '.')
  }

  return out
}

const STATUS_EMOJI: Record<StatusLevel, string> = { normal: '✅', waspada: '⚠️', alarm: '🔴', trip: '🛑' }

/** Emoji jam o'clock sesuai jam (mis. 19:00 → 🕖). */
function clockEmoji(jam: string): string {
  const h = (parseInt(jam.split(':')[0]) || 0) % 12
  return ['🕛', '🕐', '🕑', '🕒', '🕓', '🕔', '🕕', '🕖', '🕗', '🕘', '🕙', '🕚'][h]
}

/** Emoji cuaca dari teks cuaca. */
function cuacaEmoji(c: string): string {
  const x = c.toLowerCase()
  if (x.includes('petir')) return '⛈️'
  if (x.includes('gerimis')) return '🌦️'
  if (x.includes('hujan')) return '🌧️'
  if (x.includes('mendung')) return '☁️'
  if (x.includes('berawan')) return '⛅'
  if (x.includes('cerah')) return '☀️'
  return '🌤️'
}

/** Emoji kondisi instalasi/sekitar. */
function instEmoji(i: string): string {
  return /aman|normal|baik/i.test(i) ? '🟢' : '🟠'
}

/**
 * Generate teks WhatsApp terstruktur (dipercantik dengan emoji) untuk laporan harian.
 * Satu pesan per hari — jika ada 2 sesi, semua jam ditampilkan di header,
 * data sections menampilkan nilai tertinggi/terburuk lintas semua sesi.
 */
export function generateDailyWaMessage(
  gi: string,
  tanggal: string,
  records: ReportBebanRecord[],
  t: ReportThresholds,
  ultgName?: string,
  recommendations?: string[],
  uptName?: string,
): string {
  const parts: string[] = []
  const nominalKv = extractNominalKv(gi)
  const statuses: StatusLevel[] = []

  // ── Header (judul & label section di-bold; bullet tetap datar) ──
  parts.push(`📊 *JURNAL BEBAN ${gi.toUpperCase().replace(/KV/g, 'kV')}*`)
  parts.push('')
  const jam = records.map(r => fmtJam(r.waktu)).filter(Boolean)
  const jamStr = jam.length ? `${clockEmoji(jam[0])} ${jam.join(', ')} WIB` : ''
  parts.push(`📅 ${fmtDateLong(tanggal)}${jamStr ? ` | ${jamStr}` : ''}`)
  parts.push('')

  // ── Label sesi beban puncak (adaptif: 1 sesi → spesifik, 2 sesi → gabungan) ──
  const sesiList = [...new Set(records.map(r => r.sesi))].filter((s): s is 'pagi' | 'malam' => s === 'pagi' || s === 'malam')
  const hasPagi = sesiList.includes('pagi'), hasMalam = sesiList.includes('malam')
  let sesiLine = '⚡ *BEBAN PUNCAK*'
  if (hasPagi && hasMalam) sesiLine = '🌗 *BEBAN PUNCAK PAGI & MALAM*'
  else if (hasMalam) sesiLine = '🌙 *BEBAN PUNCAK MALAM*'
  else if (hasPagi) sesiLine = '🌅 *BEBAN PUNCAK PAGI*'
  parts.push(sesiLine)
  parts.push('')

  // Tegangan Busbar — rentang lintas semua sesi
  const allKv: number[] = []
  for (const rec of records) for (const b of rec.busbar) for (const v of [b.v1, b.v2, b.v3]) if (v > 0) allKv.push(v)
  if (allKv.length) {
    const lo = Math.min(...allKv), hi = Math.max(...allKv)
    const worst = worstStatus(allKv.map(v => classifyTegangan(v, nominalKv, t)))
    statuses.push(worst)
    const kondisi = worst === 'normal' ? 'Normal' : statusLabel(worst, 'tegangan')
    parts.push('⚡ *Tegangan Busbar*')
    parts.push(` ${kondisi} (${fmtId(lo)}–${fmtId(hi)} kV) ${STATUS_EMOJI[worst]}`)
    parts.push('')
  }

  // Beban Penghantar Tertinggi — lintas semua sesi
  const allPeng = records.flatMap(r => r.penghantar.filter(p => !isKapasitor(p.nama) && (p.persen > 0 || p.daya > 0)))
    .sort((a, b) => b.persen - a.persen)[0]
  if (allPeng) {
    statuses.push(classifyPenghantarItem(allPeng.nama, allPeng.persen, t))
    parts.push('🔌 *Beban Penghantar Tertinggi*')
    parts.push(`* ${allPeng.nama}`)
    parts.push(`* ${fmtId(allPeng.daya)} MW (${fmtId(allPeng.persen)}%)`)
    parts.push('')
  }

  // Beban Trafo Tertinggi — lintas semua sesi
  const allTrafo = records.flatMap(r => r.trafo.filter(p => p.persen > 0 || p.daya > 0))
    .sort((a, b) => b.persen - a.persen)[0]
  if (allTrafo) {
    statuses.push(classifyPenghantar(allTrafo.persen, t))
    parts.push('🔄 *Beban Trafo Tertinggi*')
    parts.push(`* ${allTrafo.nama}`)
    parts.push(`* ${fmtId(allTrafo.daya)} MW (${fmtId(allTrafo.persen)}%)`)
    parts.push('')
  }

  // Kondisi Suhu — tertinggi lintas semua sesi
  let hottest: { nama: string; metric: string; value: number; status: StatusLevel } | null = null
  for (const rec of records) {
    for (const s of rec.suhuTrafo) {
      const cands: [string, number, StatusLevel][] = [
        ['OTI', s.oti, classifyOti(s.oti, t)],
        ['WTI HV', s.wtiHv, classifyWti(s.wtiHv, t)],
        ['WTI LV', s.wtiLv, classifyWti(s.wtiLv, t)],
      ]
      for (const [metric, value, status] of cands) {
        if (value > 0 && (!hottest || value > hottest.value)) hottest = { nama: s.nama, metric, value, status }
      }
    }
  }
  if (hottest) {
    statuses.push(hottest.status)
    const kondisi = hottest.status === 'normal' ? 'Normal' : statusLabel(hottest.status, 'suhu')
    parts.push('🌡️ *Kondisi Suhu*')
    parts.push(`* ${hottest.nama}`)
    parts.push(`* ${hottest.metric} ${fmtId(hottest.value)}°C`)
    parts.push(`* ${kondisi} ${STATUS_EMOJI[hottest.status]}`)
    parts.push('')
  }

  // Kondisi GI — ambil dari sesi terakhir
  const last = records[records.length - 1]
  const inst  = last.instalasi?.trim()
  const cuaca = last.cuaca?.trim()
  const piket = last.piketGi?.trim()
  if (inst || cuaca || piket) {
    parts.push('🏢 *Kondisi GI*')
    if (inst)  parts.push(`* Instalasi : ${instEmoji(inst)} ${inst}`)
    if (cuaca) parts.push(`* Cuaca : ${cuacaEmoji(cuaca)} ${cuaca}`)
    if (piket) parts.push(`* Piket : 👷 ${piket}`)
    parts.push('')
  }

  // Pekerjaan — gabungkan + deduplikasi lintas sesi
  const pekHariIni = [...new Set(records.flatMap(r => r.pekHariIni ?? []).filter(Boolean))]
  const pekBesok   = [...new Set(records.flatMap(r => r.pekBesok   ?? []).filter(Boolean))]
  parts.push('🛠️ *Pekerjaan*')
  parts.push(`* Hari ini : ${pekHariIni.length ? pekHariIni.join('; ') : 'Nihil'}`)
  parts.push(`* Rencana besok : ${pekBesok.length ? pekBesok.join('; ') : 'Nihil'}`)
  parts.push('')

  // Rekomendasi — pecah jadi kalimat (1 bullet per kalimat); emoji status di kalimat pertama.
  if (recommendations && recommendations.length) {
    const em = STATUS_EMOJI[statuses.length ? worstStatus(statuses) : 'normal']
    parts.push('📋 *Rekomendasi*')
    const sentences = recommendations
      .flatMap(r => r.split(/\.\s+/).map((s, idx, arr) => (idx < arr.length - 1 ? s + '.' : s)))
      .map(s => s.trim()).filter(Boolean)
    sentences.forEach((s, i) => parts.push(`* ${s}${i === 0 ? ` ${em}` : ''}`))
    parts.push('')
  }

  parts.push('📎 Detail tabel lengkap tersedia pada PDF terlampir.')
  parts.push('')
  const org = [uptName?.trim(), ultgName?.trim()].filter(Boolean).join(' - ')
  if (org) parts.push(`⚡ ${org}`)
  parts.push(`🏭 ${gi}`)

  return WA_HEADER + parts.join('\n')
}
