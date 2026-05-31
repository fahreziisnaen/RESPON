import type { ReportBebanRecord, ReportThresholds, StatusLevel } from '../../types'
import { DEFAULT_THRESHOLDS, STATUS_COLOR, classifyTrafo, classifyOti, classifyWti } from '../../lib/reports/thresholds'
import { generateDailyRingkasan, classifyPenghantarItem, sesiLabel, fmtJam } from '../../lib/reports/daily'
import { ReportCover } from './ReportCover'
import { ST, fmtDateLong, AnalisaBullets } from './ui'

const rootStyle = { width: 794, margin: '0 auto', fontFamily: 'Arial, Helvetica, sans-serif', color: '#111827' } as const

interface Props {
  gi: string
  tanggal: string
  records: ReportBebanRecord[]
  thresholds?: ReportThresholds
}

const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Sel angka dengan warna sesuai status */
function StatCell({ value, status, suffix = '' }: { value: number; status: StatusLevel; suffix?: string }) {
  return (
    <td style={{ ...ST.td, fontWeight: status === 'normal' ? 400 : 700, color: status === 'normal' ? '#111827' : STATUS_COLOR[status] }}>
      {fmt(value)}{suffix}
    </td>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a', margin: '14px 0 6px' }}>{children}</h3>
}

function RecordBlock({ gi, rec, t }: { gi: string; rec: ReportBebanRecord; t: ReportThresholds }) {
  const ringkasan = generateDailyRingkasan(rec, gi, t)
  return (
    <div className="report-section" style={ST.section}>
      {/* Header */}
      <div style={{ borderBottom: '2px solid #0c4a6e', paddingBottom: 8, marginBottom: 6 }}>
        <p style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0c4a6e' }}>JURNAL BEBAN {gi.toUpperCase()}</p>
        <table style={{ marginTop: 6, fontSize: 11.5 }}>
          <tbody>
            <tr><td style={{ padding: '1px 0', color: '#6b7280', width: 130 }}>Tanggal</td><td style={{ fontWeight: 600 }}>: {fmtDateLong(rec.tanggal)}</td></tr>
            <tr><td style={{ padding: '1px 0', color: '#6b7280' }}>Waktu</td><td style={{ fontWeight: 600 }}>: {fmtJam(rec.waktu)} WIB ({sesiLabel(rec)})</td></tr>
            <tr><td style={{ padding: '1px 0', color: '#6b7280' }}>Kondisi Cuaca</td><td style={{ fontWeight: 600 }}>: {rec.cuaca || '—'}</td></tr>
            <tr><td style={{ padding: '1px 0', color: '#6b7280' }}>Kondisi Instalasi</td><td style={{ fontWeight: 600 }}>: {rec.instalasi || '—'}</td></tr>
          </tbody>
        </table>
      </div>

      {/* 1. Tegangan Busbar */}
      {rec.busbar.length > 0 && (
        <>
          <SectionTitle>1. Tegangan Busbar</SectionTitle>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={ST.th}>Busbar</th><th style={ST.th}>R (kV)</th><th style={ST.th}>S (kV)</th><th style={ST.th}>T (kV)</th></tr></thead>
            <tbody>
              {rec.busbar.map((b, i) => (
                <tr key={i}>
                  <td style={{ ...ST.td, fontWeight: 600 }}>{b.nama}</td>
                  <td style={ST.td}>{fmt(b.v1)}</td><td style={ST.td}>{fmt(b.v2)}</td><td style={ST.td}>{fmt(b.v3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* 2. Beban Penghantar */}
      {rec.penghantar.length > 0 && (
        <>
          <SectionTitle>2. Beban Penghantar</SectionTitle>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={ST.th}>Bay</th><th style={ST.th}>Arus (A)</th><th style={ST.th}>P (MW)</th><th style={ST.th}>Q (MVAR)</th><th style={ST.th}>Beban (%)</th></tr></thead>
            <tbody>
              {rec.penghantar.map((p, i) => (
                <tr key={i}>
                  <td style={{ ...ST.td, fontWeight: 600 }}>{p.nama}</td>
                  <td style={ST.td}>{fmt(p.arus)}</td><td style={ST.td}>{fmt(p.daya)}</td><td style={ST.td}>{fmt(p.mvar)}</td>
                  <StatCell value={p.persen} status={classifyPenghantarItem(p.nama, p.persen, t)} />
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* 3. Beban Transformator */}
      {rec.trafo.length > 0 && (
        <>
          <SectionTitle>3. Beban Transformator</SectionTitle>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={ST.th}>Trafo</th><th style={ST.th}>Arus (A)</th><th style={ST.th}>P (MW)</th><th style={ST.th}>Q (MVAR)</th><th style={ST.th}>Beban (%)</th><th style={ST.th}>Tegangan 20 kV</th></tr></thead>
            <tbody>
              {rec.trafo.map((p, i) => (
                <tr key={i}>
                  <td style={{ ...ST.td, fontWeight: 600 }}>{p.nama}</td>
                  <td style={ST.td}>{fmt(p.arus)}</td><td style={ST.td}>{fmt(p.daya)}</td><td style={ST.td}>{fmt(p.mvar)}</td>
                  <StatCell value={p.persen} status={classifyTrafo(p.persen, t)} />
                  <td style={ST.td}>{fmt(p.tegSekunder)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* 4. Suhu Transformator */}
      {rec.suhuTrafo.length > 0 && (
        <>
          <SectionTitle>4. Suhu Transformator</SectionTitle>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={ST.th}>Trafo</th><th style={ST.th}>OTI (°C)</th><th style={ST.th}>WTI HV (°C)</th><th style={ST.th}>WTI LV (°C)</th></tr></thead>
            <tbody>
              {rec.suhuTrafo.map((s, i) => (
                <tr key={i}>
                  <td style={{ ...ST.td, fontWeight: 600 }}>{s.nama}</td>
                  <StatCell value={s.oti} status={classifyOti(s.oti, t)} />
                  <StatCell value={s.wtiHv} status={classifyWti(s.wtiHv, t)} />
                  <StatCell value={s.wtiLv} status={classifyWti(s.wtiLv, t)} />
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* 5. Informasi Operasi */}
      <SectionTitle>5. Informasi Operasi</SectionTitle>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={{ ...ST.th, width: 180 }}>Keterangan</th><th style={ST.th}>Uraian</th></tr></thead>
        <tbody>
          <tr><td style={{ ...ST.td, fontWeight: 600 }}>Pekerjaan Hari Ini</td><td style={ST.td}>{rec.pekHariIni.length ? rec.pekHariIni.join('; ') : 'Tidak Ada'}</td></tr>
          <tr><td style={{ ...ST.td, fontWeight: 600 }}>Pekerjaan Besok</td><td style={ST.td}>{rec.pekBesok.length ? rec.pekBesok.join('; ') : 'Tidak Ada'}</td></tr>
          <tr><td style={{ ...ST.td, fontWeight: 600 }}>Petugas Piket</td><td style={ST.td}>{rec.piketGi || '—'}</td></tr>
          <tr><td style={{ ...ST.td, fontWeight: 600 }}>Kontak</td><td style={ST.td}>{rec.noHp || '—'}</td></tr>
        </tbody>
      </table>

      {/* Ringkasan Operasi */}
      <div style={{ marginTop: 14, background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 8, padding: '12px 14px' }}>
        <p style={{ margin: '0 0 6px', fontSize: 12.5, fontWeight: 800, color: '#0c4a6e' }}>Ringkasan Operasi</p>
        <AnalisaBullets lines={ringkasan} />
      </div>
    </div>
  )
}

export function DailyDocument({ gi, tanggal, records, thresholds }: Props) {
  const t = thresholds ?? DEFAULT_THRESHOLDS
  return (
    <div id="report-root" style={rootStyle}>
      <ReportCover periodeLabel="Harian" subtitle={gi}
        from={tanggal} to={tanggal}
        note={`${records.length} sesi jurnal beban`} />
      {records.map(rec => (
        <RecordBlock key={rec.id} gi={gi} rec={rec} t={t} />
      ))}
    </div>
  )
}

export interface DailyItem { gi: string; records: ReportBebanRecord[] }

/** Detail Semua GI — Harian: satu cover, lalu blok per sesi tiap GI. */
export function DailyDetailDocument({ scopeName, uptName, ultgName, tanggal, items, thresholds }: {
  scopeName: string
  uptName?: string
  ultgName?: string
  tanggal: string
  items: DailyItem[]
  thresholds?: ReportThresholds
}) {
  const t = thresholds ?? DEFAULT_THRESHOLDS
  const totalSesi = items.reduce((s, it) => s + it.records.length, 0)
  return (
    <div id="report-root" style={rootStyle}>
      <ReportCover periodeLabel="Harian" title="Detail Jurnal Beban Harian"
        subtitle={uptName ? `UPT ${uptName}` : scopeName}
        scopeLine={ultgName ? `ULTG ${ultgName}` : `Detail ${items.length} GI`}
        from={tanggal} to={tanggal}
        note={`${items.length} GI · ${totalSesi} sesi`} />
      {items.map(it => (
        <div key={it.gi}>
          {it.records.map(rec => (
            <RecordBlock key={rec.id} gi={it.gi} rec={rec} t={t} />
          ))}
        </div>
      ))}
    </div>
  )
}
