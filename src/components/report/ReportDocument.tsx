import type { ReportComputed } from '../../lib/reports/compute'
import type { ReportPeriode, ReportThresholds } from '../../types'
import { ReportCover } from './ReportCover'
import { ReportSections } from './ReportSections'

const rootStyle = { width: 794, margin: '0 auto', fontFamily: 'Arial, Helvetica, sans-serif', color: '#111827' } as const

interface Props {
  gi: string
  periode: ReportPeriode
  from: string
  to: string
  computed: ReportComputed
  narrative: string[]
  recommendations: string[]
  thresholds?: ReportThresholds
}

export function ReportDocument({ gi, periode, from, to, computed, narrative, recommendations, thresholds }: Props) {
  const periodeLabel = periode === 'weekly' ? 'Mingguan' : 'Bulanan'
  return (
    <div id="report-root" style={rootStyle}>
      <ReportCover periodeLabel={periodeLabel} subtitle={gi} from={from} to={to} note={`${computed.summary.totalRecords} entri`} />
      <ReportSections computed={computed} narrative={narrative} recommendations={recommendations} thresholds={thresholds} />
    </div>
  )
}
