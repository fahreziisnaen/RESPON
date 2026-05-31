import type { ReportThresholds, StatusLevel } from '../../types'

/**
 * Threshold default — sesuai klasifikasi operasi GI 150kV PLN.
 * Lihat BRAINSTORM_REPORT_IMPLEMENTATION_PLAN.md Bagian 3B.
 */
export const DEFAULT_THRESHOLDS: ReportThresholds = {
  penghantar: { waspada: 80, trip: 100 },                 // 🟢≤80 🟡80–100 🔴>100
  trafo:      { waspada: 70, alarm: 90, trip: 100 },      // 🟢<70 🟡70–90 🟠>90 🔴>100
  teganganPct: { normalLo: 95, normalHi: 105, waspadaLo: 90, waspadaHi: 110 },
  oti:  { waspada: 75, alarm: 90, trip: 105 },            // 🟢<75 🟡75–90 🟠90–105 🔴≥105
  wti:  { waspada: 85, alarm: 105, trip: 120 },           // 🟢<85 🟡85–105 🟠105–120 🔴≥120
}

/** Warna per status (untuk UI & PDF) */
export const STATUS_COLOR: Record<StatusLevel, string> = {
  normal:  '#16a34a', // hijau
  waspada: '#eab308', // kuning
  alarm:   '#f97316', // oranye
  trip:    '#dc2626', // merah
}

export const STATUS_LABEL: Record<StatusLevel, string> = {
  normal: 'Normal', waspada: 'Waspada', alarm: 'Alarm', trip: 'Trip/Kritis',
}

export const STATUS_RANK: Record<StatusLevel, number> = {
  normal: 0, waspada: 1, alarm: 2, trip: 3,
}

/** Ambil status terburuk dari sekumpulan status */
export function worstStatus(list: StatusLevel[]): StatusLevel {
  return list.reduce<StatusLevel>((acc, s) => STATUS_RANK[s] > STATUS_RANK[acc] ? s : acc, 'normal')
}

// ── Klasifikasi per parameter ────────────────────────────────

export function classifyPenghantar(persen: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  if (persen > t.penghantar.trip) return 'trip'
  if (persen > t.penghantar.waspada) return 'waspada'
  return 'normal'
}

export function classifyTrafo(persen: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  if (persen > t.trafo.trip) return 'trip'
  if (persen > t.trafo.alarm) return 'alarm'
  if (persen >= t.trafo.waspada) return 'waspada'
  return 'normal'
}

export function classifyOti(suhu: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  if (suhu >= t.oti.trip) return 'trip'
  if (suhu >= t.oti.alarm) return 'alarm'
  if (suhu >= t.oti.waspada) return 'waspada'
  return 'normal'
}

export function classifyWti(suhu: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  if (suhu >= t.wti.trip) return 'trip'
  if (suhu >= t.wti.alarm) return 'alarm'
  if (suhu >= t.wti.waspada) return 'waspada'
  return 'normal'
}

/** Ekstrak tegangan nominal (kV) dari nama GI/lokasi; default 150 */
export function extractNominalKv(lokasi: string): number {
  const m = lokasi.match(/(\d+)\s*kV/i)
  return m ? parseFloat(m[1]) : 150
}

/** Klasifikasi tegangan berbasis % terhadap nominal */
export function classifyTegangan(kv: number, nominalKv: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  if (!kv || !nominalKv) return 'normal'
  const pct = (kv / nominalKv) * 100
  if (pct >= t.teganganPct.normalLo && pct <= t.teganganPct.normalHi) return 'normal'
  if (pct >= t.teganganPct.waspadaLo && pct <= t.teganganPct.waspadaHi) return 'waspada'
  return 'trip' // di luar batas waspada = kritis (tidak ada level alarm utk tegangan)
}

/** Label kategori detail penghantar */
export function kategoriPenghantar(persen: number): string {
  if (persen > 100) return 'Overload'
  if (persen > 80) return 'Tinggi'
  if (persen > 50) return 'Normal'
  return 'Ringan'
}

/** Label kategori detail trafo */
export function kategoriTrafo(persen: number): string {
  if (persen > 100) return 'Overload'
  if (persen > 90) return 'Sangat Tinggi'
  if (persen > 70) return 'Tinggi'
  if (persen > 40) return 'Normal'
  return 'Ringan'
}
