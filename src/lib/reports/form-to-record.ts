import type { JurnalBebanFormData, ReportBebanRecord } from '../../types'

const num = (v: string) => parseFloat(v) || 0

/**
 * Konversi JurnalBebanFormData (form entry) → ReportBebanRecord (dipakai laporan/daily).
 * MIRROR persis logika parsing server (/api/reports/beban) agar output sama dengan
 * "Generate Laporan › Beban GI (Harian, Per-GI)". suhu1/2/3 → oti/wtiHv/wtiLv; sesi dari jam.
 */
export function jurnalBebanToReportRecord(d: JurnalBebanFormData): ReportBebanRecord {
  const hour = d.jam ? parseInt(String(d.jam).split(':')[0]) : -1
  const sesi: 'pagi' | 'malam' | null =
    hour >= 5 && hour < 13 ? 'pagi' : hour >= 13 && hour < 23 ? 'malam' : null
  return {
    id: 0,
    tanggal: d.tanggal,
    waktu: d.jam || '',
    sesi,
    busbar:     (d.busbar     ?? []).filter(b => b.nama?.trim()).map(b => ({ nama: b.nama, v1: num(b.v1), v2: num(b.v2), v3: num(b.v3) })),
    penghantar: (d.penghantar ?? []).filter(p => p.nama?.trim()).map(p => ({ nama: p.nama, arus: num(p.arus), daya: num(p.daya), mvar: num(p.mvar), persen: num(p.persen) })),
    anotherBay: (d.anotherBay ?? []).filter(p => p.nama?.trim()).map(p => ({ nama: p.nama, arus: num(p.arus), daya: num(p.daya), mvar: num(p.mvar), persen: num(p.persen) })),
    trafo:      (d.trafo      ?? []).filter(t => t.nama?.trim()).map(t => ({ nama: t.nama, arus: num(t.arus), daya: num(t.daya), mvar: num(t.mvar), persen: num(t.persen), tegSekunder: num(t.tegSekunder) })),
    suhuTrafo:  (d.suhuTrafo  ?? []).filter(s => s.nama?.trim()).map(s => ({ nama: s.nama, oti: num(s.suhu1), wtiHv: num(s.suhu2), wtiLv: num(s.suhu3) })),
    cuaca: d.cuaca ?? '',
    instalasi: d.instalasi ?? '',
    pekHariIni: Array.isArray(d.pekHariIni) ? d.pekHariIni.filter(x => x && String(x).trim()) : [],
    pekBesok:   Array.isArray(d.pekBesok)   ? d.pekBesok.filter(x => x && String(x).trim())   : [],
    piketGi: d.piketGi ?? '',
    noHp: d.noHp ?? '',
  }
}
