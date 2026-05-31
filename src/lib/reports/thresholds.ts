import type { ReportThresholds, StatusLevel } from '../../types'

/**
 * Threshold default — sesuai klasifikasi operasi GI 150kV PLN.
 * Lihat BRAINSTORM_REPORT_IMPLEMENTATION_PLAN.md Bagian 3B.
 */
export const DEFAULT_THRESHOLDS: ReportThresholds = {
  // SPLN 17:2014 — Penghantar & Trafo sama: 🟢<60 🟡60–80 🟠80–100 🔴>100
  penghantar: { waspada: 60, alarm: 80, trip: 100 },
  trafo:      { waspada: 60, alarm: 80, trip: 100 },
  // Kapasitor (IEC) — 🟢0–80 🟡>80–100 🟠>100–130 🔴>130
  kapasitor:  { waspada: 80, alarm: 100, trip: 130 },
  teganganPct: { normalLo: 95, normalHi: 105, waspadaLo: 90, waspadaHi: 110 },
  oti:  { waspada: 75, alarm: 90, trip: 105 },            // 🟢<75 🟡75–90 🟠90–105 🔴≥105
  wti:  { waspada: 85, alarm: 105, trip: 120 },           // 🟢<85 🟡85–105 🟠105–120 🔴≥120
}

/** Gabungkan threshold tersimpan dengan default — kategori yang hilang (mis. kapasitor pada data lama) diisi default */
export function mergeThresholds(saved?: Partial<ReportThresholds> | null): ReportThresholds {
  if (!saved) return DEFAULT_THRESHOLDS
  const out = { ...DEFAULT_THRESHOLDS } as ReportThresholds
  for (const k of Object.keys(DEFAULT_THRESHOLDS) as (keyof ReportThresholds)[]) {
    const s = saved[k] as Record<string, number> | undefined
    out[k] = { ...(DEFAULT_THRESHOLDS[k] as Record<string, number>), ...(s ?? {}) } as never
  }
  return out
}

/** Warna per status (untuk UI & PDF) */
export const STATUS_COLOR: Record<StatusLevel, string> = {
  normal:  '#16a34a', // hijau
  waspada: '#eab308', // kuning
  alarm:   '#f97316', // oranye
  trip:    '#dc2626', // merah
}

/** Domain parameter — istilah status berbeda per jenis besaran */
export type StatusDomain = 'loading' | 'suhu' | 'tegangan' | 'umum'

/**
 * Label status per domain (level internal sama, istilah menyesuaikan konteks):
 *  - loading  : Normal / Waspada / Siaga / Overload  (SPLN 17:2014 & IEC)
 *  - suhu     : Normal / Waspada / Alarm / Trip       (setpoint relai trafo)
 *  - tegangan : Normal / Waspada / Kritis             (di luar batas)
 *  - umum     : Normal / Waspada / Siaga / Kritis     (status gabungan)
 */
export const STATUS_LABEL_BY_DOMAIN: Record<StatusDomain, Record<StatusLevel, string>> = {
  loading:  { normal: 'Normal', waspada: 'Waspada', alarm: 'Siaga', trip: 'Overload' },
  suhu:     { normal: 'Normal', waspada: 'Waspada', alarm: 'Alarm', trip: 'Trip' },
  tegangan: { normal: 'Normal', waspada: 'Waspada', alarm: 'Kritis', trip: 'Kritis' },
  umum:     { normal: 'Normal', waspada: 'Waspada', alarm: 'Siaga', trip: 'Kritis' },
}

/** Ambil label status sesuai domain (default: umum) */
export function statusLabel(status: StatusLevel, domain: StatusDomain = 'umum'): string {
  return STATUS_LABEL_BY_DOMAIN[domain][status]
}

/** Label generik (kompat lama) — setara domain "umum" */
export const STATUS_LABEL: Record<StatusLevel, string> = STATUS_LABEL_BY_DOMAIN.umum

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
  if (persen > t.penghantar.alarm) return 'alarm'
  if (persen >= t.penghantar.waspada) return 'waspada'
  return 'normal'
}

export function classifyTrafo(persen: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  if (persen > t.trafo.trip) return 'trip'
  if (persen > t.trafo.alarm) return 'alarm'
  if (persen >= t.trafo.waspada) return 'waspada'
  return 'normal'
}

/** Kapasitor (IEC): 🟢0–80 Normal · 🟡>80–100 Waspada · 🟠>100–130 Tinggi · 🔴>130 Kritis */
export function classifyKapasitor(persen: number, t = DEFAULT_THRESHOLDS): StatusLevel {
  if (persen > t.kapasitor.trip) return 'trip'
  if (persen > t.kapasitor.alarm) return 'alarm'
  if (persen > t.kapasitor.waspada) return 'waspada'
  return 'normal'
}

/** Deteksi item bay kapasitor berdasarkan nama */
export function isKapasitor(nama: string): boolean {
  return /kapasitor|kondensator|\bkap\b|\bkb\b/i.test(nama)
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
