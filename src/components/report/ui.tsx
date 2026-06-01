import type { CSSProperties } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { ReportComputed } from '../../lib/reports/compute'
import type { StatusLevel } from '../../types'
import { STATUS_COLOR, statusLabel, type StatusDomain } from '../../lib/reports/thresholds'
import { ANALISA_RE } from '../../lib/reports/format'

export const PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777']

export const fmtDate = (s: string) => { try { return format(parseISO(s), 'd MMM', { locale: idLocale }) } catch { return s } }
export const fmtDateLong = (s: string) => { try { return format(parseISO(s), 'd MMMM yyyy', { locale: idLocale }) } catch { return s } }

export const ST = {
  section: { background: '#fff', borderRadius: 12, padding: 18, marginBottom: 14, border: '1px solid #e5e7eb' } as CSSProperties,
  // h2 dipakai lewat komponen <H2> (garis biru = span eksplisit, lihat di bawah)
  h2: { display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 12px' } as CSSProperties,
  th: { textAlign: 'left', fontSize: 10.5, color: '#6b7280', padding: '6px 8px', borderBottom: '2px solid #e5e7eb', verticalAlign: 'middle' } as CSSProperties,
  td: { fontSize: 11, color: '#111827', padding: '0', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' } as CSSProperties,
  tdInner: { display: 'flex', alignItems: 'center', minHeight: 30, padding: '4px 8px' } as CSSProperties,
}

/** Judul section: garis biru (span eksplisit) + teks, di-tengahkan flex → html2canvas presisi. */
export function H2({ children, style }: { children: React.ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ ...ST.h2, ...style }}>
      <span style={{ width: 4, height: 15, background: '#2563eb', borderRadius: 1, flexShrink: 0 }} />
      <span style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', lineHeight: 1 }}>{children}</span>
    </div>
  )
}

export function StatusBadge({ status, domain = 'umum' }: { status: StatusLevel; domain?: StatusDomain }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: STATUS_COLOR[status], color: '#fff',
      // centering teks via flex (sama spt tdInner) → html2canvas render presisi
      height: 20, lineHeight: 1, padding: '0 11px',
      borderRadius: 999, fontSize: 10.5, fontWeight: 700,
      whiteSpace: 'nowrap', verticalAlign: 'middle',
    }}>
      {statusLabel(status, domain)}
    </span>
  )
}

/** Render satu kalimat Analisa/Ringkasan dengan penebalan otomatis (lihat format.ts). */
export function AnalisaText({ text }: { text: string }) {
  const nodes: React.ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null
  let key = 0
  const B = (s: string) => <b key={key++} style={{ fontWeight: 700, color: '#0f172a' }}>{s}</b>

  ANALISA_RE.lastIndex = 0
  while ((m = ANALISA_RE.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index))
    if (m[2] !== undefined) {
      // "pada <peralatan> mencapai/sebesar/dengan" → tebalkan hanya nama peralatan
      nodes.push(m[1])
      nodes.push(B(m[2]))
      nodes.push(m[3])
    } else if (m[4] !== undefined) {
      nodes.push(B(m[4]))         // persentase
    } else if (m[5] !== undefined) {
      nodes.push(B(m[5]))         // daya MW
    } else if (m[6] !== undefined) {
      nodes.push(B(m[6]))         // suhu berlabel (OTI/WTI HV/WTI LV …°C)
    } else if (m[7] !== undefined) {
      nodes.push(B(m[7]))         // tegangan kV
    } else if (m[8] !== undefined) {
      nodes.push(B(m[8]))         // suhu °C polos
    } else if (m[9] !== undefined) {
      nodes.push(B(m[9]))         // status
    }
    last = ANALISA_RE.lastIndex
  }
  if (last < text.length) nodes.push(text.slice(last))
  return <>{nodes}</>
}

/** Bullet list bergaya "·" untuk Analisa Operasional & Ringkasan Operasi. */
export function AnalisaBullets({ lines, color = '#374151' }: { lines: string[]; color?: string }) {
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      {lines.map((line, i) => (
        <li key={i} style={{ display: 'flex', gap: 7, fontSize: 12, lineHeight: 1.6, color, marginBottom: 4 }}>
          <span style={{ flexShrink: 0, color: '#0c4a6e', fontWeight: 700 }}>·</span>
          <span><AnalisaText text={line} /></span>
        </li>
      ))}
    </ul>
  )
}

export function SummaryCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: '10px 12px', background: '#f8fafc' }}>
      <p style={{ fontSize: 10.5, color: '#6b7280', margin: 0 }}>{label}</p>
      <p style={{ fontSize: 17, fontWeight: 800, color: '#111827', margin: '3px 0 0' }}>{value}</p>
      {sub && <p style={{ fontSize: 9.5, color: '#9ca3af', margin: '2px 0 0' }}>{sub}</p>}
    </div>
  )
}

export function TrendChart({ series, title, refLines }: {
  series: ReportComputed['penghantarSeries']; title: string
  refLines?: { y: number; label: string; color: string }[]
}) {
  if (!series.keys.length) return <p style={{ fontSize: 11, color: '#9ca3af', margin: '4px 0' }}>Tidak ada data {title}.</p>
  const data = series.data.map(d => ({ ...d, tanggal: fmtDate(String(d.tanggal)) }))
  return (
    <ResponsiveContainer width="100%" height={180}>
      <LineChart data={data} margin={{ top: 6, right: 12, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
        <XAxis dataKey="tanggal" tick={{ fontSize: 9 }} />
        <YAxis tick={{ fontSize: 9 }} />
        <Tooltip contentStyle={{ fontSize: 11 }} />
        <Legend wrapperStyle={{ fontSize: 10 }} />
        {refLines?.map((r, i) => (
          <ReferenceLine key={i} y={r.y} stroke={r.color} strokeDasharray="4 4"
            label={{ value: r.label, fontSize: 8, fill: r.color, position: 'insideTopRight' }} />
        ))}
        {series.keys.map((k, i) => (
          <Line key={k} type="monotone" dataKey={k} stroke={PALETTE[i % PALETTE.length]}
            strokeWidth={2} dot={false} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}
