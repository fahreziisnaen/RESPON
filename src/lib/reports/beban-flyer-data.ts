import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { ReportBebanRecord, GiNode } from '../../types'
import type { RekapData } from './rekap'
import type { BebanFlyerData } from '../beban-flyer'

const fmtDateLong = (s: string) => { try { return format(parseISO(s), 'd MMMM yyyy', { locale: idLocale }) } catch { return s } }

/** Record representatif per GI: cocok jam representatif, jika tidak ambil yang terakhir. */
export function pickRep(records: ReportBebanRecord[], waktuRep?: string): ReportBebanRecord | undefined {
  if (!records.length) return undefined
  if (waktuRep) { const m = records.find(r => (r.waktu || '').slice(0, 5) === waktuRep); if (m) return m }
  return [...records].sort((a, b) => (a.waktu || '').localeCompare(b.waktu || ''))[records.length - 1]
}

/**
 * Total aliran daya snapshot lintas GI untuk flyer: per GI ambil 1 record representatif.
 * Konvensi MW penghantar: − = MASUK (dari transmisi), + = KELUAR (ke transmisi).
 * Trafo = total daya ke distribusi (magnitudo).
 */
export function computeAliranTotals(batch: { gi: string; records: ReportBebanRecord[] }[], waktuRep?: string) {
  let masuk = 0, keluar = 0, trafo = 0
  for (const { records } of batch) {
    const rep = pickRep(records, waktuRep)
    if (!rep) continue
    for (const p of rep.penghantar) {
      const d = Number(p.daya) || 0
      if (d < 0) masuk += -d; else keluar += d
    }
    for (const t of rep.trafo) trafo += Math.abs(Number(t.daya) || 0)
  }
  const r1 = (n: number) => Math.round(n * 10) / 10
  return { masuk: r1(masuk), keluar: r1(keluar), trafo: r1(trafo) }
}

export interface BuildBebanFlyerInput {
  rekap: RekapData
  aliran: { masuk: number; keluar: number; trafo: number }
  tanggal: string
  waktu?: string
  recommendations: string[]
  /** Hierarki GI → {upt, ultg} untuk menurunkan UPT/ULTG dari GI yang dilaporkan. */
  giMeta?: GiNode[]
  /** Dipakai bila UPT/ULTG tidak bisa diturunkan dari giMeta (mis. nama GI/scope). */
  fallbackSubtitle?: string
  /** Catatan footer ("Detail di PDF Terlampir", dst.). */
  lampiran?: string
}

/**
 * Bangun data flyer Rekap Beban dari RekapData + total aliran. Dipakai bersama oleh
 * halaman Generate Laporan (rekap semua GI) dan Jurnal Beban GI (single GI).
 */
export function buildBebanFlyerData(input: BuildBebanFlyerInput): BebanFlyerData {
  const { rekap, aliran, tanggal, waktu, recommendations, giMeta, fallbackSubtitle, lampiran } = input
  const rows = rekap.rows
  const tp = rekap.topPenghantar[0]
  const tt = rekap.topTrafo[0]
  const suhuTop = rows.filter(x => x.suhu && x.suhu.value > 0).sort((a, b) => b.suhu!.value - a.suhu!.value)[0]

  // Turunkan UPT/ULTG dari GI yang benar-benar masuk rekap (berlaku utk admin juga).
  const giNames = new Set(rows.map(x => x.gi))
  const nodes = (giMeta ?? []).filter(g => giNames.has(g.nama))
  const upts  = [...new Set(nodes.map(g => g.upt).filter(Boolean))]
  const ultgs = [...new Set(nodes.map(g => g.ultg).filter(Boolean))]
  const withPrefix = (name: string, kind: 'UPT' | 'ULTG') =>
    new RegExp('^' + kind + '\\b', 'i').test(name.trim()) ? name.trim() : `${kind} ${name.trim()}`
  const uptText  = upts.map(u => withPrefix(u, 'UPT')).join(' · ')
  const ultgText = ultgs.length === 1 ? withPrefix(ultgs[0], 'ULTG') : ''
  // Baris utama: ULTG bila tunggal; jika lintas-ULTG (mis. superadmin "Semua GI") pakai UPT.
  const mainLine = ultgText || uptText || fallbackSubtitle || ''
  const uptLine  = ultgText && uptText && uptText.toUpperCase() !== mainLine.toUpperCase() ? uptText : ''

  return {
    subtitle: mainLine.toUpperCase(),
    upt: uptLine.toUpperCase() || undefined,
    tanggalText: fmtDateLong(tanggal).toUpperCase(),
    waktuText: waktu ? `${waktu} WIB` : '',
    giCount: rekap.giCount,
    dataCount: rekap.totalEntries,
    aliran,
    tertinggi: {
      penghantar: tp ? { nama: tp.nama, gi: tp.gi, persen: tp.value, daya: tp.daya, warn: tp.status !== 'normal' } : undefined,
      trafo: tt ? { nama: tt.nama, gi: tt.gi, persen: tt.value, daya: tt.daya, warn: tt.status !== 'normal' } : undefined,
      suhu: suhuTop?.suhu ? { nama: suhuTop.suhu.nama, gi: suhuTop.gi, metric: suhuTop.suhu.metric, value: suhuTop.suhu.value } : undefined,
    },
    recommendations,
    lampiran: lampiran ?? '',
  }
}
