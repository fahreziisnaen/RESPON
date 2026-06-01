import type { ReportComputed } from '../../lib/reports/compute'
import type { ReportPeriode, ReportThresholds } from '../../types'
import { ReportCover } from './ReportCover'
import { ReportSections } from './ReportSections'

const rootStyle = { width: 794, margin: '0 auto', fontFamily: 'Arial, Helvetica, sans-serif', color: '#111827' } as const

export interface DetailItem {
  gi: string
  computed: ReportComputed
  narrative: string[]
  recommendations: string[]
}

interface Props {
  scopeName: string
  uptName?: string
  ultgName?: string
  periode: ReportPeriode
  from: string
  to: string
  items: DetailItem[]
  thresholds?: ReportThresholds
}

export function DetailAllDocument({ scopeName, uptName, ultgName, periode, from, to, items, thresholds }: Props) {
  const periodeLabel = periode === 'weekly' ? 'Mingguan' : 'Bulanan'
  const totalEntries = items.reduce((s, i) => s + i.computed.summary.totalRecords, 0)
  return (
    <div id="report-root" style={rootStyle}>
      <ReportCover periodeLabel={periodeLabel}
        subtitle={uptName || scopeName}
        scopeLine={ultgName || `Detail Lengkap ${items.length} GI`}
        from={from} to={to}
        note={`${items.length} GI · ${totalEntries} entri`} />
      {items.map(it => (
        <ReportSections key={it.gi} heading={it.gi}
          computed={it.computed} narrative={it.narrative} recommendations={it.recommendations} thresholds={thresholds} />
      ))}
    </div>
  )
}
