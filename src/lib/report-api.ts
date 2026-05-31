import { authHeaders } from './gangguan-api'
import type { ReportBebanRecord } from '../types'

/** Ambil data beban untuk report: satu GI, rentang tanggal. */
export async function fetchReportBeban(
  gi: string, from: string, to: string,
): Promise<ReportBebanRecord[]> {
  try {
    const qs = new URLSearchParams({ gi, from, to })
    const res = await fetch(`/api/reports/beban?${qs}`, { headers: authHeaders() })
    if (!res.ok) return []
    return await res.json() as ReportBebanRecord[]
  } catch {
    return []
  }
}

/** Ambil data beban untuk banyak GI sekaligus (paralel). GI tanpa data dilewati. */
export async function fetchReportBebanBatch(
  gis: string[], from: string, to: string,
): Promise<{ gi: string; records: ReportBebanRecord[] }[]> {
  const results = await Promise.all(
    gis.map(async gi => ({ gi, records: await fetchReportBeban(gi, from, to) })),
  )
  return results.filter(r => r.records.length > 0)
}
