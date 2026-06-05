import type { ReportComputed } from './compute'

/**
 * Engine rekomendasi rule-based berdasarkan kondisi aktual sistem.
 * Mengembalikan array rekomendasi (string).
 */
export function generateRecommendations(c: ReportComputed): string[] {
  const recs: string[] = []

  // Penghantar
  for (const p of c.penghantarStats) {
    const mw = p.dayaAtMax ? ` / ${p.dayaAtMax} MW` : ''
    if (p.maxStatus === 'trip') {
      recs.push(`Penghantar ${p.nama} pernah overload (${p.max}%${mw}). Segera evaluasi kapasitas & pertimbangkan manuver pengalihan beban.`)
    } else if (p.maxStatus === 'waspada') {
      const naik = p.trendPct > 3 ? ' dengan tren beban meningkat' : ''
      recs.push(`Monitor ketat penghantar ${p.nama} (puncak ${p.max}%${mw})${naik}. Siapkan rencana antisipasi beban puncak.`)
    }
  }

  // Another Bay (kapasitor + non-TL Bay)
  for (const p of c.anotherBayStats) {
    if (p.maxStatus === 'trip') {
      recs.push(`Another Bay ${p.nama} pernah melebihi batas (${p.max}%). Evaluasi kapasitas dan periksa kondisi bay segera.`)
    } else if (p.maxStatus === 'alarm') {
      recs.push(`Another Bay ${p.nama} mencapai level alarm (${p.max}%). Monitor secara ketat dan siapkan langkah antisipasi.`)
    } else if (p.maxStatus === 'waspada') {
      recs.push(`Monitor Another Bay ${p.nama} (puncak ${p.max}%). Beban mendekati ambang waspada.`)
    }
  }

  // Trafo
  for (const t of c.trafoStats) {
    const mw = t.dayaAtMax ? ` / ${t.dayaAtMax} MW` : ''
    if (t.maxStatus === 'trip') {
      recs.push(`Trafo ${t.nama} pernah overload (${t.max}%${mw}). Evaluasi pembagian beban & periksa kondisi trafo.`)
    } else if (t.maxStatus === 'alarm' || t.maxStatus === 'waspada') {
      recs.push(`Pantau pembebanan trafo ${t.nama} (puncak ${t.max}%${mw}). Pertimbangkan optimalisasi distribusi beban.`)
    }
  }

  // Suhu
  for (const s of c.tempStats) {
    if (s.status === 'trip') {
      recs.push(`Suhu trafo ${s.nama} mencapai level trip (OTI ${s.otiMax}°C / WTI ${Math.max(s.wtiHvMax, s.wtiLvMax)}°C). Periksa sistem pendingin & beban segera.`)
    } else if (s.status === 'alarm' || s.status === 'waspada') {
      recs.push(`Periksa sistem pendingin trafo ${s.nama} (OTI ${s.otiMax}°C). Suhu mendekati ambang alarm.`)
    }
  }

  // Tegangan
  for (const v of c.voltStats) {
    if (v.status !== 'normal') {
      recs.push(`Koordinasikan dengan dispatcher terkait tegangan busbar ${v.nama} (${v.min}–${v.max} kV) yang di luar rentang normal.`)
    }
  }

  if (recs.length === 0) {
    recs.push('Kondisi sistem normal. Lanjutkan monitoring rutin sesuai jadwal operasi.')
  }

  return recs
}
