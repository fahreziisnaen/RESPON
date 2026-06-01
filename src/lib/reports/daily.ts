import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { ReportBebanRecord, StatusLevel, ReportThresholds } from '../../types'
import {
  DEFAULT_THRESHOLDS, classifyPenghantar, classifyKapasitor, isKapasitor,
  classifyOti, classifyWti, classifyTegangan, extractNominalKv, worstStatus, statusLabel,
} from './thresholds'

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

/**
 * Generate teks WhatsApp terstruktur untuk laporan harian.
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
): string {
  const parts: string[] = []
  const nominalKv = extractNominalKv(gi)

  // ── Header ──
  parts.push(`*JURNAL BEBAN ${gi.toUpperCase()}*`)
  parts.push(`📅 ${fmtDateLong(tanggal)}`)
  const jam = records.map(r => fmtJam(r.waktu)).filter(Boolean)
  if (jam.length) parts.push(`🕒 ${jam.join(', ')} WIB`)
  parts.push('')

  // ── A. Beban Puncak ──
  parts.push('*A. Beban Puncak*')
  parts.push('')

  // 1. Tegangan Busbar — rentang lintas semua sesi
  const allKv: number[] = []
  for (const rec of records) for (const b of rec.busbar) for (const v of [b.v1, b.v2, b.v3]) if (v > 0) allKv.push(v)
  if (allKv.length) {
    const lo = Math.min(...allKv), hi = Math.max(...allKv)
    const worst = worstStatus(allKv.map(v => classifyTegangan(v, nominalKv, t)))
    const kondisi = worst === 'normal' ? 'Normal' : statusLabel(worst, 'tegangan')
    parts.push('*1. Tegangan Busbar*')
    parts.push(`- Kondisi : *${kondisi}* (${fmtId(lo)}–${fmtId(hi)} kV)`)
    parts.push('')
  }

  // 2. Beban Penghantar — tertinggi lintas semua sesi
  const allPeng = records.flatMap(r => r.penghantar.filter(p => !isKapasitor(p.nama) && (p.persen > 0 || p.daya > 0)))
    .sort((a, b) => b.persen - a.persen)[0]
  if (allPeng) {
    parts.push('*2. Beban Penghantar*')
    parts.push(`- Tertinggi : *${allPeng.nama}*`)
    parts.push(`- Besaran : *${fmtId(allPeng.daya)} MW*`)
    parts.push(`- Beban : *${fmtId(allPeng.persen)}%*`)
    parts.push('')
  }

  // 3. Beban Trafo — tertinggi lintas semua sesi
  const allTrafo = records.flatMap(r => r.trafo.filter(p => p.persen > 0 || p.daya > 0))
    .sort((a, b) => b.persen - a.persen)[0]
  if (allTrafo) {
    parts.push('*3. Beban Trafo*')
    parts.push(`- Tertinggi : *${allTrafo.nama}*`)
    parts.push(`- Besaran : *${fmtId(allTrafo.daya)} MW*`)
    parts.push(`- Beban : *${fmtId(allTrafo.persen)}%*`)
    parts.push('')
  }

  // 4. Kondisi Suhu — tertinggi lintas semua sesi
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
    const kondisi = hottest.status === 'normal' ? 'Normal' : statusLabel(hottest.status, 'suhu')
    parts.push('*4. Kondisi Suhu*')
    parts.push(`- Tertinggi : *${hottest.nama}*, ${hottest.metric} *${fmtId(hottest.value)}°C*`)
    parts.push(`- Kondisi : *${kondisi}*`)
    parts.push('')
  }

  // 5. Kondisi Sekitar GI — ambil dari sesi terakhir
  const last = records[records.length - 1]
  const inst  = last.instalasi?.trim()
  const cuaca = last.cuaca?.trim()
  const piket = last.piketGi?.trim()
  if (inst || cuaca || piket) {
    parts.push('*5. Kondisi Sekitar GI*')
    if (inst)  parts.push(`- Instalasi : ${inst}`)
    if (cuaca) parts.push(`- Cuaca : ${cuaca}`)
    if (piket) parts.push(`- Piket : ${piket}`)
    parts.push('')
  }

  // ── B. Pekerjaan — gabungkan + deduplikasi lintas sesi ──
  const pekHariIni = [...new Set(records.flatMap(r => r.pekHariIni ?? []).filter(Boolean))]
  const pekBesok   = [...new Set(records.flatMap(r => r.pekBesok   ?? []).filter(Boolean))]
  parts.push('*B. Pekerjaan*')
  if (pekHariIni.length) parts.push(`- Hari Ini : ${pekHariIni.join('; ')}`)
  parts.push(`- Rencana Besok : ${pekBesok.length ? pekBesok.join('; ') : 'Tidak Ada'}`)
  parts.push('')

  // ── C. Rekomendasi ──
  if (recommendations && recommendations.length) {
    parts.push('*C. Rekomendasi*')
    for (const rec of recommendations) parts.push(`- ${rec}`)
    parts.push('')
  }

  parts.push('📎 _Detail tabel lengkap ada pada PDF terlampir._')
  parts.push('')
  parts.push('_Terimakasih_')
  if (ultgName) parts.push(`_${ultgName}_`)
  parts.push(`_${gi}_`)

  return parts.join('\n')
}
