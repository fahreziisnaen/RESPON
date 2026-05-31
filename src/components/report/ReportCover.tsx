import { format } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import { fmtDateLong } from './ui'

interface Props {
  periodeLabel: string   // "Mingguan" / "Bulanan" / "Harian"
  title?: string         // override judul utama (default: "Jurnal Beban {periodeLabel}")
  subtitle: string       // nama GI atau scope (ULTG/UPT)
  scopeLine?: string     // baris kecil tambahan (mis. "Rekap 5 GI")
  from: string
  to: string
  note: string           // mis. "17 entri" / "5 GI · 84 entri"
}

export function ReportCover({ periodeLabel, title, subtitle, scopeLine, from, to, note }: Props) {
  return (
    <div className="report-cover" style={{ textAlign: 'center', padding: '60px 40px' }}>
      <img src="/RESPON.jpg" alt="RESPON" style={{ height: 90, width: 90, objectFit: 'cover', borderRadius: 18, display: 'inline-block' }} />
      <p style={{ fontSize: 13, color: '#6b7280', letterSpacing: 2, margin: '20px 0 0', textTransform: 'uppercase' }}>Laporan Operasional Gardu Induk</p>
      <h1 style={{ fontSize: 34, fontWeight: 800, margin: '10px 0 2px', color: '#0f172a' }}>{title ?? `Jurnal Beban ${periodeLabel}`}</h1>
      <h2 style={{ fontSize: 22, fontWeight: 700, color: '#2563eb', margin: '0 0 6px' }}>{subtitle}</h2>
      {scopeLine && <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 12px' }}>{scopeLine}</p>}
      <div style={{ display: 'inline-block', height: 3, width: 80, background: '#2563eb', borderRadius: 2, margin: '12px 0 18px' }} />
      <p style={{ fontSize: 15, fontWeight: 600, color: '#374151', margin: '0 0 4px' }}>
        Periode {fmtDateLong(from)} — {fmtDateLong(to)}
      </p>
      <p style={{ fontSize: 11.5, color: '#9ca3af', margin: 0 }}>
        {note} · Digenerate {format(new Date(), 'd MMMM yyyy, HH:mm', { locale: idLocale })} WIB
      </p>
    </div>
  )
}
