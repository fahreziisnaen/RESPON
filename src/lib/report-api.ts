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
