import type { ReportComputed } from '../../lib/reports/compute'
import type { ReportThresholds } from '../../types'
import { DEFAULT_THRESHOLDS, STATUS_COLOR } from '../../lib/reports/thresholds'
import { ST, StatusBadge, SummaryCard, TrendChart, AnalisaText } from './ui'

interface Props {
  computed: ReportComputed
  narrative: string[]
  recommendations: string[]
  heading?: string   // judul GI (untuk mode Detail Semua GI)
  thresholds?: ReportThresholds
}

export function ReportSections({ computed, narrative, recommendations, heading, thresholds }: Props) {
  const s = computed.summary
  const t = thresholds ?? DEFAULT_THRESHOLDS

  return (
    <>
      {heading && (
        <div className="report-section" style={{ ...ST.section, background: '#0f172a', padding: '12px 18px' }}>
          <p style={{ margin: 0, color: '#fff', fontSize: 16, fontWeight: 800 }}>{heading}</p>
          <p style={{ margin: '2px 0 0', color: '#cbd5e1', fontSize: 11 }}>{s.totalRecords} entri · Status {' '}
            <span style={{ color: STATUS_COLOR[s.overallStatus], fontWeight: 700 }}>{s.overallStatus.toUpperCase()}</span>
          </p>
        </div>
      )}

      {/* Ringkasan */}
      <div className="report-section" style={ST.section}>
        <h2 style={ST.h2}>Ringkasan Eksekutif</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <SummaryCard label="Loading Penghantar Tertinggi" value={s.loadingPenghantarTertinggi ? `${s.loadingPenghantarTertinggi.value}%` : '—'} sub={s.loadingPenghantarTertinggi?.nama} />
          <SummaryCard label="Loading Trafo Tertinggi" value={s.loadingTrafoTertinggi ? `${s.loadingTrafoTertinggi.value}%` : '—'} sub={s.loadingTrafoTertinggi?.nama} />
          <SummaryCard label="Suhu Tertinggi" value={s.suhuTertinggi ? `${s.suhuTertinggi.value}°C` : '—'} sub={s.suhuTertinggi?.nama} />
          <SummaryCard label="Tegangan Maks / Min" value={`${s.teganganMax} / ${s.teganganMin} kV`} />
          <SummaryCard label="Rata-rata Beban Penghantar" value={`${s.bebanPenghantarAvg}%`} />
          <SummaryCard label="Rata-rata Beban Trafo" value={`${s.bebanTrafoAvg}%`} />
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700 }}>Status Keseluruhan:</span>
          <StatusBadge status={s.overallStatus} />
          <span style={{ fontSize: 11, color: '#6b7280' }}>
            Pelanggaran ambang — Waspada: {s.counts.waspada} · Alarm: {s.counts.alarm} · Trip: {s.counts.trip}
          </span>
        </div>
      </div>

      {/* Penghantar */}
      <div className="report-section" style={ST.section}>
        <h2 style={ST.h2}>Tren Loading Penghantar (%)</h2>
        <TrendChart series={computed.penghantarSeries} title="penghantar" refLines={[
          { y: t.penghantar.waspada, label: `Waspada ${t.penghantar.waspada}%`, color: STATUS_COLOR.waspada },
          { y: t.penghantar.alarm, label: `Siaga ${t.penghantar.alarm}%`, color: STATUS_COLOR.alarm },
          { y: t.penghantar.trip, label: `Overload ${t.penghantar.trip}%`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
          <thead><tr><th style={ST.th}>Penghantar</th><th style={ST.th}>Maks</th><th style={ST.th}>Min</th><th style={ST.th}>Rata²</th><th style={ST.th}>Tren</th><th style={ST.th}>Status</th></tr></thead>
          <tbody>
            {computed.penghantarStats.map(p => (
              <tr key={p.nama}>
                <td style={ST.td}>{p.nama}</td><td style={ST.td}>{p.max}%</td><td style={ST.td}>{p.min}%</td><td style={ST.td}>{p.avg}%</td>
                <td style={ST.td}>{p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}</td>
                <td style={ST.td}><StatusBadge status={p.maxStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Trafo */}
      <div className="report-section" style={ST.section}>
        <h2 style={ST.h2}>Tren Loading Trafo (%)</h2>
        <TrendChart series={computed.trafoSeries} title="trafo" refLines={[
          { y: t.trafo.waspada, label: `Waspada ${t.trafo.waspada}%`, color: STATUS_COLOR.waspada },
          { y: t.trafo.alarm, label: `Siaga ${t.trafo.alarm}%`, color: STATUS_COLOR.alarm },
          { y: t.trafo.trip, label: `Overload ${t.trafo.trip}%`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
          <thead><tr><th style={ST.th}>Trafo</th><th style={ST.th}>Maks</th><th style={ST.th}>Min</th><th style={ST.th}>Rata²</th><th style={ST.th}>Tren</th><th style={ST.th}>Status</th></tr></thead>
          <tbody>
            {computed.trafoStats.map(p => (
              <tr key={p.nama}>
                <td style={ST.td}>{p.nama}</td><td style={ST.td}>{p.max}%</td><td style={ST.td}>{p.min}%</td><td style={ST.td}>{p.avg}%</td>
                <td style={ST.td}>{p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}</td>
                <td style={ST.td}><StatusBadge status={p.maxStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Suhu */}
      <div className="report-section" style={ST.section}>
        <h2 style={ST.h2}>Tren Suhu Trafo — OTI (°C)</h2>
        <TrendChart series={computed.suhuSeries} title="suhu" refLines={[
          { y: t.oti.waspada, label: `Waspada ${t.oti.waspada}°`, color: STATUS_COLOR.waspada },
          { y: t.oti.alarm, label: `Alarm ${t.oti.alarm}°`, color: STATUS_COLOR.alarm },
          { y: t.oti.trip, label: `Trip ${t.oti.trip}°`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
          <thead><tr><th style={ST.th}>Trafo</th><th style={ST.th}>OTI Maks</th><th style={ST.th}>WTI HV Maks</th><th style={ST.th}>WTI LV Maks</th><th style={ST.th}>Status</th></tr></thead>
          <tbody>
            {computed.tempStats.map(p => (
              <tr key={p.nama}>
                <td style={ST.td}>{p.nama}</td><td style={ST.td}>{p.otiMax}°C</td><td style={ST.td}>{p.wtiHvMax}°C</td><td style={ST.td}>{p.wtiLvMax}°C</td>
                <td style={ST.td}><StatusBadge status={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Tegangan */}
      <div className="report-section" style={ST.section}>
        <h2 style={ST.h2}>Tren Tegangan Busbar (kV)</h2>
        <TrendChart series={computed.teganganSeries} title="tegangan" />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
          <thead><tr><th style={ST.th}>Busbar</th><th style={ST.th}>Maks</th><th style={ST.th}>Min</th><th style={ST.th}>Rata²</th><th style={ST.th}>Status</th></tr></thead>
          <tbody>
            {computed.voltStats.map(p => (
              <tr key={p.nama}>
                <td style={ST.td}>{p.nama}</td><td style={ST.td}>{p.max} kV</td><td style={ST.td}>{p.min} kV</td><td style={ST.td}>{p.avg} kV</td>
                <td style={ST.td}><StatusBadge status={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Top 5 */}
      <div className="report-section" style={ST.section}>
        <h2 style={ST.h2}>Statistik Operasional — Top 5</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div>
            <p style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>Top 5 Loading Penghantar</p>
            {computed.top5Penghantar.map((x, i) => (
              <div key={x.nama} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span>{i + 1}. {x.nama}</span><b>{x.value}%</b>
              </div>
            ))}
            {!computed.top5Penghantar.length && <p style={{ fontSize: 11, color: '#9ca3af' }}>—</p>}
          </div>
          <div>
            <p style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>Top 5 Loading Trafo</p>
            {computed.top5Trafo.map((x, i) => (
              <div key={x.nama} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span>{i + 1}. {x.nama}</span><b>{x.value}%</b>
              </div>
            ))}
            {!computed.top5Trafo.length && <p style={{ fontSize: 11, color: '#9ca3af' }}>—</p>}
          </div>
        </div>
      </div>

      {/* Analisa & Rekomendasi */}
      <div className="report-section" style={ST.section}>
        <h2 style={ST.h2}>Analisa Operasional</h2>
        {narrative.map((p, i) => (
          <p key={i} style={{ fontSize: 12, lineHeight: 1.6, color: '#374151', margin: '0 0 7px' }}><AnalisaText text={p} /></p>
        ))}
        <h2 style={{ ...ST.h2, marginTop: 16 }}>Rekomendasi</h2>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {recommendations.map((r, i) => (
            <li key={i} style={{ fontSize: 12, lineHeight: 1.6, color: '#374151', marginBottom: 4 }}>{r}</li>
          ))}
        </ul>
        <p style={{ fontSize: 9.5, color: '#9ca3af', marginTop: 18, textAlign: 'center', borderTop: '1px solid #f1f5f9', paddingTop: 10 }}>
          Dihasilkan otomatis oleh RESPON — analisa berbasis data aktual jurnal beban. Bukan pengganti penilaian teknis operator.
        </p>
      </div>
    </>
  )
}
