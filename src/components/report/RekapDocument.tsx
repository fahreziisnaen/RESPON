import type { ReportPeriode } from '../../types'
import type { RekapData } from '../../lib/reports/rekap'
import { ReportCover } from './ReportCover'
import { ST, H2, StatusBadge, AnalisaBullets } from './ui'
const C = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td style={{ ...ST.td, ...style }}><div style={ST.tdInner}>{children}</div></td>
)

const rootStyle = { width: 794, margin: '0 auto', fontFamily: 'Arial, Helvetica, sans-serif', color: '#111827' } as const

interface Props {
  scopeName: string
  periode: ReportPeriode
  from: string
  to: string
  rekap: RekapData
  narrative: string[]
  recommendations: string[]
  periodeLabel?: string    // override label (mis. "Harian"); default dari periode
  coverTitle?: string      // override judul utama cover
  coverSubtitle?: string   // override subtitle cover (mis. "UPT Surabaya")
  coverScopeLine?: string  // override baris scope (mis. "ULTG Surabaya Selatan")
}

export function RekapDocument({ scopeName, periode, from, to, rekap, narrative, recommendations, periodeLabel: labelOverride, coverTitle, coverSubtitle, coverScopeLine }: Props) {
  const periodeLabel = labelOverride ?? (periode === 'weekly' ? 'Mingguan' : 'Bulanan')

  return (
    <div id="report-root" style={rootStyle}>
      <ReportCover periodeLabel={periodeLabel} title={coverTitle}
        subtitle={coverSubtitle ?? scopeName}
        scopeLine={coverScopeLine ?? `Rekap ${rekap.giCount} GI`} from={from} to={to}
        note={`${rekap.giCount} GI · ${rekap.totalEntries} entri`} />

      {/* Ringkasan rekap */}
      <div className="report-section" style={ST.section}>
        <H2>Ringkasan Rekap</H2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: '10px 12px', background: '#f8fafc' }}>
            <p style={{ fontSize: 10.5, color: '#6b7280', margin: 0 }}>Jumlah GI</p>
            <p style={{ fontSize: 17, fontWeight: 800, margin: '3px 0 0' }}>{rekap.giCount}</p>
          </div>
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: '10px 12px', background: '#f8fafc' }}>
            <p style={{ fontSize: 10.5, color: '#6b7280', margin: 0 }}>Total Entri</p>
            <p style={{ fontSize: 17, fontWeight: 800, margin: '3px 0 0' }}>{rekap.totalEntries}</p>
          </div>
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: '10px 12px', background: '#f8fafc' }}>
            <p style={{ fontSize: 10.5, color: '#6b7280', margin: 0 }}>Status Terburuk</p>
            <p style={{ margin: '6px 0 0' }}><StatusBadge status={rekap.worst} /></p>
          </div>
        </div>
      </div>

      {/* Tabel perbandingan per GI */}
      <div className="report-section" style={ST.section}>
        <H2>Perbandingan Antar GI</H2>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={ST.th}>GI</th><th style={ST.th}>Entri</th>
            <th style={ST.th}>Penghantar Maks</th><th style={ST.th}>Daya Peng.</th>
            <th style={ST.th}>Trafo Maks</th><th style={ST.th}>Daya Trafo</th>
            <th style={ST.th}>Suhu Maks</th><th style={ST.th}>Tegangan</th><th style={ST.th}>Status</th>
          </tr></thead>
          <tbody>
            {rekap.rows.map(r => (
              <tr key={r.gi}>
                <C style={{ fontWeight: 600 }}>{r.gi}</C>
                <C>{r.entries}</C>
                <C>{r.penghantar ? `${r.penghantar.value}%` : '—'}</C>
                <C>{r.penghantar?.daya ? `${r.penghantar.daya} MW` : '—'}</C>
                <C>{r.trafo ? `${r.trafo.value}%` : '—'}</C>
                <C>{r.trafo?.daya ? `${r.trafo.daya} MW` : '—'}</C>
                <C>{r.suhu ? `${r.suhu.value}°C` : '—'}</C>
                <C>{r.teganganMax ? `${r.teganganMin}–${r.teganganMax} kV` : '—'}</C>
                <C><StatusBadge status={r.overall} /></C>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Top lintas GI */}
      <div className="report-section" style={ST.section}>
        <H2>Top 5 Lintas GI</H2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div>
            <p style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>Beban Penghantar Tertinggi</p>
            {rekap.topPenghantar.map((x, i) => (
              <div key={`${x.gi}-${x.nama}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span>{i + 1}. {x.nama} <span style={{ color: '#9ca3af' }}>({x.gi})</span></span>
                <span><b>{x.value}%</b>{x.daya ? <span style={{ color: '#6b7280', fontWeight: 400 }}> · {x.daya} MW</span> : null}</span>
              </div>
            ))}
            {!rekap.topPenghantar.length && <p style={{ fontSize: 11, color: '#9ca3af' }}>—</p>}
          </div>
          <div>
            <p style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>Beban Trafo Tertinggi</p>
            {rekap.topTrafo.map((x, i) => (
              <div key={`${x.gi}-${x.nama}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span>{i + 1}. {x.nama} <span style={{ color: '#9ca3af' }}>({x.gi})</span></span>
                <span><b>{x.value}%</b>{x.daya ? <span style={{ color: '#6b7280', fontWeight: 400 }}> · {x.daya} MW</span> : null}</span>
              </div>
            ))}
            {!rekap.topTrafo.length && <p style={{ fontSize: 11, color: '#9ca3af' }}>—</p>}
          </div>
        </div>
      </div>

      {/* Analisa & Rekomendasi */}
      <div className="report-section" style={ST.section}>
        <H2>Analisa Operasional</H2>
        <AnalisaBullets lines={narrative} />
        <H2 style={{ marginTop: 16 }}>Rekomendasi</H2>
        <AnalisaBullets lines={recommendations} />
        <p style={{ fontSize: 9.5, color: '#9ca3af', marginTop: 18, textAlign: 'center', borderTop: '1px solid #f1f5f9', paddingTop: 10 }}>
          Dihasilkan otomatis oleh RESPON — rekap berbasis data aktual jurnal beban seluruh GI dalam naungan.
        </p>
      </div>
    </div>
  )
}
