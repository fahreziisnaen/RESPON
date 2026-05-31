import type { ReportComputed } from './compute'
import { STATUS_LABEL } from './thresholds'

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
    `Kondisi sistem secara keseluruhan berstatus ${STATUS_LABEL[s.overallStatus].toUpperCase()}.`,
  )

  // 2. Penghantar
  if (s.loadingPenghantarTertinggi) {
    const top = c.penghantarStats[0]
    out.push(
      `Loading penghantar tertinggi pada ${top.nama} mencapai ${top.max}% ` +
      `(rata-rata ${top.avg}%, tren ${trendWord(top.trendPct)}), status ${STATUS_LABEL[top.maxStatus]}.`,
    )
  }
  const pWaspada = c.penghantarStats.filter(p => p.maxStatus !== 'normal')
  if (pWaspada.length > 1) {
    out.push(`Terdapat ${pWaspada.length} penghantar dengan pembebanan di atas normal: ${pWaspada.map(p => `${p.nama} (${p.max}%)`).join(', ')}.`)
  }

  // 3. Trafo
  if (s.loadingTrafoTertinggi) {
    const top = c.trafoStats[0]
    out.push(
      `Loading trafo tertinggi pada ${top.nama} mencapai ${top.max}% ` +
      `(rata-rata ${top.avg}%, tren ${trendWord(top.trendPct)}), status ${STATUS_LABEL[top.maxStatus]}.`,
    )
  }

  // 4. Suhu
  const tempIssue = c.tempStats.filter(t => t.status !== 'normal')
  if (tempIssue.length) {
    out.push(`Suhu di atas normal terdeteksi pada: ${tempIssue.map(t => `${t.nama} (OTI ${t.otiMax}°C, WTI ${Math.max(t.wtiHvMax, t.wtiLvMax)}°C — ${STATUS_LABEL[t.status]})`).join('; ')}.`)
  } else if (c.tempStats.length) {
    out.push('Seluruh suhu trafo (OTI/WTI) berada dalam batas normal sepanjang periode.')
  }

  // 5. Tegangan
  const vIssue = c.voltStats.filter(v => v.status !== 'normal')
  if (vIssue.length) {
    out.push(`Tegangan busbar di luar rentang normal pada: ${vIssue.map(v => `${v.nama} (${v.min}–${v.max} kV — ${STATUS_LABEL[v.status]})`).join('; ')}.`)
  } else if (c.voltStats.length) {
    out.push(`Tegangan busbar terjaga dalam rentang normal (${s.teganganMin}–${s.teganganMax} kV).`)
  }

  // 6. Ringkasan pelanggaran
  const { waspada, alarm, trip } = s.counts
  if (waspada + alarm + trip > 0) {
    out.push(`Total pembacaan di atas ambang: ${waspada} Waspada, ${alarm} Alarm, ${trip} Trip/Kritis.`)
  }

  return out
}
