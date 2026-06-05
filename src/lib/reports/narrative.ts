import type { ReportComputed } from './compute'
import { statusLabel } from './thresholds'

const trendWord = (p: number) => p > 3 ? `naik ${p}%` : p < -3 ? `turun ${Math.abs(p)}%` : 'relatif stabil'

/**
 * Engine narasi rule-based: hasilkan insight dari data aktual (bukan teks statis).
 * Mengembalikan array paragraf.
 */
export function generateNarrative(c: ReportComputed): string[] {
  const out: string[] = []
  const s = c.summary

  if (s.totalRecords === 0) {
    return ['Tidak ada data jurnal beban pada periode ini.']
  }

  // 1. Status umum
  out.push(
    `Selama periode laporan tercatat ${s.totalRecords} entri jurnal beban. ` +
    `Kondisi sistem secara keseluruhan berstatus ${statusLabel(s.overallStatus, 'umum').toUpperCase()}.`,
  )

  // 2. Penghantar
  if (s.loadingPenghantarTertinggi) {
    const top = c.penghantarStats[0]
    const dayaStr = top.dayaAtMax ? ` / ${top.dayaAtMax} MW` : ''
    out.push(
      `Beban penghantar tertinggi pada ${top.nama} mencapai ${top.max}%${dayaStr} ` +
      `(rata-rata ${top.avg}%, tren ${trendWord(top.trendPct)}), status ${statusLabel(top.maxStatus, 'loading')}.`,
    )
  }
  const pWaspada = c.penghantarStats.filter(p => p.maxStatus !== 'normal')
  if (pWaspada.length > 1) {
    out.push(`Terdapat ${pWaspada.length} penghantar dengan pembebanan di atas normal: ${pWaspada.map(p => `${p.nama} (${p.max}%${p.dayaAtMax ? ` / ${p.dayaAtMax} MW` : ''})`).join(', ')}.`)
  }

  // 3. Another Bay (kapasitor + non-TL Bay)
  if (c.anotherBayStats.length > 0) {
    const topAb = c.anotherBayStats[0]
    const dayaStr = topAb.dayaAtMax ? ` / ${topAb.dayaAtMax} MW` : ''
    out.push(
      `Beban Another Bay tertinggi pada ${topAb.nama} mencapai ${topAb.max}%${dayaStr} ` +
      `(rata-rata ${topAb.avg}%, tren ${trendWord(topAb.trendPct)}), status ${statusLabel(topAb.maxStatus, 'loading')}.`,
    )
    const abIssue = c.anotherBayStats.filter(p => p.maxStatus !== 'normal')
    if (abIssue.length > 1) {
      out.push(`Terdapat ${abIssue.length} bay di Another Bay dengan pembebanan di atas normal: ${abIssue.map(p => `${p.nama} (${p.max}%${p.dayaAtMax ? ` / ${p.dayaAtMax} MW` : ''})`).join(', ')}.`)
    }
  }

  // 4. Trafo
  if (s.loadingTrafoTertinggi) {
    const top = c.trafoStats[0]
    const dayaStr = top.dayaAtMax ? ` / ${top.dayaAtMax} MW` : ''
    out.push(
      `Beban trafo tertinggi pada ${top.nama} mencapai ${top.max}%${dayaStr} ` +
      `(rata-rata ${top.avg}%, tren ${trendWord(top.trendPct)}), status ${statusLabel(top.maxStatus, 'loading')}.`,
    )
  }

  // 4. Suhu
  const tempIssue = c.tempStats.filter(t => t.status !== 'normal')
  if (tempIssue.length) {
    out.push(`Suhu di atas normal terdeteksi pada: ${tempIssue.map(t => `${t.nama} (OTI ${t.otiMax}°C, WTI ${Math.max(t.wtiHvMax, t.wtiLvMax)}°C — ${statusLabel(t.status, 'suhu')})`).join('; ')}.`)
  } else if (c.tempStats.length) {
    out.push('Seluruh suhu trafo (OTI/WTI) berada dalam batas normal sepanjang periode.')
  }

  // 5. Tegangan
  const vIssue = c.voltStats.filter(v => v.status !== 'normal')
  if (vIssue.length) {
    out.push(`Tegangan busbar di luar rentang normal pada: ${vIssue.map(v => `${v.nama} (${v.min}–${v.max} kV — ${statusLabel(v.status, 'tegangan')})`).join('; ')}.`)
  } else if (c.voltStats.length) {
    out.push(`Tegangan busbar terjaga dalam rentang normal (${s.teganganMin}–${s.teganganMax} kV).`)
  }

  // 6. Ringkasan pelanggaran
  const { waspada, alarm, trip } = s.counts
  if (waspada + alarm + trip > 0) {
    out.push(`Total pembacaan di atas ambang: ${waspada} Waspada, ${alarm} Siaga/Alarm, ${trip} Overload/Trip.`)
  }

  return out
}
