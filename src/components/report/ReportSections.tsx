import type { ReportComputed } from '../../lib/reports/compute'
import type { ReportThresholds } from '../../types'
import { DEFAULT_THRESHOLDS, STATUS_COLOR, statusLabel } from '../../lib/reports/thresholds'
import { ST, H2, StatusBadge, SummaryCard, TrendChart, AnalisaBullets } from './ui'
const C = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td style={{ ...ST.td, ...style }}><div style={ST.tdInner}>{children}</div></td>
)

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
          <p style={{ margin: '2px 0 0', color: '#cbd5e1', fontSize: 11 }}>{s.totalRecords} data · Status {' '}
            <span style={{ color: STATUS_COLOR[s.overallStatus], fontWeight: 700 }}>{statusLabel(s.overallStatus, 'umum').toUpperCase()}</span>
          </p>
        </div>
      )}

      {/* Ringkasan */}
      <div className="report-section" style={ST.section}>
        <H2>Ringkasan Eksekutif</H2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <SummaryCard label="Beban Penghantar Tertinggi" value={s.loadingPenghantarTertinggi ? `${s.loadingPenghantarTertinggi.value}%` : '—'} sub={s.loadingPenghantarTertinggi?.nama} />
          <SummaryCard label="Beban Trafo Tertinggi" value={s.loadingTrafoTertinggi ? `${s.loadingTrafoTertinggi.value}%` : '—'} sub={s.loadingTrafoTertinggi?.nama} />
          <SummaryCard label="Suhu Tertinggi" value={s.suhuTertinggi ? `${s.suhuTertinggi.value}°C` : '—'} sub={s.suhuTertinggi?.nama} />
          <SummaryCard label="Tegangan Maks / Min" value={`${s.teganganMax} / ${s.teganganMin} kV`} />
          <SummaryCard label="Rata-rata Beban Penghantar" value={`${s.bebanPenghantarAvg}%`} />
          <SummaryCard label="Rata-rata Beban Trafo" value={`${s.bebanTrafoAvg}%`} />
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700 }}>Status Keseluruhan:</span>
          <StatusBadge status={s.overallStatus} domain="umum" />
          <span style={{ fontSize: 11, color: '#6b7280' }}>
            Pelanggaran ambang — Waspada: {s.counts.waspada} · Siaga/Alarm: {s.counts.alarm} · Overload/Trip: {s.counts.trip}
          </span>
        </div>
      </div>

      {/* Penghantar */}
      <div className="report-section" style={ST.section}>
        <H2>Tren Beban Penghantar (%)</H2>
        <TrendChart series={computed.penghantarSeries} title="penghantar" refLines={[
          { y: t.penghantar.waspada, label: `Waspada ${t.penghantar.waspada}%`, color: STATUS_COLOR.waspada },
          { y: t.penghantar.alarm, label: `Siaga ${t.penghantar.alarm}%`, color: STATUS_COLOR.alarm },
          { y: t.penghantar.trip, label: `Overload ${t.penghantar.trip}%`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
          <thead><tr><th style={ST.th}>Penghantar</th><th style={ST.th}>Maks</th><th style={ST.th}>Daya Maks</th><th style={ST.th}>Min</th><th style={ST.th}>Rata²</th><th style={ST.th}>Tren</th><th style={ST.th}>Status</th></tr></thead>
          <tbody>
            {computed.penghantarStats.map(p => (
              <tr key={p.nama}>
                <C>{p.nama}</C><C>{p.max}%</C><C>{p.dayaAtMax ? `${p.dayaAtMax} MW` : '—'}</C><C>{p.min}%</C><C>{p.avg}%</C>
                <C>{p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}</C>
                <C><StatusBadge status={p.maxStatus} domain="loading" /></C>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Another Bay */}
      {computed.anotherBayStats.length > 0 && (
        <div className="report-section" style={ST.section}>
          <H2>Tren Beban Another Bay (%)</H2>
          <TrendChart series={computed.anotherBaySeries} title="another bay" refLines={[
            { y: t.kapasitor?.waspada ?? 80, label: `Waspada ${t.kapasitor?.waspada ?? 80}%`, color: STATUS_COLOR.waspada },
            { y: t.kapasitor?.alarm   ?? 100, label: `Alarm ${t.kapasitor?.alarm ?? 100}%`,  color: STATUS_COLOR.alarm },
          ]} />
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
            <thead><tr><th style={ST.th}>Bay</th><th style={ST.th}>Maks</th><th style={ST.th}>Daya Maks</th><th style={ST.th}>Min</th><th style={ST.th}>Rata²</th><th style={ST.th}>Tren</th><th style={ST.th}>Status</th></tr></thead>
            <tbody>
              {computed.anotherBayStats.map(p => (
                <tr key={p.nama}>
                  <C>{p.nama}</C><C>{p.max}%</C><C>{p.dayaAtMax ? `${p.dayaAtMax} MW` : '—'}</C><C>{p.min}%</C><C>{p.avg}%</C>
                  <C>{p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}</C>
                  <C><StatusBadge status={p.maxStatus} domain="loading" /></C>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Trafo */}
      <div className="report-section" style={ST.section}>
        <H2>Tren Beban Trafo (%)</H2>
        <TrendChart series={computed.trafoSeries} title="trafo" refLines={[
          { y: t.trafo.waspada, label: `Waspada ${t.trafo.waspada}%`, color: STATUS_COLOR.waspada },
          { y: t.trafo.alarm, label: `Siaga ${t.trafo.alarm}%`, color: STATUS_COLOR.alarm },
          { y: t.trafo.trip, label: `Overload ${t.trafo.trip}%`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
          <thead><tr><th style={ST.th}>Trafo</th><th style={ST.th}>Maks</th><th style={ST.th}>Daya Maks</th><th style={ST.th}>Min</th><th style={ST.th}>Rata²</th><th style={ST.th}>Tren</th><th style={ST.th}>Status</th></tr></thead>
          <tbody>
            {computed.trafoStats.map(p => (
              <tr key={p.nama}>
                <C>{p.nama}</C><C>{p.max}%</C><C>{p.dayaAtMax ? `${p.dayaAtMax} MW` : '—'}</C><C>{p.min}%</C><C>{p.avg}%</C>
                <C>{p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}</C>
                <C><StatusBadge status={p.maxStatus} domain="loading" /></C>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Suhu */}
      <div className="report-section" style={ST.section}>
        <H2>Tren Suhu Trafo — OTI (°C)</H2>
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
                <C>{p.nama}</C><C>{p.otiMax}°C</C><C>{p.wtiHvMax}°C</C><C>{p.wtiLvMax}°C</C>
                <C><StatusBadge status={p.status} domain="suhu" /></C>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Tegangan */}
      <div className="report-section" style={ST.section}>
        <H2>Tren Tegangan Busbar (kV)</H2>
        <TrendChart series={computed.teganganSeries} title="tegangan" />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
          <thead><tr><th style={ST.th}>Busbar</th><th style={ST.th}>Maks</th><th style={ST.th}>Min</th><th style={ST.th}>Rata²</th><th style={ST.th}>Status</th></tr></thead>
          <tbody>
            {computed.voltStats.map(p => (
              <tr key={p.nama}>
                <C>{p.nama}</C><C>{p.max} kV</C><C>{p.min} kV</C><C>{p.avg} kV</C>
                <C><StatusBadge status={p.status} domain="tegangan" /></C>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Top 5 */}
      <div className="report-section" style={ST.section}>
        <H2>Statistik Operasional — Top 5</H2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div>
            <p style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>Top 5 Beban Penghantar</p>
            {computed.top5Penghantar.map((x, i) => (
              <div key={x.nama} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span>{i + 1}. {x.nama}</span><b>{x.value}%</b>
              </div>
            ))}
            {!computed.top5Penghantar.length && <p style={{ fontSize: 11, color: '#9ca3af' }}>—</p>}
          </div>
          <div>
            <p style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>Top 5 Beban Trafo</p>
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
        <H2>Analisa Operasional</H2>
        <AnalisaBullets lines={narrative} />
        <H2 style={{ marginTop: 16 }}>Rekomendasi</H2>
        <AnalisaBullets lines={recommendations} />
        <p style={{ fontSize: 9.5, color: '#9ca3af', marginTop: 18, textAlign: 'center', borderTop: '1px solid #f1f5f9', paddingTop: 10 }}>
          Dihasilkan otomatis oleh RESPON — analisa berbasis data aktual jurnal beban. Bukan pengganti penilaian teknis operator.
        </p>
      </div>
    </>
  )
}
