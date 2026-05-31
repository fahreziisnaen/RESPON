import type { CSSProperties } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { ReportComputed } from '../../lib/reports/compute'
import type { StatusLevel, ReportPeriode } from '../../types'
import { STATUS_COLOR, STATUS_LABEL, DEFAULT_THRESHOLDS } from '../../lib/reports/thresholds'

const PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777']

interface Props {
  gi: string
  periode: ReportPeriode
  from: string
  to: string
  computed: ReportComputed
  narrative: string[]
  recommendations: string[]
}

const fmtDate = (s: string) => { try { return format(parseISO(s), 'd MMM yyyy', { locale: idLocale }) } catch { return s } }
const fmtDateLong = (s: string) => { try { return format(parseISO(s), 'd MMMM yyyy', { locale: idLocale }) } catch { return s } }

function StatusBadge({ status }: { status: StatusLevel }) {
  return (
    <span style={{ background: STATUS_COLOR[status], color: '#fff', padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
      {STATUS_LABEL[status]}
    </span>
  )
}

function SummaryCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: 12, background: '#fff' }}>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>{label}</p>
      <p style={{ fontSize: 18, fontWeight: 800, color: '#111827', margin: '4px 0 0' }}>{value}</p>
      {sub && <p style={{ fontSize: 10, color: '#9ca3af', margin: '2px 0 0' }}>{sub}</p>}
    </div>
  )
}

function TrendChart({ series, title, refLines }: {
  series: ReportComputed['penghantarSeries']; title: string
  refLines?: { y: number; label: string; color: string }[]
}) {
  if (!series.keys.length) return <p style={{ fontSize: 12, color: '#9ca3af' }}>Tidak ada data {title}.</p>
  const data = series.data.map(d => ({ ...d, tanggal: fmtDate(String(d.tanggal)) }))
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
        <XAxis dataKey="tanggal" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 10 }} />
        <Tooltip contentStyle={{ fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {refLines?.map((r, i) => (
          <ReferenceLine key={i} y={r.y} stroke={r.color} strokeDasharray="4 4"
            label={{ value: r.label, fontSize: 9, fill: r.color, position: 'right' }} />
        ))}
        {series.keys.map((k, i) => (
          <Line key={k} type="monotone" dataKey={k} stroke={PALETTE[i % PALETTE.length]}
            strokeWidth={2} dot={false} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}

const sectionStyle: CSSProperties = { background: '#fff', borderRadius: 12, padding: 20, marginBottom: 16, border: '1px solid #e5e7eb' }
const h2Style: CSSProperties = { fontSize: 15, fontWeight: 800, color: '#0f172a', margin: '0 0 12px', borderLeft: '4px solid #2563eb', paddingLeft: 10 }
const thStyle: CSSProperties = { textAlign: 'left', fontSize: 11, color: '#6b7280', padding: '6px 8px', borderBottom: '2px solid #e5e7eb' }
const tdStyle: CSSProperties = { fontSize: 12, color: '#111827', padding: '6px 8px', borderBottom: '1px solid #f1f5f9' }

export function ReportDocument({ gi, periode, from, to, computed, narrative, recommendations }: Props) {
  const s = computed.summary
  const periodeLabel = periode === 'weekly' ? 'Mingguan' : 'Bulanan'
  const t = DEFAULT_THRESHOLDS

  return (
    <div id="report-root" style={{ width: 794, margin: '0 auto', fontFamily: 'Arial, sans-serif', color: '#111827' }}>

      {/* ── COVER ── */}
      <div className="report-page" style={{ ...sectionStyle, textAlign: 'center', padding: 48 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: '#2563eb', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 20 }}>R</div>
          <span style={{ fontSize: 24, fontWeight: 800, color: '#2563eb' }}>RESPON</span>
        </div>
        <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>Laporan Operasional Gardu Induk</p>
        <h1 style={{ fontSize: 28, fontWeight: 800, margin: '8px 0 4px' }}>Jurnal Beban {periodeLabel}</h1>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: '#2563eb', margin: '0 0 24px' }}>{gi}</h2>
        <div style={{ display: 'inline-block', textAlign: 'left', background: '#f8fafc', border: '1px solid #e5e7eb', borderRadius: 10, padding: 16 }}>
          <p style={{ fontSize: 13, margin: '4px 0' }}><b>Periode:</b> {fmtDateLong(from)} — {fmtDateLong(to)}</p>
          <p style={{ fontSize: 13, margin: '4px 0' }}><b>Jumlah Entri:</b> {s.totalRecords} sesi</p>
          <p style={{ fontSize: 13, margin: '4px 0' }}><b>Status Sistem:</b> <StatusBadge status={s.overallStatus} /></p>
          <p style={{ fontSize: 13, margin: '4px 0' }}><b>Digenerate:</b> {format(new Date(), 'd MMMM yyyy HH:mm', { locale: idLocale })} WIB</p>
        </div>
      </div>

      {/* ── EXECUTIVE SUMMARY ── */}
      <div className="report-page" style={sectionStyle}>
        <h2 style={h2Style}>Ringkasan Eksekutif</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <SummaryCard label="Loading Penghantar Tertinggi" value={s.loadingPenghantarTertinggi ? `${s.loadingPenghantarTertinggi.value}%` : '—'} sub={s.loadingPenghantarTertinggi?.nama} />
          <SummaryCard label="Loading Trafo Tertinggi" value={s.loadingTrafoTertinggi ? `${s.loadingTrafoTertinggi.value}%` : '—'} sub={s.loadingTrafoTertinggi?.nama} />
          <SummaryCard label="Suhu Tertinggi" value={s.suhuTertinggi ? `${s.suhuTertinggi.value}°C` : '—'} sub={s.suhuTertinggi?.nama} />
          <SummaryCard label="Tegangan Maks / Min" value={`${s.teganganMax} / ${s.teganganMin} kV`} />
          <SummaryCard label="Rata-rata Beban Penghantar" value={`${s.bebanPenghantarAvg}%`} />
          <SummaryCard label="Rata-rata Beban Trafo" value={`${s.bebanTrafoAvg}%`} />
        </div>
        <div style={{ display: 'flex', gap: 16, marginTop: 14, alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>Status Keseluruhan:</span>
          <StatusBadge status={s.overallStatus} />
          <span style={{ fontSize: 12, color: '#6b7280' }}>
            Pelanggaran ambang — Waspada: {s.counts.waspada} · Alarm: {s.counts.alarm} · Trip: {s.counts.trip}
          </span>
        </div>
      </div>

      {/* ── TREND PENGHANTAR ── */}
      <div className="report-page" style={sectionStyle}>
        <h2 style={h2Style}>Tren Loading Penghantar (%)</h2>
        <TrendChart series={computed.penghantarSeries} title="penghantar" refLines={[
          { y: t.penghantar.waspada, label: `Waspada ${t.penghantar.waspada}%`, color: STATUS_COLOR.waspada },
          { y: t.penghantar.trip, label: `Trip ${t.penghantar.trip}%`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead><tr><th style={thStyle}>Penghantar</th><th style={thStyle}>Maks</th><th style={thStyle}>Min</th><th style={thStyle}>Rata²</th><th style={thStyle}>Tren</th><th style={thStyle}>Status</th></tr></thead>
          <tbody>
            {computed.penghantarStats.map(p => (
              <tr key={p.nama}>
                <td style={tdStyle}>{p.nama}</td><td style={tdStyle}>{p.max}%</td><td style={tdStyle}>{p.min}%</td><td style={tdStyle}>{p.avg}%</td>
                <td style={tdStyle}>{p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}</td>
                <td style={tdStyle}><StatusBadge status={p.maxStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── TREND TRAFO ── */}
      <div className="report-page" style={sectionStyle}>
        <h2 style={h2Style}>Tren Loading Trafo (%)</h2>
        <TrendChart series={computed.trafoSeries} title="trafo" refLines={[
          { y: t.trafo.waspada, label: `Waspada ${t.trafo.waspada}%`, color: STATUS_COLOR.waspada },
          { y: t.trafo.alarm, label: `Alarm ${t.trafo.alarm}%`, color: STATUS_COLOR.alarm },
          { y: t.trafo.trip, label: `Trip ${t.trafo.trip}%`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead><tr><th style={thStyle}>Trafo</th><th style={thStyle}>Maks</th><th style={thStyle}>Min</th><th style={thStyle}>Rata²</th><th style={thStyle}>Tren</th><th style={thStyle}>Status</th></tr></thead>
          <tbody>
            {computed.trafoStats.map(p => (
              <tr key={p.nama}>
                <td style={tdStyle}>{p.nama}</td><td style={tdStyle}>{p.max}%</td><td style={tdStyle}>{p.min}%</td><td style={tdStyle}>{p.avg}%</td>
                <td style={tdStyle}>{p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}</td>
                <td style={tdStyle}><StatusBadge status={p.maxStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── TREND SUHU ── */}
      <div className="report-page" style={sectionStyle}>
        <h2 style={h2Style}>Tren Suhu Trafo — OTI (°C)</h2>
        <TrendChart series={computed.suhuSeries} title="suhu" refLines={[
          { y: t.oti.waspada, label: `Waspada ${t.oti.waspada}°`, color: STATUS_COLOR.waspada },
          { y: t.oti.alarm, label: `Alarm ${t.oti.alarm}°`, color: STATUS_COLOR.alarm },
          { y: t.oti.trip, label: `Trip ${t.oti.trip}°`, color: STATUS_COLOR.trip },
        ]} />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead><tr><th style={thStyle}>Trafo</th><th style={thStyle}>OTI Maks</th><th style={thStyle}>WTI HV Maks</th><th style={thStyle}>WTI LV Maks</th><th style={thStyle}>Status</th></tr></thead>
          <tbody>
            {computed.tempStats.map(p => (
              <tr key={p.nama}>
                <td style={tdStyle}>{p.nama}</td><td style={tdStyle}>{p.otiMax}°C</td><td style={tdStyle}>{p.wtiHvMax}°C</td><td style={tdStyle}>{p.wtiLvMax}°C</td>
                <td style={tdStyle}><StatusBadge status={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── TREND TEGANGAN ── */}
      <div className="report-page" style={sectionStyle}>
        <h2 style={h2Style}>Tren Tegangan Busbar (kV)</h2>
        <TrendChart series={computed.teganganSeries} title="tegangan" />
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead><tr><th style={thStyle}>Busbar</th><th style={thStyle}>Maks</th><th style={thStyle}>Min</th><th style={thStyle}>Rata²</th><th style={thStyle}>Status</th></tr></thead>
          <tbody>
            {computed.voltStats.map(p => (
              <tr key={p.nama}>
                <td style={tdStyle}>{p.nama}</td><td style={tdStyle}>{p.max} kV</td><td style={tdStyle}>{p.min} kV</td><td style={tdStyle}>{p.avg} kV</td>
                <td style={tdStyle}><StatusBadge status={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── TOP 5 ── */}
      <div className="report-page" style={sectionStyle}>
        <h2 style={h2Style}>Statistik Operasional — Top 5</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Top 5 Loading Penghantar</p>
            {computed.top5Penghantar.map((x, i) => (
              <div key={x.nama} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span>{i + 1}. {x.nama}</span><b>{x.value}%</b>
              </div>
            ))}
            {!computed.top5Penghantar.length && <p style={{ fontSize: 12, color: '#9ca3af' }}>—</p>}
          </div>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Top 5 Loading Trafo</p>
            {computed.top5Trafo.map((x, i) => (
              <div key={x.nama} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
                <span>{i + 1}. {x.nama}</span><b>{x.value}%</b>
              </div>
            ))}
            {!computed.top5Trafo.length && <p style={{ fontSize: 12, color: '#9ca3af' }}>—</p>}
          </div>
        </div>
      </div>

      {/* ── ANALISA & REKOMENDASI ── */}
      <div className="report-page" style={sectionStyle}>
        <h2 style={h2Style}>Analisa Operasional</h2>
        {narrative.map((p, i) => (
          <p key={i} style={{ fontSize: 12.5, lineHeight: 1.6, color: '#374151', margin: '0 0 8px' }}>{p}</p>
        ))}
        <h2 style={{ ...h2Style, marginTop: 18 }}>Rekomendasi</h2>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {recommendations.map((r, i) => (
            <li key={i} style={{ fontSize: 12.5, lineHeight: 1.6, color: '#374151', marginBottom: 4 }}>{r}</li>
          ))}
        </ul>
        <p style={{ fontSize: 10, color: '#9ca3af', marginTop: 20, textAlign: 'center' }}>
          Dihasilkan otomatis oleh RESPON — analisa berbasis data aktual jurnal beban. Bukan pengganti penilaian teknis operator.
        </p>
      </div>

    </div>
  )
}
